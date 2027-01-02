using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;

namespace QuizAPI.Services.Media.Stock.Video
{
    /// <summary>
    /// Pixabay videos (https://pixabay.com/api/docs/, "Search Videos"). Free key from a Pixabay
    /// account (<see cref="StockImageOptions.PixabayApiKey"/>); blank switches it off. Content
    /// License: free, commercial use and editing allowed, no attribution required — but not
    /// "standalone" redistribution (a file passed on unchanged), which a cut into a question isn't.
    /// The API asks that results show where they come from, and that requests be cached for 24 hours
    /// (<see cref="SearchCacheMinutes"/>). docs/media/free-video-sources.md §2.2.
    /// </summary>
    public sealed class PixabayVideoProvider(HttpClient http, IOptions<StockImageOptions> options, ILogger<PixabayVideoProvider>? logger = null) : IStockVideoProvider
    {
        public const string ApiUrl = "https://pixabay.com/api/videos/";
        public const string LicenseName = "Pixabay Content License";
        public const string LicenseUrl = "https://pixabay.com/service/license-summary/";

        private readonly StockImageOptions _o = options.Value;

        public string Id => "pixabay";
        public string Name => "Pixabay";
        public bool Enabled => !string.IsNullOrWhiteSpace(_o.PixabayApiKey);

        /// <summary>Pixabay's API terms: "requests must be cached for 24 hours".</summary>
        public int SearchCacheMinutes => Math.Max(_o.SearchCacheMinutes, 24 * 60);

        public IReadOnlySet<string> Hosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "cdn.pixabay.com" };

