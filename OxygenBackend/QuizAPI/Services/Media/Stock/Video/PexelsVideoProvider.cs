using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;

namespace QuizAPI.Services.Media.Stock.Video
{
    /// <summary>
    /// Pexels videos (https://www.pexels.com/api/documentation/, "Videos"). The same key and the same
    /// 200-requests-an-hour budget as Pexels photos (<see cref="StockImageOptions.PexelsApiKey"/>).
    /// Pexels License: free, commercial use and editing allowed, credit not required — but the API's
    /// own guidelines ask for a link to Pexels and to credit the videographer, which our credit line
    /// does (docs/media/free-video-sources.md §2.1).
    /// </summary>
    public sealed class PexelsVideoProvider(HttpClient http, IOptions<StockImageOptions> options) : IStockVideoProvider
    {
        private readonly StockImageOptions _o = options.Value;

        public string Id => "pexels";
        public string Name => "Pexels";
        public bool Enabled => !string.IsNullOrWhiteSpace(_o.PexelsApiKey);
        public int SearchCacheMinutes => _o.SearchCacheMinutes;

        /// <summary>Files on videos.pexels.com; stills on images.pexels.com.</summary>
        public IReadOnlySet<string> Hosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "videos.pexels.com", "images.pexels.com" };

        public async Task<StockVideoSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            using var doc = await GetJsonAsync(
                $"videos/search?query={Uri.EscapeDataString(query)}&per_page={_o.PageSize}&page={page}", ct);
            var root = doc!.RootElement;
            var items = new List<StockVideoDTO>();
            if (root.TryGetProperty("videos", out var videos) && videos.ValueKind == JsonValueKind.Array)
                foreach (var v in videos.EnumerateArray())
                {
                    var thumb = PexelsProvider.Str(v, "image");
                    if (thumb is null || !v.TryGetProperty("id", out var id)) continue;
                    items.Add(new StockVideoDTO
                    {
                        Provider = Id,
                        Id = id.GetRawText(),
                        ThumbUrl = thumb,
                        DurationMs = Int(v, "duration") is var seconds && seconds > 0 ? seconds * 1000 : null,
                        Width = Int(v, "width"),
                        Height = Int(v, "height"),
                        Title = TitleFromUrl(PexelsProvider.Str(v, "url")),
                        Author = PexelsProvider.Str(v, "user", "name"),
                        License = PexelsProvider.LicenseName,
                    });
                }
            return new StockVideoSearchResultDTO
            {
                Items = items,
                Page = page,
                HasMore = root.TryGetProperty("next_page", out var next) && next.ValueKind == JsonValueKind.String,
            };
        }

        public async Task<StockVideoDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!long.TryParse(id, out var numeric) || numeric <= 0) return null;
            using var doc = await GetJsonAsync($"videos/videos/{numeric}", ct, notFoundIsNull: true);
            if (doc is null) return null;
            var v = doc.RootElement;

            var files = new List<VideoRendition>();
            if (v.TryGetProperty("video_files", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var f in arr.EnumerateArray())
                {
                    // MP4 only: the editor previews it in every browser, and ffmpeg reads it directly.
                    if (!string.Equals(PexelsProvider.Str(f, "file_type"), "video/mp4", StringComparison.OrdinalIgnoreCase)) continue;
                    if (PexelsProvider.Str(f, "link") is { } link) files.Add(new VideoRendition(link, Int(f, "width"), Int(f, "height")));
                }
            var download = VideoRendition.Pick(files, StockVideoService.TargetShortEdge);
            var preview = VideoRendition.PickPreview(files);
            if (download is null || preview is null) return null;

            return new StockVideoDetail(new Uri(download.Url), new Uri(preview.Url), TitleFromUrl(PexelsProvider.Str(v, "url")),
                new MediaImportCredit(
                    MediaSource.Pexels,
                    Author: PexelsProvider.Str(v, "user", "name"),
                    AuthorUrl: PexelsProvider.Str(v, "user", "url"),
                    SourceUrl: PexelsProvider.Str(v, "url"),
                    License: PexelsProvider.LicenseName,
                    LicenseUrl: PexelsProvider.LicenseUrl));
        }

        /// <summary>
        /// Pexels videos have no title field; the page URL carries one —
        /// <c>https://www.pexels.com/video/a-dog-catching-a-frisbee-3571264/</c> → "A dog catching a frisbee".
        /// </summary>
        public static string? TitleFromUrl(string? url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return null;
            var slug = uri.AbsolutePath.TrimEnd('/').Split('/').LastOrDefault();
            if (string.IsNullOrEmpty(slug)) return null;
            var words = slug.Split('-', StringSplitOptions.RemoveEmptyEntries).ToList();
            if (words.Count > 0 && words[^1].All(char.IsDigit)) words.RemoveAt(words.Count - 1);
            if (words.Count == 0) return null;
            var text = string.Join(' ', words);
            return char.ToUpperInvariant(text[0]) + text[1..];
        }

        private async Task<JsonDocument?> GetJsonAsync(string path, CancellationToken ct, bool notFoundIsNull = false)
        {
            if (!Enabled) throw new ServiceUnavailableException("Pexels isn't set up on this site.");
            using var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.TryAddWithoutValidation("Authorization", _o.PexelsApiKey);
            using var response = await http.SendAsync(request, ct);
            if (notFoundIsNull && response.StatusCode == HttpStatusCode.NotFound) return null;
            if (!response.IsSuccessStatusCode)
                throw new ServiceUnavailableException(
                    response.StatusCode == HttpStatusCode.TooManyRequests
                        ? "Pexels is busy right now — try again later, or search another library."
                        : "Pexels couldn't be reached. Try again in a moment.");
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            return await JsonDocument.ParseAsync(body, cancellationToken: ct);
        }

        private static int Int(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.TryGetInt32(out var i) ? i : 0;
    }
}
