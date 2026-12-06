using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;

namespace QuizAPI.Services.Media
{
    /// <summary>
    /// Where stored files' bytes live. Two implementations: <see cref="DiskMediaStorage"/> for
    /// development, unit tests and the E2E stack, and <see cref="R2MediaStorage"/> for production
    /// (and development, when R2 credentials are configured). Keys are content-addressed
    /// (<c>images/{sha256}.webp</c>), so a key's bytes never change and a PUT of an existing key
    /// is a harmless rewrite of the same bytes.
    /// </summary>
    public interface IMediaStorage
    {
        Task PutAsync(string key, byte[] bytes, string contentType, CancellationToken ct = default);

        /// <summary>Deleting a key that doesn't exist is not an error.</summary>
        Task DeleteAsync(string key, CancellationToken ct = default);

        /// <summary>The public URL a browser loads the key from.</summary>
        string UrlFor(string key);

        /// <summary>
        /// Where a browser may PUT a large file straight into storage, bypassing the API — a source
        /// video (docs/media/video-cuts.md, "Straight to storage"). Null when this storage can't
        /// hand one out: the caller then routes the PUT through the API instead.
        /// </summary>
        Task<DirectUpload?> CreateDirectUploadAsync(string key, string contentType, TimeSpan validFor, CancellationToken ct = default);

        /// <summary>Whether <see cref="CreateDirectUploadAsync"/> hands out URLs at all.</summary>
        bool SupportsDirectUpload { get; }

        /// <summary>The stored size of a key, or null when nothing is there.</summary>
        Task<long?> GetSizeAsync(string key, CancellationToken ct = default);

        /// <summary>Copies a key's bytes to a local file (for ffmpeg, which wants a path).</summary>
        Task DownloadToFileAsync(string key, string path, CancellationToken ct = default);

        /// <summary>Streams bytes into a key without holding them in memory — the API-routed
        /// upload of a source video.</summary>
        Task PutStreamAsync(string key, Stream content, string contentType, CancellationToken ct = default);
    }

    /// <summary>A signed URL the browser PUTs the file to, with the one header it must send.</summary>
    public sealed record DirectUpload(string Url, string ContentType, DateTime ExpiresAt);

    public sealed class DiskMediaStorage : IMediaStorage
    {
        private readonly string _root;
        private readonly string _publicBase;
        private readonly IHttpContextAccessor _http;

        public DiskMediaStorage(IOptions<MediaOptions> options, IWebHostEnvironment env, IHttpContextAccessor http)
        {
            var o = options.Value.Disk;
            _root = Path.GetFullPath(Path.Combine(env.ContentRootPath, o.RootPath));
            _publicBase = o.PublicBaseUrl.TrimEnd('/');
            _http = http;
        }

        public async Task PutAsync(string key, byte[] bytes, string contentType, CancellationToken ct = default)
        {
            var path = PathFor(key);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllBytesAsync(path, bytes, ct);
        }

        public Task DeleteAsync(string key, CancellationToken ct = default)
        {
            var path = PathFor(key);
            if (File.Exists(path)) File.Delete(path);
            return Task.CompletedTask;
        }

        public bool SupportsDirectUpload => false;

        /// <summary>A disk has no signed URLs; the browser uploads through the API.</summary>
        public Task<DirectUpload?> CreateDirectUploadAsync(string key, string contentType, TimeSpan validFor, CancellationToken ct = default) =>
            Task.FromResult<DirectUpload?>(null);

        public Task<long?> GetSizeAsync(string key, CancellationToken ct = default)
        {
            var info = new FileInfo(PathFor(key));
            return Task.FromResult(info.Exists ? info.Length : (long?)null);
        }

        public async Task DownloadToFileAsync(string key, string path, CancellationToken ct = default)
        {
            await using var source = File.OpenRead(PathFor(key));
            await using var target = File.Create(path);
            await source.CopyToAsync(target, ct);
        }

        public async Task PutStreamAsync(string key, Stream content, string contentType, CancellationToken ct = default)
        {
            var path = PathFor(key);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await using var target = File.Create(path);
            await content.CopyToAsync(target, ct);
        }

        /// <summary>
        /// <c>Media:Disk:PublicBaseUrl</c>, or else this API's origin from the request being
        /// served. A file stored outside any request — a video cut, made by the background worker —
        /// has no request to ask, and must not be given a relative "/uploads/media/…" URL: the
        /// browser resolves it against the SPA's origin, which answers with its own page. That is
        /// how cuts once played nothing in development (docs/media/video-cuts.md, "Where the files
        /// are served from"). So without a base and without a request this refuses, loudly.
        /// </summary>
        public string UrlFor(string key)
        {
            if (_publicBase.Length > 0) return $"{_publicBase}/{key}";
            var request = _http.HttpContext?.Request
                ?? throw new InvalidOperationException(
                    "Media:Disk:PublicBaseUrl is not set, and a file stored outside a request (a video cut) " +
                    "can't take this API's origin from one. Set it to where this API serves /uploads/media, " +
                    "e.g. https://localhost:7153/uploads/media.");
            return $"{request.Scheme}://{request.Host}/uploads/media/{key}";
        }

