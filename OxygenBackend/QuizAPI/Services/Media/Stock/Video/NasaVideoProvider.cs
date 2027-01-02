using System.Globalization;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;

namespace QuizAPI.Services.Media.Stock.Video
{
    /// <summary>
    /// The NASA Image and Video Library (https://images.nasa.gov, API at images-api.nasa.gov — no
    /// key). NASA's own media is "generally not subject to copyright in the United States"; it may
    /// not be used to imply NASA endorses anything, and the NASA insignia isn't ours to use. Credit
    /// to NASA is asked and always shown. docs/media/free-video-sources.md §2.3.
    ///
    /// <para><b>The library also holds partners' footage</b> (a launch filmed by the launch company,
    /// a contractor's animation), which is <i>not</i> NASA's to give away. So a video is accepted
    /// only when every credit it carries — photographer, secondary creator, the file's own Credit
    /// and Creator fields — is NASA's or absent (<see cref="IsNasaCredit"/>). Search hides what the
    /// search answer already shows is someone else's; import checks the file's metadata too.</para>
    /// </summary>
    public sealed class NasaVideoProvider(HttpClient http, IOptions<StockImageOptions> options) : IStockVideoProvider
    {
        public const string ApiBase = "https://images-api.nasa.gov/";
        public const string LicenseName = "Public domain (NASA)";
        public const string LicenseUrl = "https://www.nasa.gov/nasa-brand-center/images-and-media/";

        private readonly StockImageOptions _o = options.Value;

        public string Id => "nasa";
        public string Name => "NASA";
        public bool Enabled => true;
        public int SearchCacheMinutes => _o.SearchCacheMinutes;

        public IReadOnlySet<string> Hosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "images-assets.nasa.gov" };