        public async Task<StockVideoSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            // safesearch: these clips end up in quizzes children play.
            using var doc = await GetJsonAsync(
                $"q={Uri.EscapeDataString(query)}&per_page={Math.Clamp(_o.PageSize, 3, 200)}&page={page}&safesearch=true", ct);
            var root = doc.RootElement;
            var items = new List<StockVideoDTO>();
            foreach (var hit in Hits(root))
            {
                var small = Rendition(hit, "small") ?? Rendition(hit, "tiny");
                var thumb = Str(hit, "videos", "small", "thumbnail") ?? Str(hit, "videos", "tiny", "thumbnail");
                if (small is null || thumb is null || !hit.TryGetProperty("id", out var id)) continue;
                var best = Rendition(hit, "medium") ?? small;
                items.Add(new StockVideoDTO
                {
                    Provider = Id,
                    Id = id.GetRawText(),
                    ThumbUrl = thumb,
                    DurationMs = Int(hit, "duration") is var seconds && seconds > 0 ? seconds * 1000 : null,
                    Width = best.Width,
                    Height = best.Height,
                    Title = TitleFromTags(Str(hit, "tags")),
                    Author = Str(hit, "user"),
                    License = LicenseName,
                });
            }
            var total = root.TryGetProperty("totalHits", out var t) && t.TryGetInt32(out var n) ? n : 0;
            return new StockVideoSearchResultDTO { Items = items, Page = page, HasMore = page * _o.PageSize < total };
        }

        public async Task<StockVideoDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!long.TryParse(id, out var numeric) || numeric <= 0) return null;
            using var doc = await GetJsonAsync($"id={numeric}", ct, badRequestIsNull: true);
            if (doc is null) return null;
            var hit = Hits(doc.RootElement).FirstOrDefault();
            if (hit.ValueKind != JsonValueKind.Object) return null;

            var files = new[] { "large", "medium", "small", "tiny" }
                .Select(size => Rendition(hit, size)).OfType<VideoRendition>().ToList();
            var download = VideoRendition.Pick(files, StockVideoService.TargetShortEdge);
            var preview = VideoRendition.PickPreview(files);
            if (download is null || preview is null) return null;

            var user = Str(hit, "user");
            var userId = hit.TryGetProperty("user_id", out var uid) ? uid.GetRawText() : null;
            return new StockVideoDetail(new Uri(download.Url), new Uri(preview.Url), TitleFromTags(Str(hit, "tags")),
                new MediaImportCredit(
                    MediaSource.Pixabay,
                    Author: user,
                    AuthorUrl: user is not null && userId is not null ? $"https://pixabay.com/users/{Uri.EscapeDataString(user)}-{userId}/" : null,
                    SourceUrl: Str(hit, "pageURL"),
                    License: LicenseName,
                    LicenseUrl: LicenseUrl));
        }

        /// <summary>Pixabay has no titles, only tags: "dog, frisbee, catch" → "Dog, frisbee, catch".</summary>
        public static string? TitleFromTags(string? tags)
        {
            if (string.IsNullOrWhiteSpace(tags)) return null;
            var text = tags.Trim();
            return char.ToUpperInvariant(text[0]) + text[1..];
        }

        /// <summary>One size of a hit's video. An absent size comes back with an empty URL and size 0.</summary>
        private static VideoRendition? Rendition(JsonElement hit, string size)
        {
            var url = Str(hit, "videos", size, "url");
            if (string.IsNullOrWhiteSpace(url)) return null;
            if (!hit.TryGetProperty("videos", out var videos) || !videos.TryGetProperty(size, out var r)) return null;
            return new VideoRendition(url, Int(r, "width"), Int(r, "height"));
        }

        internal static IEnumerable<JsonElement> Hits(JsonElement root) =>
            root.TryGetProperty("hits", out var hits) && hits.ValueKind == JsonValueKind.Array
                ? hits.EnumerateArray().ToList()
                : Enumerable.Empty<JsonElement>();

        private static string? Str(JsonElement e, params string[] path) => PexelsProvider.Str(e, path);

        private static int Int(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.TryGetInt32(out var i) ? i : 0;

        private async Task<JsonDocument> GetJsonAsync(string query, CancellationToken ct) =>
            (await GetJsonAsync(query, ct, badRequestIsNull: false))!;

        private Task<JsonDocument?> GetJsonAsync(string query, CancellationToken ct, bool badRequestIsNull) =>
            GetJsonAsync(http, ApiUrl, _o.PixabayApiKey, query, logger, ct, badRequestIsNull);

        internal static async Task<JsonDocument?> GetJsonAsync(
            HttpClient http, string apiUrl, string key, string query, ILogger? logger, CancellationToken ct, bool badRequestIsNull)
        {
            if (string.IsNullOrWhiteSpace(key)) throw new ServiceUnavailableException("Pixabay isn't set up on this site.");
            using var response = await http.GetAsync($"{apiUrl}?key={Uri.EscapeDataString(key)}&{query}", ct);
            // Pixabay answers an unknown id with 400 ("[ERROR 400] "id" is out of valid range").
            if (badRequestIsNull && response.StatusCode == HttpStatusCode.BadRequest) return null;
            if (!response.IsSuccessStatusCode)
            {
                // Pixabay's own words and its limit headers, for whoever reads the log: "busy" alone
                // can't tell a spent limit from a refused key (both seen 2026-12-20).
                var said = await response.Content.ReadAsStringAsync(ct);
                var reset = Header(response, "X-RateLimit-Reset");
                logger?.LogWarning(
                    "Pixabay answered {Status}: {Body} (limit {Limit}, remaining {Remaining}, resets in {Reset} s)",
                    (int)response.StatusCode, said.Length > 200 ? said[..200] : said,
                    Header(response, "X-RateLimit-Limit"), Header(response, "X-RateLimit-Remaining"), reset);
                throw new ServiceUnavailableException(
                    response.StatusCode == HttpStatusCode.TooManyRequests
                        ? $"Pixabay is busy — try again {When(reset)}, or search another library."
                        : "Pixabay couldn't be reached. Try again in a moment.");
            }
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            return await JsonDocument.ParseAsync(body, cancellationToken: ct);
        }

        private static string? Header(HttpResponseMessage r, string name) =>
            r.Headers.TryGetValues(name, out var v) ? v.FirstOrDefault() : null;

        /// <summary>"in about 42 seconds" / "in about 3 minutes" from X-RateLimit-Reset (seconds
        /// until the key's window resets), or "later" without it.</summary>
        private static string When(string? reset) =>
            !int.TryParse(reset, out var s) || s <= 0 ? "later"
            : s <= 90 ? $"in about {s} seconds"
            : $"in about {(int)Math.Ceiling(s / 60.0)} minutes";

        public static void Configure(HttpClient client)
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            // Without one, Cloudflare in front of Pixabay lets a single request through and then answers
            // 429 "Rate limit exceeded", long before the key's own 100 a minute (measured 2027-01-02).
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "OxygenQuiz/1.0");
            client.DefaultRequestHeaders.Accept.Add(new System.Net.Http.Headers.MediaTypeWithQualityHeaderValue("application/json"));
        }
    }
}