        /// <summary>Keys are built by us from a hex hash, but the path is still checked to stay
        /// under the root, so a malformed key can never write outside it.</summary>
        private string PathFor(string key)
        {
            var full = Path.GetFullPath(Path.Combine(_root, key));
            if (!full.StartsWith(_root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
                throw new InvalidOperationException($"Media key '{key}' resolves outside the storage root.");
            return full;
        }
    }

    /// <summary>
    /// Cloudflare R2 through its S3-compatible API. Objects are written with a one-year immutable
    /// cache header: keys are content hashes, so a URL's bytes never change and Cloudflare's cache
    /// can keep them forever. docs/media/media-pipeline.md, "Launch setup".
    /// </summary>
    public sealed class R2MediaStorage : IMediaStorage, IDisposable
    {
        private readonly AmazonS3Client _client;
        private readonly string _bucket;
        private readonly string _publicBase;

        public R2MediaStorage(IOptions<MediaOptions> options)
        {
            var o = options.Value.R2;
            if (string.IsNullOrWhiteSpace(o.AccountId) || string.IsNullOrWhiteSpace(o.AccessKeyId)
                || string.IsNullOrWhiteSpace(o.SecretAccessKey) || string.IsNullOrWhiteSpace(o.Bucket)
                || string.IsNullOrWhiteSpace(o.PublicBaseUrl))
                throw new InvalidOperationException(
                    "Media:Storage is R2 but Media:R2 is incomplete (AccountId, AccessKeyId, SecretAccessKey, Bucket, PublicBaseUrl).");

            _client = new AmazonS3Client(
                new BasicAWSCredentials(o.AccessKeyId, o.SecretAccessKey),
                new AmazonS3Config
                {
                    ServiceURL = $"https://{o.AccountId}.r2.cloudflarestorage.com",
                    ForcePathStyle = true,
                    AuthenticationRegion = "auto",
                    // R2 rejects the CRC checksums the SDK adds by default since 3.7.4xx/4.x.
                    RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
                    ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
                });
            _bucket = o.Bucket;
            _publicBase = o.PublicBaseUrl.TrimEnd('/');
        }

        public async Task PutAsync(string key, byte[] bytes, string contentType, CancellationToken ct = default)
        {
            using var stream = new MemoryStream(bytes, writable: false);
            var request = new PutObjectRequest
            {
                BucketName = _bucket,
                Key = key,
                InputStream = stream,
                ContentType = contentType,
                // R2 does not support streaming (aws-chunked) payload signatures.
                DisablePayloadSigning = true,
                UseChunkEncoding = false,
            };
            request.Headers.CacheControl = "public, max-age=31536000, immutable";
            await _client.PutObjectAsync(request, ct);
        }

        public async Task DeleteAsync(string key, CancellationToken ct = default) =>
            await _client.DeleteObjectAsync(new DeleteObjectRequest { BucketName = _bucket, Key = key }, ct);

        public string UrlFor(string key) => $"{_publicBase}/{key}";

        public bool SupportsDirectUpload => true;

        /// <summary>
        /// A presigned PUT. The content type is part of the signature, so the browser can't store
        /// the object as anything else. S3 presigned PUTs can't cap the size (R2 has no POST
        /// policies), so the completing request checks it and deletes an oversized object.
        /// Needs a CORS rule on the bucket allowing PUT from the site's origin.
        /// </summary>
        public Task<DirectUpload?> CreateDirectUploadAsync(string key, string contentType, TimeSpan validFor, CancellationToken ct = default)
        {
            var expires = DateTime.UtcNow.Add(validFor);
            var url = _client.GetPreSignedURL(new GetPreSignedUrlRequest
            {
                BucketName = _bucket,
                Key = key,
                Verb = HttpVerb.PUT,
                Expires = expires,
                ContentType = contentType,
            });
            return Task.FromResult<DirectUpload?>(new DirectUpload(url, contentType, expires));
        }

        public async Task<long?> GetSizeAsync(string key, CancellationToken ct = default)
        {
            try
            {
                var meta = await _client.GetObjectMetadataAsync(_bucket, key, ct);
                return meta.ContentLength;
            }
            catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                return null;
            }
        }

        public async Task DownloadToFileAsync(string key, string path, CancellationToken ct = default)
        {
            using var response = await _client.GetObjectAsync(_bucket, key, ct);
            await using var target = File.Create(path);
            await response.ResponseStream.CopyToAsync(target, ct);
        }

        public async Task PutStreamAsync(string key, Stream content, string contentType, CancellationToken ct = default)
        {
            var request = new PutObjectRequest
            {
                BucketName = _bucket,
                Key = key,
                InputStream = content,
                ContentType = contentType,
                DisablePayloadSigning = true,
                UseChunkEncoding = false,
            };
            await _client.PutObjectAsync(request, ct);
        }

        public void Dispose() => _client.Dispose();
    }
}