        public async Task<StockVideoSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            using var doc = await GetJsonAsync(
                $"search?q={Uri.EscapeDataString(query)}&media_type=video&page={page}&page_size={_o.PageSize}", ct);
            var collection = doc!.RootElement.GetProperty("collection");
            var items = new List<StockVideoDTO>();
            if (collection.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var item in arr.EnumerateArray())
                {
                    if (Data(item) is not { } d) continue;
                    if (!IsNasaCredit(Str(d, "photographer")) || !IsNasaCredit(Str(d, "secondary_creator"))) continue;
                    var thumb = Thumb(item);
                    var id = Str(d, "nasa_id");
                    if (thumb is null || !IsNasaId(id)) continue;
                    items.Add(new StockVideoDTO
                    {
                        Provider = Id,
                        Id = id!,
                        ThumbUrl = thumb,
                        DurationMs = null,
                        Title = Str(d, "title"),
                        Author = CreditName(Str(d, "photographer")),
                        License = LicenseName,
                    });
                }
            var hasMore = collection.TryGetProperty("links", out var links) && links.ValueKind == JsonValueKind.Array
                && links.EnumerateArray().Any(l => Str(l, "rel") == "next");
            return new StockVideoSearchResultDTO { Items = items, Page = page, HasMore = hasMore };
        }

        public async Task<StockVideoDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!IsNasaId(id)) return null;

            using var search = await GetJsonAsync($"search?nasa_id={Uri.EscapeDataString(id)}", ct);
            var first = search!.RootElement.GetProperty("collection").TryGetProperty("items", out var items)
                && items.ValueKind == JsonValueKind.Array && items.GetArrayLength() > 0 ? items[0] : default;
            if (first.ValueKind != JsonValueKind.Object || Data(first) is not { } d) return null;
            if (Str(d, "media_type") != "video" || Str(d, "nasa_id") != id) return null;
            var photographer = Str(d, "photographer");
            if (!IsNasaCredit(photographer) || !IsNasaCredit(Str(d, "secondary_creator"))) return null;

            using var manifest = await GetJsonAsync($"asset/{Uri.EscapeDataString(id)}", ct, notFoundIsNull: true);
            if (manifest is null) return null;
            var files = (manifest.RootElement.GetProperty("collection").TryGetProperty("items", out var f) && f.ValueKind == JsonValueKind.Array
                    ? f.EnumerateArray().Select(x => Https(Str(x, "href"))).OfType<string>().ToList()
                    : new List<string>());

            // The file's own embedded credit can name the partner the search answer doesn't.
            var meta = files.FirstOrDefault(u => u.EndsWith("/metadata.json", StringComparison.OrdinalIgnoreCase));
            var durationMs = (int?)null;
            if (meta is not null && IsOnHost(meta))
            {
                using var m = await GetJsonAsync(meta, ct, notFoundIsNull: true);
                if (m is not null)
                {
                    var root = m.RootElement;
                    if (!IsNasaFile(root)) return null;
                    durationMs = ParseDuration(MetaText(root, "QuickTime:Duration"));
                }
            }
            if (durationMs is int length && length > _o.MaxImportedVideoSeconds * 1000)
                throw new AppValidationException(
                    $"That NASA video is {length / 60000} min {length / 1000 % 60} s long — free videos can be at most {_o.MaxImportedVideoSeconds / 60} minutes. Try a shorter one.");

            // NASA's renditions by name. "medium" is 720p for HD originals; a long video takes the
            // smaller "small" so the download stays well under the source size limit.
            var order = durationMs is > 5 * 60 * 1000
                ? new[] { "small", "medium", "mobile" }
                : new[] { "medium", "small", "large", "mobile" };
            var download = order.Select(n => Rendition(files, n)).FirstOrDefault(u => u is not null);
            var preview = new[] { "small", "mobile", "medium" }.Select(n => Rendition(files, n)).FirstOrDefault(u => u is not null);
            if (download is null || preview is null) return null;

            return new StockVideoDetail(new Uri(download), new Uri(preview), Str(d, "title"),
                new MediaImportCredit(
                    MediaSource.Nasa,
                    Author: CreditName(photographer) ?? "NASA",
                    AuthorUrl: null,
                    SourceUrl: $"https://images.nasa.gov/details/{Uri.EscapeDataString(id)}",
                    License: LicenseName,
                    LicenseUrl: LicenseUrl));
        }

        /// <summary>
        /// A credit we can take as NASA's own: none at all, or one that names NASA ("NASA",
        /// "NASA/Bill Ingalls", "NASA's Goddard Space Flight Center"). Anything else — "Rocket Lab",
        /// "SpaceX", "ESA" — is someone else's footage that NASA republished.
        /// </summary>
        public static bool IsNasaCredit(string? credit) =>
            string.IsNullOrWhiteSpace(credit) || credit.Contains("NASA", StringComparison.OrdinalIgnoreCase);

        /// <summary>The same rule over the credits embedded in the file itself (its metadata.json).</summary>
        internal static bool IsNasaFile(JsonElement metadata) =>
            new[] { "XMP:Credit", "AVAIL:Creator", "AVAIL:SecondaryCreator", "XMP:Creator", "IPTC:Credit" }
                .All(key => IsNasaCredit(MetaText(metadata, key)));

        /// <summary>"NASA/Bill Ingalls" stays; a bare "NASA" (or none) is the provider itself, not a person.</summary>
        internal static string? CreditName(string? photographer) =>
            string.IsNullOrWhiteSpace(photographer) ? null : photographer.Trim();

        /// <summary>NASA ids are letters, digits, spaces and <c>-_.</c> ("jsc2021m000010_Space to
        /// Ground_360_210305") — anything else isn't one. They are escaped before going in a URL.</summary>
        public static bool IsNasaId(string? id) =>
            !string.IsNullOrWhiteSpace(id) && id.Length <= 200 && id == id.Trim()
            && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.' or ' ');

        /// <summary>"0:06:03" → 363000.</summary>
        public static int? ParseDuration(string? value) =>
            TimeSpan.TryParse(value, CultureInfo.InvariantCulture, out var t) && t > TimeSpan.Zero ? (int)t.TotalMilliseconds : null;

        private string? Rendition(List<string> files, string name) =>
            files.FirstOrDefault(u => u.EndsWith($"~{name}.mp4", StringComparison.OrdinalIgnoreCase) && IsOnHost(u));

        private bool IsOnHost(string url) =>
            Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && Hosts.Contains(uri.Host);

        /// <summary>The 400-wide still ("~medium.jpg"), else whatever still the answer has.</summary>
        private string? Thumb(JsonElement item)
        {
            if (!item.TryGetProperty("links", out var links) || links.ValueKind != JsonValueKind.Array) return null;
            var urls = links.EnumerateArray().Where(l => Str(l, "render") == "image" || Str(l, "rel") == "preview")
                .Select(l => Https(Str(l, "href"))).OfType<string>().Where(IsOnHost).ToList();
            return urls.FirstOrDefault(u => u.EndsWith("~medium.jpg", StringComparison.OrdinalIgnoreCase)) ?? urls.FirstOrDefault();
        }

        internal static JsonElement? Data(JsonElement item) =>
            item.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array && data.GetArrayLength() > 0
                ? data[0] : null;

        private static string? MetaText(JsonElement root, string key) =>
            root.TryGetProperty(key, out var v) ? v.ValueKind switch
            {
                JsonValueKind.String => v.GetString(),
                JsonValueKind.Array => string.Join(", ", v.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString())),
                _ => null,
            } : null;

        /// <summary>The API writes its own links as http://; every NASA media host serves https.</summary>
        internal static string? Https(string? url) =>
            url is not null && url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + url[7..] : url;

        internal static string? Str(JsonElement e, string key) =>
            e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

        private Task<JsonDocument?> GetJsonAsync(string pathOrUrl, CancellationToken ct, bool notFoundIsNull = false) =>
            GetJsonAsync(http, pathOrUrl, ct, notFoundIsNull);

        internal static async Task<JsonDocument?> GetJsonAsync(HttpClient http, string pathOrUrl, CancellationToken ct, bool notFoundIsNull = false)
        {
            using var response = await http.GetAsync(pathOrUrl, ct);
            if (notFoundIsNull && response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden) return null;
            if (!response.IsSuccessStatusCode)
                throw new ServiceUnavailableException(
                    response.StatusCode == HttpStatusCode.TooManyRequests
                        ? "NASA's library is busy right now — try again later, or search another library."
                        : "NASA's library couldn't be reached. Try again in a moment.");
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            return await JsonDocument.ParseAsync(body, cancellationToken: ct);
        }

        public static void Configure(HttpClient client)
        {
            client.BaseAddress = new Uri(ApiBase);
            client.Timeout = TimeSpan.FromSeconds(15);
        }
    }
}
