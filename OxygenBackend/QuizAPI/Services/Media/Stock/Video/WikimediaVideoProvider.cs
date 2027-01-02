using System.Globalization;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;

namespace QuizAPI.Services.Media.Stock.Video
{
    /// <summary>
    /// Videos on Wikimedia Commons — the same API, licence filter and User-Agent as Commons images
    /// (<see cref="WikimediaProvider"/>): public domain, CC0, CC BY and CC BY-SA only, checked
    /// again at import. CC BY and BY-SA <b>require</b> the credit, with the licence; BY-SA also asks
    /// that the cut we make is shared under the same licence, which the credit line states.
    /// docs/media/free-video-sources.md §2.4.
    ///
    /// <para>Commons stores WebM/Ogg originals and serves transcodes of them ("derivatives") at
    /// fixed heights; the download is the smallest derivative at least 720 high, as for the others.</para>
    /// </summary>
    public sealed class WikimediaVideoProvider(HttpClient http, IOptions<StockImageOptions> options) : IStockVideoProvider
    {
        private const string Fields = "url|size|mime|extmetadata|derivatives";
        private const string MetadataFields = "LicenseShortName|LicenseUrl|Artist|ObjectName|NonFree";

        private static readonly HashSet<string> VideoMimes = new(StringComparer.OrdinalIgnoreCase)
        {
            "video/webm", "application/ogg", "video/ogg", "video/mpeg", "video/mp4",
        };

        private readonly StockImageOptions _o = options.Value;

        public string Id => "wikimedia";
        public string Name => "Wikimedia Commons";
        public bool Enabled => true;
        public int SearchCacheMinutes => _o.SearchCacheMinutes;
        public IReadOnlySet<string> Hosts { get; } =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "upload.wikimedia.org", "thumb.wikimedia.org" };

