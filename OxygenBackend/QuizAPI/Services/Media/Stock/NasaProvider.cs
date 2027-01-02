using System.Text.Json;
using Microsoft.Extensions.Options;
using QuizAPI.Models.Media;
using QuizAPI.Services.Media.Stock.Video;

namespace QuizAPI.Services.Media.Stock
{
    /// <summary>
    /// Images from NASA's Image and Video Library: space and science, no key. The same library and
    /// the same rule as <see cref="NasaVideoProvider"/> — only what every credit says is NASA's own,
    /// checked on the search answer and again, with the file's embedded credit, at import.
    /// </summary>
    public sealed class NasaProvider(HttpClient http, IOptions<StockImageOptions> options) : IStockImageProvider
    {
        private readonly StockImageOptions _o = options.Value;

        public string Id => "nasa";
        public string Name => "NASA";
        public bool Enabled => true;
        public IReadOnlySet<string> DownloadHosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "images-assets.nasa.gov" };

        public async Task<StockSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            using var doc = await NasaVideoProvider.GetJsonAsync(http,
                $"search?q={Uri.EscapeDataString(query)}&media_type=image&page={page}&page_size={_o.PageSize}", ct);
            var collection = doc!.RootElement.GetProperty("collection");
            var items = new List<StockImageDTO>();
            foreach (var item in Array(collection, "items"))
            {
                if (NasaVideoProvider.Data(item) is not { } d || !IsNasas(d)) continue;
                var id = NasaVideoProvider.Str(d, "nasa_id");
                var links = Array(item, "links").ToList();
                var thumb = Pick(links.Select(l => NasaVideoProvider.Str(l, "href")), "small", "medium", "thumb");
                // The service refuses a longer id at import, so don't offer it.
                if (thumb is null || !NasaVideoProvider.IsNasaId(id) || id!.Length > StockImageService.MaxIdLength) continue;
                var largest = links.OrderByDescending(l => Int(l, "width")).FirstOrDefault();
                items.Add(new StockImageDTO
                {
                    Provider = Id,
                    Id = id,
                    ThumbUrl = thumb,
                    Width = Int(largest, "width"),
                    Height = Int(largest, "height"),
                    Title = NasaVideoProvider.Str(d, "title"),
                    Author = Credit(d),
                    License = NasaVideoProvider.LicenseName,
                });
            }
            return new StockSearchResultDTO
            {
                Items = items,
                Page = page,
                HasMore = Array(collection, "links").Any(l => NasaVideoProvider.Str(l, "rel") == "next"),
            };
        }

        public async Task<StockImageDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!NasaVideoProvider.IsNasaId(id)) return null;
            using var search = await NasaVideoProvider.GetJsonAsync(http, $"search?nasa_id={Uri.EscapeDataString(id)}", ct);
            var first = Array(search!.RootElement.GetProperty("collection"), "items").FirstOrDefault();
            if (first.ValueKind != JsonValueKind.Object || NasaVideoProvider.Data(first) is not { } d) return null;
            if (NasaVideoProvider.Str(d, "media_type") != "image" || NasaVideoProvider.Str(d, "nasa_id") != id || !IsNasas(d)) return null;

            using var manifest = await NasaVideoProvider.GetJsonAsync(http, $"asset/{Uri.EscapeDataString(id)}", ct, notFoundIsNull: true);
            if (manifest is null) return null;
            var files = Array(manifest.RootElement.GetProperty("collection"), "items")
                .Select(f => NasaVideoProvider.Https(NasaVideoProvider.Str(f, "href"))).OfType<string>().ToList();

            var meta = files.FirstOrDefault(u => u.EndsWith("/metadata.json", StringComparison.OrdinalIgnoreCase));
            if (meta is not null && Uri.TryCreate(meta, UriKind.Absolute, out var metaUri) && DownloadHosts.Contains(metaUri.Host))
            {
                using var m = await NasaVideoProvider.GetJsonAsync(http, meta, ct, notFoundIsNull: true);
                if (m is not null && !NasaVideoProvider.IsNasaFile(m.RootElement)) return null;
            }

            // "large" is 1920 wide and "medium" 1280; a small original has neither, and is then itself the best.
            var download = Pick(files, "large", "medium", "orig", "small");
            if (download is null) return null;
            return new StockImageDetail(new Uri(download), new MediaImportCredit(
                MediaSource.Nasa,
                Author: Credit(d) ?? "NASA",
                AuthorUrl: null,
                SourceUrl: $"https://images.nasa.gov/details/{Uri.EscapeDataString(id)}",
                License: NasaVideoProvider.LicenseName,
                LicenseUrl: NasaVideoProvider.LicenseUrl));
        }

        private static bool IsNasas(JsonElement d) =>
            NasaVideoProvider.IsNasaCredit(NasaVideoProvider.Str(d, "photographer"))
            && NasaVideoProvider.IsNasaCredit(NasaVideoProvider.Str(d, "secondary_creator"));

        /// <summary>A photo names its photographer; a telescope's image names its team as the secondary creator.</summary>
        private static string? Credit(JsonElement d) =>
            NasaVideoProvider.CreditName(NasaVideoProvider.Str(d, "photographer"))
            ?? NasaVideoProvider.CreditName(NasaVideoProvider.Str(d, "secondary_creator"));

        /// <summary>The first of these sizes there is, as a format the pipeline takes ("…~large.jpg").</summary>
        private static string? Pick(IEnumerable<string?> urls, params string[] sizes)
        {
            var all = urls.Select(NasaVideoProvider.Https).OfType<string>().ToList();
            return sizes.Select(size => all.FirstOrDefault(u => new[] { ".jpg", ".jpeg", ".png" }
                .Any(ext => u.EndsWith($"~{size}{ext}", StringComparison.OrdinalIgnoreCase)))).FirstOrDefault(u => u is not null);
        }

        private static IEnumerable<JsonElement> Array(JsonElement e, string key) =>
            e.TryGetProperty(key, out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray().ToList() : Enumerable.Empty<JsonElement>();

        private static int Int(JsonElement e, string key) =>
            e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : 0;
    }
}
