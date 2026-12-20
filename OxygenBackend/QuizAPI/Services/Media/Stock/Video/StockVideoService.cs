using System.Net;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QuizAPI.Exceptions;

namespace QuizAPI.Services.Media.Stock.Video
{
    public interface IStockVideoService
    {
        IReadOnlyList<StockProviderDTO> Providers();
        Task<StockVideoSearchResultDTO> SearchAsync(string provider, string? query, int page, CancellationToken ct = default);
        Task<StockVideoImportDTO> ImportAsync(Guid userId, StockVideoImportCM cm, CancellationToken ct = default);
    }

    /// <summary>
    /// "Find a free video" in the Video question editor (docs/media/free-video-sources.md): search
    /// Pexels, Pixabay, NASA and Wikimedia Commons, and import a chosen video as the question's
    /// source — then it is cut exactly like an upload.
    ///
    /// <para><b>Imported, never hotlinked</b> (ADR 0054, after ADR 0035 for images). Playing from the
    /// library's server would hand every player the whole video — the reveal included — before they
    /// answer, and a question would break whenever the library moved or deleted the file. The
    /// server downloads one file per chosen video, from the hosts the provider declares, and from
    /// then on it is our asset. Only the editor's preview, while the author sets the stop point,
    /// plays from the library — the same way the search grid shows its stills.</para>
    ///
    /// <para><b>The import takes a provider and an id — never a URL, never a credit</b>, as for
    /// images: the provider is asked about the id, and the credit is what the provider says.</para>
    /// </summary>
    public sealed class StockVideoService(
        IEnumerable<IStockVideoProvider> providers,
        IVideoCutService videos,
        IHttpClientFactory httpFactory,
        IMemoryCache cache,
        IOptions<StockImageOptions> options) : IStockVideoService
    {
        public const string DownloadClient = "stock-video-download";
        /// <summary>We store 720p (<c>Media:Video:MaxShortEdge</c>); a bigger download is thrown away.</summary>
        public const int TargetShortEdge = 720;
        private const int MaxRedirects = 3;

        /// <summary>The order the editor offers them in: the libraries with the most everyday footage first.</summary>
        public static readonly string[] Order = { "pexels", "pixabay", "nasa", "wikimedia" };

        private readonly StockImageOptions _o = options.Value;
        private readonly Dictionary<string, IStockVideoProvider> _providers =
            providers.ToDictionary(p => p.Id, StringComparer.OrdinalIgnoreCase);

        public IReadOnlyList<StockProviderDTO> Providers() =>
            Order.Where(_providers.ContainsKey).Select(id => _providers[id])
                .Select(p => new StockProviderDTO { Id = p.Id, Name = p.Name, Enabled = p.Enabled }).ToList();

        public async Task<StockVideoSearchResultDTO> SearchAsync(string provider, string? query, int page, CancellationToken ct = default)
        {
            var source = Resolve(provider);
            var q = (query ?? string.Empty).Trim();
            if (q.Length == 0) throw new AppValidationException("Type something to search for.");
            if (q.Length > StockImageService.MaxQueryLength)
                throw new AppValidationException($"Keep the search under {StockImageService.MaxQueryLength} characters.");
            if (page < 1 || page > StockImageService.MaxPage)
                throw new AppValidationException($"Pages run from 1 to {StockImageService.MaxPage}.");

            var key = $"stockvideo:{source.Id}:{q.ToLowerInvariant()}:{page}";
            if (cache.TryGetValue(key, out StockVideoSearchResultDTO? hit) && hit is not null) return hit;

            var result = await Reach(source, () => source.SearchAsync(q, page, ct), ct);
            // Stills load in the author's browser: https, and only from the library's own hosts.
            // A video we already know is too long isn't offered.
            result.Items = result.Items
                .Where(i => IsOnHost(i.ThumbUrl, source.Hosts))
                .Where(i => i.DurationMs is not int ms || ms <= _o.MaxImportedVideoSeconds * 1000)
                .ToList();
            cache.Set(key, result, TimeSpan.FromMinutes(source.SearchCacheMinutes));
            return result;
        }

        public async Task<StockVideoImportDTO> ImportAsync(Guid userId, StockVideoImportCM cm, CancellationToken ct = default)
        {
            var source = Resolve(cm.Provider);
            if (string.IsNullOrWhiteSpace(cm.Id) || cm.Id.Length > 200)
                throw new AppValidationException("Choose a video to import.");

            var detail = await Reach(source, () => source.GetAsync(cm.Id.Trim(), ct), ct)
                ?? throw new NotFoundException("That video isn't available any more, or its licence doesn't allow reuse.");
            if (!IsOnHost(detail.DownloadUrl.AbsoluteUri, source.Hosts) || !IsOnHost(detail.PreviewUrl.AbsoluteUri, source.Hosts))
                throw new AppValidationException("That video can't be imported.");

            var http = httpFactory.CreateClient(DownloadClient);
            using var response = await Reach(source, () => GetFollowingAsync(http, detail.DownloadUrl, source.Hosts, ct), ct);
            if (!response.IsSuccessStatusCode)
                throw new ServiceUnavailableException($"The video couldn't be downloaded from {source.Name}. Try another.");
            await using var body = await response.Content.ReadAsStreamAsync(ct);

            var asset = await videos.ImportSourceAsync(userId, body, detail.Credit, _o.MaxImportedVideoSeconds, ct);
            return new StockVideoImportDTO
            {
                Source = VideoCutService.ToSourceDto(asset),
                PreviewUrl = detail.PreviewUrl.AbsoluteUri,
                Title = detail.Title,
                Credit = MediaService.ToDto(asset).Credit ?? new(),
            };
        }

        /// <summary>
        /// GET that follows a redirect only while it stays on the library's own hosts — a CDN may
        /// answer with one, but a redirect is never a way out of the declared hosts.
        /// </summary>
        private static async Task<HttpResponseMessage> GetFollowingAsync(HttpClient http, Uri url, IReadOnlySet<string> hosts, CancellationToken ct)
        {
            for (var hop = 0; ; hop++)
            {
                var response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
                if ((int)response.StatusCode is < 300 or >= 400) return response;
                var location = response.Headers.Location;
                response.Dispose();
                if (location is null || hop >= MaxRedirects)
                    throw new AppValidationException("That video can't be imported.");
                var next = location.IsAbsoluteUri ? location : new Uri(url, location);
                if (!IsOnHost(next.AbsoluteUri, hosts)) throw new AppValidationException("That video can't be imported.");
                url = next;
            }
        }

        /// <summary>A library that can't be reached at all is "try again later", like one that answers 429.</summary>
        private static async Task<T> Reach<T>(IStockVideoProvider source, Func<Task<T>> call, CancellationToken ct)
        {
            try { return await call(); }
            catch (HttpRequestException) { throw Unreachable(source); }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw Unreachable(source); }
            catch (System.Text.Json.JsonException) { throw Unreachable(source); }
            catch (KeyNotFoundException) { throw Unreachable(source); }
            catch (InvalidOperationException) { throw Unreachable(source); }
        }

        private static ServiceUnavailableException Unreachable(IStockVideoProvider source) =>
            new($"{source.Name} couldn't be reached. Try again in a moment.");

        public static bool IsOnHost(string? url, IReadOnlySet<string> hosts) =>
            Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps
            && hosts.Contains(uri.Host);

        private IStockVideoProvider Resolve(string? provider)
        {
            if (string.IsNullOrWhiteSpace(provider) || !_providers.TryGetValue(provider, out var source))
                throw new AppValidationException("Search Pexels, Pixabay, NASA or Wikimedia Commons.");
            if (!source.Enabled) throw new ServiceUnavailableException($"{source.Name} isn't set up on this site.");
            return source;
        }
    }
}
