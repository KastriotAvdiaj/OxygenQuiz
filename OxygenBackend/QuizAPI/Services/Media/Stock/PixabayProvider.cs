using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using QuizAPI.Models.Media;
using QuizAPI.Services.Media.Stock.Video;

namespace QuizAPI.Services.Media.Stock
{
    /// <summary>
    /// Pixabay images (https://pixabay.com/api/docs/, "Search Images"): general photos and
    /// illustrations, with the same key, licence and terms as <see cref="PixabayVideoProvider"/> —
    /// results name Pixabay, searches are kept 24 hours, and a chosen image is stored, not hotlinked.
    /// </summary>
    public sealed class PixabayProvider(HttpClient http, IOptions<StockImageOptions> options, ILogger<PixabayProvider>? logger = null) : IStockImageProvider
    {
        public const string ApiUrl = "https://pixabay.com/api/";

        private readonly StockImageOptions _o = options.Value;

        public string Id => "pixabay";
        public string Name => "Pixabay";
        public bool Enabled => !string.IsNullOrWhiteSpace(_o.PixabayApiKey);
        public int? MinSearchCacheMinutes => 24 * 60;

        /// <summary>Image links are pixabay.com/get/…; its small previews are on the CDN.</summary>
        public IReadOnlySet<string> DownloadHosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "pixabay.com", "cdn.pixabay.com" };

        public async Task<StockSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            // safesearch: these end up in quizzes children play. A page past the last is a 400, not an empty list.
            using var doc = await GetJsonAsync(
                $"q={Uri.EscapeDataString(query)}&per_page={Math.Clamp(_o.PageSize, 3, 200)}&page={page}&safesearch=true", ct);
            var items = new List<StockImageDTO>();
            if (doc is null) return new StockSearchResultDTO { Items = items, Page = page };
            foreach (var hit in PixabayVideoProvider.Hits(doc.RootElement))
            {
                var thumb = PexelsProvider.Str(hit, "webformatURL");
                if (thumb is null || !hit.TryGetProperty("id", out var id)) continue;
                items.Add(new StockImageDTO
                {
                    Provider = Id,
                    Id = id.GetRawText(),
                    ThumbUrl = thumb,
                    Width = Int(hit, "imageWidth"),
                    Height = Int(hit, "imageHeight"),
                    Title = PixabayVideoProvider.TitleFromTags(PexelsProvider.Str(hit, "tags")),
                    Author = PexelsProvider.Str(hit, "user"),
                    License = PixabayVideoProvider.LicenseName,
                });
            }
            return new StockSearchResultDTO { Items = items, Page = page, HasMore = page * _o.PageSize < Int(doc.RootElement, "totalHits") };
        }

        public async Task<StockImageDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!long.TryParse(id, out var numeric) || numeric <= 0) return null;
            using var doc = await GetJsonAsync($"id={numeric}", ct);
            if (doc is null) return null;
            var hit = PixabayVideoProvider.Hits(doc.RootElement).FirstOrDefault();
            var download = PexelsProvider.Str(hit, "largeImageURL") ?? PexelsProvider.Str(hit, "webformatURL");
            if (download is null || !Uri.TryCreate(download, UriKind.Absolute, out var url)) return null;

            var user = PexelsProvider.Str(hit, "user");
            return new StockImageDetail(url, new MediaImportCredit(
                MediaSource.Pixabay,
                Author: user,
                AuthorUrl: user is not null && hit.TryGetProperty("user_id", out var uid)
                    ? $"https://pixabay.com/users/{Uri.EscapeDataString(user)}-{uid.GetRawText()}/" : null,
                SourceUrl: PexelsProvider.Str(hit, "pageURL"),
                License: PixabayVideoProvider.LicenseName,
                LicenseUrl: PixabayVideoProvider.LicenseUrl));
        }

        private Task<JsonDocument?> GetJsonAsync(string query, CancellationToken ct) =>
            PixabayVideoProvider.GetJsonAsync(http, ApiUrl, _o.PixabayApiKey, query, logger, ct, badRequestIsNull: true);

        private static int Int(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.TryGetInt32(out var i) ? i : 0;
    }
}