        public async Task<StockVideoSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct)
        {
            var offset = (page - 1) * _o.PageSize;
            using var doc = await GetJsonAsync(
                "action=query&format=json&formatversion=2&generator=search&gsrnamespace=6" +
                $"&gsrsearch={Uri.EscapeDataString("filetype:video " + query)}&gsrlimit={_o.PageSize}&gsroffset={offset}" +
                $"&prop=videoinfo&viprop={Uri.EscapeDataString(Fields)}&viurlwidth=400" +
                $"&viextmetadatafilter={Uri.EscapeDataString(MetadataFields)}", ct);
            var root = doc.RootElement;

            var ranked = new List<(int Rank, StockVideoDTO Item)>();
            foreach (var p in Pages(root))
            {
                if (Info(p) is not { } vi || !Usable(vi, out var license)) continue;
                var thumb = WikimediaProvider.HttpsUrl(Str(vi, "thumburl"));
                if (thumb is null) continue;
                ranked.Add((p.TryGetProperty("index", out var idx) && idx.TryGetInt32(out var r) ? r : int.MaxValue, new StockVideoDTO
                {
                    Provider = Id,
                    Id = p.GetProperty("pageid").GetRawText(),
                    ThumbUrl = thumb,
                    DurationMs = Duration(vi),
                    Width = Int(vi, "width"),
                    Height = Int(vi, "height"),
                    Title = Title(p, vi),
                    Author = Meta(vi, "Artist") is { } a ? WikimediaProvider.PlainText(a) : null,
                    License = license,
                }));
            }
            return new StockVideoSearchResultDTO
            {
                Items = ranked.OrderBy(x => x.Rank).Select(x => x.Item).ToList(),
                Page = page,
                HasMore = root.TryGetProperty("continue", out _),
            };
        }

        public async Task<StockVideoDetail?> GetAsync(string id, CancellationToken ct)
        {
            if (!long.TryParse(id, out var pageId) || pageId <= 0) return null;
            using var doc = await GetJsonAsync(
                $"action=query&format=json&formatversion=2&pageids={pageId}" +
                $"&prop=videoinfo&viprop={Uri.EscapeDataString(Fields)}" +
                $"&viextmetadatafilter={Uri.EscapeDataString(MetadataFields)}", ct);

            var page = Pages(doc.RootElement).FirstOrDefault();
            if (page.ValueKind != JsonValueKind.Object) return null;
            if (!page.TryGetProperty("ns", out var ns) || ns.GetInt32() != 6) return null;
            if (Info(page) is not { } vi || !Usable(vi, out var license)) return null;
            if (Duration(vi) is int length && length > _o.MaxImportedVideoSeconds * 1000)
                throw new AppValidationException(
                    $"That video is {length / 60000} min {length / 1000 % 60} s long — free videos can be at most {_o.MaxImportedVideoSeconds / 60} minutes. Try a shorter one.");

            var renditions = new List<VideoRendition>();
            if (vi.TryGetProperty("derivatives", out var ds) && ds.ValueKind == JsonValueKind.Array)
                foreach (var d in ds.EnumerateArray())
                {
                    var src = WikimediaProvider.HttpsUrl(Str(d, "src"));
                    // Transcodes only, not the original: originals can be huge, and the transcodes
                    // are what Commons itself plays.
                    if (src is null || !src.Contains("/transcoded/", StringComparison.Ordinal)) continue;
                    // Only what a browser can play: the editor previews this file as it is.
                    if (!PlaysInBrowsers(Str(d, "type"))) continue;
                    renditions.Add(new VideoRendition(src, Int(d, "width"), Int(d, "height")));
                }
            var download = VideoRendition.Pick(renditions, StockVideoService.TargetShortEdge);
            var preview = VideoRendition.PickPreview(renditions);
            if (download is null || preview is null) return null;

            var artist = Meta(vi, "Artist") is { } a ? WikimediaProvider.PlainText(a) : null;
            return new StockVideoDetail(new Uri(download.Url), new Uri(preview.Url), Title(page, vi),
                new MediaImportCredit(
                    MediaSource.Wikimedia,
                    Author: string.IsNullOrWhiteSpace(artist) ? null : artist,
                    AuthorUrl: null,
                    SourceUrl: WikimediaProvider.HttpsUrl(Str(vi, "descriptionurl")),
                    License: license,
                    LicenseUrl: WikimediaProvider.HttpsUrl(Meta(vi, "LicenseUrl"))));
        }

        private static bool Usable(JsonElement vi, out string? license)
        {
            license = Meta(vi, "LicenseShortName")?.Trim();
            var mime = Str(vi, "mime");
            return mime is not null && VideoMimes.Contains(mime) && WikimediaProvider.IsAllowedLicense(license, Meta(vi, "NonFree"));
        }

        /// <summary>Commons gives a media file's length in seconds, as a number.</summary>
        private static int? Duration(JsonElement vi) =>
            vi.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number && d.TryGetDouble(out var s) && s > 0
                ? (int)Math.Round(s * 1000, MidpointRounding.AwayFromZero) : null;

        private static string? Title(JsonElement page, JsonElement vi)
        {
            if (Meta(vi, "ObjectName") is { } name && !string.IsNullOrWhiteSpace(name)) return WikimediaProvider.PlainText(name);
            var title = Str(page, "title");
            if (title is null) return null;
            title = title.StartsWith("File:", StringComparison.Ordinal) ? title[5..] : title;
            var dot = title.LastIndexOf('.');
            return dot > 0 ? title[..dot] : title;
        }

        private static IEnumerable<JsonElement> Pages(JsonElement root) =>
            root.TryGetProperty("query", out var q) && q.TryGetProperty("pages", out var pages) && pages.ValueKind == JsonValueKind.Array
                ? pages.EnumerateArray().ToList()
                : Enumerable.Empty<JsonElement>();

        private static JsonElement? Info(JsonElement page) =>
            page.TryGetProperty("videoinfo", out var arr) && arr.ValueKind == JsonValueKind.Array && arr.GetArrayLength() > 0
                ? arr[0] : null;

        private static string? Meta(JsonElement vi, string key) => PexelsProvider.Str(vi, "extmetadata", key, "value");
        private static string? Str(JsonElement e, string key) => PexelsProvider.Str(e, key);

        private static int Int(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) ? (int)d : 0;

        private async Task<JsonDocument> GetJsonAsync(string query, CancellationToken ct)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{WikimediaProvider.ApiUrl}?{query}");
            if (!string.IsNullOrWhiteSpace(_o.WikimediaAccessToken))
                request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _o.WikimediaAccessToken);
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                throw new ServiceUnavailableException(response.StatusCode == HttpStatusCode.TooManyRequests
                    ? "Wikimedia Commons is busy right now — try again later, or search another library."
                    : "Wikimedia Commons couldn't be reached. Try again in a moment.");
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            var doc = await JsonDocument.ParseAsync(body, cancellationToken: ct);
            try { WikimediaProvider.ThrowIfError(doc.RootElement); }
            catch { doc.Dispose(); throw; }
            return doc;
        }

        /// <summary>
        /// Whether a Commons transcode plays in every current browser: WebM (VP9, VP8, AV1) or
        /// MP4 with H.264. Commons also lists MPEG-4 Part 2 in QuickTime (<c>mp4v</c>), Ogg
        /// Theora, audio-only files and an HLS playlist; a browser plays the sound of the first
        /// two over a black frame, which is what the editor showed until 2026-12-17. The cut
        /// itself would decode any of them (ffmpeg), but the preview has to play in the browser,
        /// and download and preview come from the same list.
        /// </summary>
        public static bool PlaysInBrowsers(string? type)
        {
            if (string.IsNullOrWhiteSpace(type)) return false;
            var t = type.Trim().ToLowerInvariant();
            if (t.Contains("mp4v")) return false;
            return t.StartsWith("video/webm") || t.StartsWith("video/mp4");
        }
    }
}
