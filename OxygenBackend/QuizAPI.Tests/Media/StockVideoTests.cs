using System.Net;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;
using QuizAPI.Models.Media;
using QuizAPI.Services.Media;
using QuizAPI.Services.Media.Stock;
using QuizAPI.Services.Media.Stock.Video;
using Xunit;

namespace QuizAPI.Tests.Media;

/// <summary>
/// "Find a free video" (docs/media/free-video-sources.md, ADR 0054): what each library's search
/// offers, what the import trusts (the provider, never the client), where it downloads from, which
/// rendition, and the credit that follows the clip through the cut onto the question.
/// </summary>
public class StockVideoTests
{
    private sealed class FakeHttp : HttpMessageHandler
    {
        public readonly List<Uri> Requests = new();
        public readonly List<string?> Authorizations = new();
        private readonly List<(string Prefix, Func<HttpResponseMessage> Respond)> _routes = new();

        public FakeHttp On(string prefix, string json, HttpStatusCode status, params (string Name, string Value)[] headers)
        {
            _routes.Add((prefix, () =>
            {
                var r = new HttpResponseMessage(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
                foreach (var (name, value) in headers) r.Headers.TryAddWithoutValidation(name, value);
                return r;
            }));
            return this;
        }

        public FakeHttp On(string prefix, string json, HttpStatusCode status = HttpStatusCode.OK)
        {
            _routes.Add((prefix, () => new HttpResponseMessage(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") }));
            return this;
        }

        public FakeHttp OnBytes(string prefix, byte[] bytes)
        {
            _routes.Add((prefix, () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) }));
            return this;
        }

        public FakeHttp Redirect(string prefix, string to)
        {
            _routes.Add((prefix, () =>
            {
                var r = new HttpResponseMessage(HttpStatusCode.Found);
                r.Headers.Location = new Uri(to);
                return r;
            }));
            return this;
        }

        /// <summary>Forgets every route — the first match wins, so a test that answers one URL
        /// differently each time clears it first.</summary>
        public void Clear() => _routes.Clear();

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request.RequestUri!);
            Authorizations.Add(request.Headers.TryGetValues("Authorization", out var a) ? a.Single() : null);
            var route = _routes.FirstOrDefault(r => request.RequestUri!.AbsoluteUri.StartsWith(r.Prefix, StringComparison.Ordinal));
            return Task.FromResult(route.Respond?.Invoke() ?? new HttpResponseMessage(HttpStatusCode.NotFound));
        }
    }

    private sealed class Factory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class World
    {
        public readonly FakeHttp Http = new();
        public readonly VideoWorld Video = new();
        public readonly MemoryCache Cache = new(new MemoryCacheOptions());
        public StockImageOptions Options { get; init; } = new() { PexelsApiKey = "pexels-key", PixabayApiKey = "pixabay-key", PageSize = 24 };

        private Microsoft.Extensions.Options.IOptions<StockImageOptions> O => Microsoft.Extensions.Options.Options.Create(Options);

        private HttpClient Client(Action<HttpClient>? configure = null)
        {
            var c = new HttpClient(Http, false);
            configure?.Invoke(c);
            return c;
        }

        public async Task<T> With<T>(Func<StockVideoService, Task<T>> f)
        {
            await using var ctx = Video.Context();
            var providers = new IStockVideoProvider[]
            {
                new PexelsVideoProvider(Client(PexelsProvider.Configure), O),
                new PixabayVideoProvider(Client(), O),
                new NasaVideoProvider(Client(NasaVideoProvider.Configure), O),
                new WikimediaVideoProvider(Client(), O),
            };
            return await f(new StockVideoService(providers, Video.Videos(ctx), new Factory(Http), Cache, O));
        }

        /// <summary>The file a library serves: whatever bytes, ffprobe (fake) says a 30 s 720p video.</summary>
        public void Serves(string url, int seed = 1, int durationMs = 30_000)
        {
            Video.Tools.NextProbe = new VideoProbe(durationMs, 1280, 720, HasAudio: true);
            Http.OnBytes(url, VideoWorld.SourceBytes(seed));
        }
    }


    /// <summary>Fills @@0@@, @@1@@ … in a JSON template — JSON's own braces make interpolated raw strings awkward.</summary>
    private static string Fill(string template, params object?[] values)
    {
        for (var i = 0; i < values.Length; i++) template = template.Replace($"@@{i}@@", values[i]?.ToString());
        return template;
    }

    // ── Pexels ──────────────────────────────────────────────────────────────────────────

    private const string PexelsVideo = """
        {"id":3571264,"width":3840,"height":2160,"duration":14,
         "url":"https://www.pexels.com/video/a-dog-catching-a-frisbee-3571264/",
         "image":"https://images.pexels.com/videos/3571264/free-video-3571264.jpg",
         "user":{"id":1,"name":"Jane Doe","url":"https://www.pexels.com/@jane"},
         "video_files":[
           {"id":1,"quality":"uhd","file_type":"video/mp4","width":3840,"height":2160,"link":"https://videos.pexels.com/video-files/3571264/uhd.mp4"},
           {"id":2,"quality":"hd","file_type":"video/mp4","width":1920,"height":1080,"link":"https://videos.pexels.com/video-files/3571264/hd1080.mp4"},
           {"id":3,"quality":"hd","file_type":"video/mp4","width":1280,"height":720,"link":"https://videos.pexels.com/video-files/3571264/hd720.mp4"},
           {"id":4,"quality":"sd","file_type":"video/mp4","width":640,"height":360,"link":"https://videos.pexels.com/video-files/3571264/sd360.mp4"},
           {"id":5,"quality":"sd","file_type":"video/webm","width":426,"height":240,"link":"https://videos.pexels.com/video-files/3571264/sd.webm"}]}
        """;

    [Fact]
    public async Task Pexels_search_offers_its_videos_with_the_key_and_leaves_out_what_is_too_long_or_off_host()
    {
        var w = new World();
        w.Http.On("https://api.pexels.com/v1/videos/search", Fill("""
            {"page":1,"next_page":"https://api.pexels.com/v1/videos/search/?page=2","videos":[
              @@0@@,
              {"id":2,"width":1920,"height":1080,"duration":900,"url":"https://www.pexels.com/video/long-2/","image":"https://images.pexels.com/videos/2/a.jpg","user":{"name":"A"}},
              {"id":3,"width":1920,"height":1080,"duration":10,"url":"https://www.pexels.com/video/elsewhere-3/","image":"https://evil.example/a.jpg","user":{"name":"B"}}]}
            """, (object?)(PexelsVideo)));

        var result = await w.With(s => s.SearchAsync("pexels", "dog", 1));

        var only = Assert.Single(result.Items);
        Assert.Equal("3571264", only.Id);
        Assert.Equal(14_000, only.DurationMs);
        Assert.Equal("A dog catching a frisbee", only.Title);
        Assert.Equal("Jane Doe", only.Author);
        Assert.True(result.HasMore);
        Assert.Equal("pexels-key", w.Http.Authorizations.Single());

        // The same search again costs Pexels nothing (200 requests an hour for the whole site).
        await w.With(s => s.SearchAsync("pexels", "DOG", 1));
        Assert.Single(w.Http.Requests);
    }

    [Fact]
    public async Task Pexels_import_downloads_the_720p_file_from_its_host_and_keeps_the_credit()
    {
        var w = new World();
        w.Http.On("https://api.pexels.com/v1/videos/videos/3571264", PexelsVideo);
        w.Serves("https://videos.pexels.com/video-files/3571264/hd720.mp4");

        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "3571264" }));

        Assert.Contains(w.Http.Requests, u => u.AbsoluteUri.EndsWith("/hd720.mp4"));
        Assert.DoesNotContain(w.Http.Requests, u => u.AbsoluteUri.EndsWith("/uhd.mp4") || u.AbsoluteUri.EndsWith("/hd1080.mp4"));
        Assert.Equal("https://videos.pexels.com/video-files/3571264/sd360.mp4", imported.PreviewUrl);
        Assert.Equal("Video: Jane Doe / Pexels", imported.Credit.Line);

        var asset = (await w.Video.Assets()).Single(a => a.Id == imported.Source.AssetId);
        Assert.Equal(MediaSource.Pexels, asset.Source);
        Assert.Equal("https://www.pexels.com/video/a-dog-catching-a-frisbee-3571264/", asset.CreditSourceUrl);
        Assert.Equal("Pexels License", asset.CreditLicense);
        Assert.True(asset.StorageKey.StartsWith(VideoStorageKeys.SourcePrefix), "an import is a source, like an upload");
    }

    [Fact]
    public async Task A_download_that_redirects_off_the_librarys_hosts_is_refused_and_one_that_stays_is_followed()
    {
        var w = new World();
        w.Http.On("https://api.pexels.com/v1/videos/videos/3571264", PexelsVideo);
        w.Http.Redirect("https://videos.pexels.com/video-files/3571264/hd720.mp4", "https://evil.example/x.mp4");
        await Assert.ThrowsAsync<AppValidationException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "3571264" })));
        Assert.DoesNotContain(w.Http.Requests, u => u.Host == "evil.example");

        var ok = new World();
        ok.Http.On("https://api.pexels.com/v1/videos/videos/3571264", PexelsVideo);
        ok.Http.Redirect("https://videos.pexels.com/video-files/3571264/hd720.mp4", "https://videos.pexels.com/cdn/hd720.mp4");
        ok.Serves("https://videos.pexels.com/cdn/hd720.mp4");
        var imported = await ok.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "3571264" }));
        Assert.NotEqual(Guid.Empty, imported.Source.AssetId);
    }

    [Fact]
    public async Task A_library_without_a_key_is_offered_switched_off_and_refuses()
    {
        var w = new World { Options = new StockImageOptions { PageSize = 24 } };
        var providers = await w.With(s => Task.FromResult(s.Providers()));

        Assert.Equal(new[] { "pexels", "pixabay", "nasa", "wikimedia" }, providers.Select(p => p.Id));
        Assert.False(providers.Single(p => p.Id == "pexels").Enabled);
        Assert.False(providers.Single(p => p.Id == "pixabay").Enabled);
        Assert.True(providers.Single(p => p.Id == "nasa").Enabled);
        await Assert.ThrowsAsync<ServiceUnavailableException>(() => w.With(s => s.SearchAsync("pixabay", "dog", 1)));
        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.SearchAsync("youtube", "dog", 1)));
        await Assert.ThrowsAsync<AppValidationException>(() => w.With(s => s.SearchAsync("nasa", "  ", 1)));
    }

    // ── Pixabay ─────────────────────────────────────────────────────────────────────────

    private static string PixabayHit(int id = 125, int duration = 12) => Fill("""
        {"id":@@0@@,"pageURL":"https://pixabay.com/videos/id-@@1@@/","type":"film","tags":"dog, frisbee, catch","duration":@@2@@,
         "videos":{
           "large":{"url":"","width":0,"height":0,"size":0,"thumbnail":""},
           "medium":{"url":"https://cdn.pixabay.com/video/@@3@@_medium.mp4","width":1920,"height":1080,"size":9000000,"thumbnail":"https://cdn.pixabay.com/video/@@4@@_medium.jpg"},
           "small":{"url":"https://cdn.pixabay.com/video/@@5@@_small.mp4","width":1280,"height":720,"size":4000000,"thumbnail":"https://cdn.pixabay.com/video/@@6@@_small.jpg"},
           "tiny":{"url":"https://cdn.pixabay.com/video/@@7@@_tiny.mp4","width":960,"height":540,"size":2000000,"thumbnail":"https://cdn.pixabay.com/video/@@8@@_tiny.jpg"}},
         "user_id":1281706,"user":"Coverr-Free-Footage"}
        """, (object?)(id), (object?)(id), (object?)(duration), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id));

    [Fact]
    public async Task Pixabay_search_asks_for_safe_results_and_is_kept_for_a_day_as_its_terms_ask()
    {
        var w = new World();
        w.Http.On("https://pixabay.com/api/videos/", Fill("""{"total":1,"totalHits":1,"hits":[@@0@@]}""", (object?)(PixabayHit())));

        var result = await w.With(s => s.SearchAsync("pixabay", "dog", 1));

        var item = Assert.Single(result.Items);
        Assert.Equal("Dog, frisbee, catch", item.Title);
        Assert.Equal("https://cdn.pixabay.com/video/125_small.jpg", item.ThumbUrl);
        Assert.Contains("safesearch=true", w.Http.Requests.Single().Query);
        Assert.Contains("key=pixabay-key", w.Http.Requests.Single().Query);
        Assert.Equal(24 * 60, new PixabayVideoProvider(new HttpClient(), Microsoft.Extensions.Options.Options.Create(w.Options)).SearchCacheMinutes);
    }

    /// <summary>
    /// Pixabay's limit is per key, per minute, and it says when the minute is up
    /// (X-RateLimit-Reset). The author is told when to come back, not just "busy" (2026-12-20).
    /// </summary>
    [Theory]
    [InlineData("42", "in about 42 seconds")]
    [InlineData("150", "in about 3 minutes")]
    [InlineData(null, "later")]
    public async Task Pixabay_says_when_its_limit_resets(string? reset, string expected)
    {
        var w = new World();
        var headers = reset is null
            ? new[] { ("X-RateLimit-Remaining", "0") }
            : new[] { ("X-RateLimit-Remaining", "0"), ("X-RateLimit-Reset", reset) };
        w.Http.On("https://pixabay.com/api/videos/", "Too many requests", (HttpStatusCode)429, headers);

        var busy = await Assert.ThrowsAsync<ServiceUnavailableException>(() => w.With(s => s.SearchAsync("pixabay", "lightning", 1)));

        Assert.Contains("Pixabay", busy.Message);
        Assert.Contains(expected, busy.Message);
    }

    [Fact]
    public async Task Pixabay_import_takes_the_720p_rendition_and_credits_the_contributor()
    {
        var w = new World();
        w.Http.On("https://pixabay.com/api/videos/?key=pixabay-key&id=125", Fill("""{"total":1,"totalHits":1,"hits":[@@0@@]}""", (object?)(PixabayHit())));
        w.Serves("https://cdn.pixabay.com/video/125_small.mp4");

        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pixabay", Id = "125" }));

        Assert.Equal("Video: Coverr-Free-Footage / Pixabay", imported.Credit.Line);
        var asset = (await w.Video.Assets()).Single(a => a.Id == imported.Source.AssetId);
        Assert.Equal(MediaSource.Pixabay, asset.Source);
        Assert.Equal("https://pixabay.com/users/Coverr-Free-Footage-1281706/", asset.CreditAuthorUrl);
        Assert.Equal("https://pixabay.com/videos/id-125/", asset.CreditSourceUrl);
    }

    [Fact]
    public async Task An_id_a_library_doesnt_know_is_not_found()
    {
        var w = new World();
        w.Http.On("https://pixabay.com/api/videos/", "[ERROR 400] \"id\" is out of valid range.", HttpStatusCode.BadRequest);
        await Assert.ThrowsAsync<NotFoundException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pixabay", Id = "999999999" })));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "../etc" })));
    }

    // ── NASA ────────────────────────────────────────────────────────────────────────────

    private static string NasaItem(string id, string? photographer = null) => Fill("""
        {"href":"https://images-assets.nasa.gov/video/@@0@@/collection.json",
         "data":[{"nasa_id":"@@1@@","media_type":"video","title":"Title @@2@@","center":"JSC"@@3@@}],
         "links":[{"href":"https://images-assets.nasa.gov/video/@@4@@/@@5@@~medium.jpg","rel":"alternate","render":"image"}]}
        """, (object?)(id), (object?)(id), (object?)(id), (object?)(photographer is null ? "" : $",\"photographer\":\"{photographer}\""), (object?)(id), (object?)(id));

    private static string NasaManifest(string id) => Fill("""
        {"collection":{"items":[
          {"href":"http://images-assets.nasa.gov/video/@@0@@/@@1@@~orig.mp4"},
          {"href":"http://images-assets.nasa.gov/video/@@2@@/@@3@@~large.mp4"},
          {"href":"http://images-assets.nasa.gov/video/@@4@@/@@5@@~medium.mp4"},
          {"href":"http://images-assets.nasa.gov/video/@@6@@/@@7@@~small.mp4"},
          {"href":"http://images-assets.nasa.gov/video/@@8@@/@@9@@~mobile.mp4"},
          {"href":"http://images-assets.nasa.gov/video/@@10@@/metadata.json"}]}}
        """, (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id), (object?)(id));

    private static void Nasa(World w, string id, string? photographer = null, string metadata = """{"QuickTime:Duration":"0:00:30"}""")
    {
        w.Http.On($"https://images-api.nasa.gov/search?nasa_id={id}", Fill("""{"collection":{"items":[@@0@@]}}""", (object?)(NasaItem(id, photographer))));
        w.Http.On($"https://images-api.nasa.gov/asset/{id}", NasaManifest(id));
        w.Http.On($"https://images-assets.nasa.gov/video/{id}/metadata.json", metadata);
    }

    [Fact]
    public async Task NASA_search_hides_footage_its_answer_credits_to_someone_else()
    {
        var w = new World();
        w.Http.On("https://images-api.nasa.gov/search?q=launch", Fill("""
            {"collection":{"items":[@@0@@,@@1@@,@@2@@],
             "links":[{"rel":"next","href":"http://images-api.nasa.gov/search?q=launch&page=2"}]}}
            """, (object?)(NasaItem("ours", "NASA/Bill Ingalls")), (object?)(NasaItem("partner", "Rocket Lab")), (object?)(NasaItem("plain"))));

        var result = await w.With(s => s.SearchAsync("nasa", "launch", 1));

        Assert.Equal(new[] { "ours", "plain" }, result.Items.Select(i => i.Id));
        Assert.True(result.HasMore);
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("NASA", true)]
    [InlineData("NASA/Joel Kowsky", true)]
    [InlineData("NASA's Goddard Space Flight Center", true)]
    [InlineData("Rocket Lab", false)]
    [InlineData("SpaceX", false)]
    [InlineData("ESA", false)]
    public void NASA_credits_only_NASA_or_none(string? credit, bool accepted) =>
        Assert.Equal(accepted, NasaVideoProvider.IsNasaCredit(credit));

    [Fact]
    public async Task NASA_import_takes_the_medium_file_over_https_and_credits_NASA()
    {
        var w = new World();
        Nasa(w, "iss-water");
        w.Serves("https://images-assets.nasa.gov/video/iss-water/iss-water~medium.mp4");

        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "nasa", Id = "iss-water" }));

        Assert.Equal("Video: NASA", imported.Credit.Line);
        Assert.Equal("https://images-assets.nasa.gov/video/iss-water/iss-water~small.mp4", imported.PreviewUrl);
        var asset = (await w.Video.Assets()).Single(a => a.Id == imported.Source.AssetId);
        Assert.Equal(MediaSource.Nasa, asset.Source);
        Assert.Equal("https://images.nasa.gov/details/iss-water", asset.CreditSourceUrl);
    }

    [Fact]
    public async Task NASA_import_refuses_a_file_whose_own_credit_is_a_partners()
    {
        var w = new World();
        Nasa(w, "launch", metadata: """{"XMP:Credit":"Rocket Lab","QuickTime:Duration":"0:00:30"}""");

        await Assert.ThrowsAsync<NotFoundException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "nasa", Id = "launch" })));
        Assert.DoesNotContain(w.Http.Requests, u => u.AbsolutePath.EndsWith(".mp4"));
    }

    [Fact]
    public async Task A_video_longer_than_ten_minutes_is_refused_before_it_is_downloaded()
    {
        var w = new World();
        Nasa(w, "briefing", metadata: """{"QuickTime:Duration":"0:45:00"}""");

        var ex = await Assert.ThrowsAsync<AppValidationException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "nasa", Id = "briefing" })));
        Assert.Contains("at most 10 minutes", ex.Message);
        Assert.DoesNotContain(w.Http.Requests, u => u.AbsolutePath.EndsWith(".mp4"));
    }

    [Theory]
    [InlineData("iss-water", true)]
    [InlineData("jsc2021m000010_Space to Ground_360_210305", true)]
    [InlineData("../asset", false)]
    [InlineData("a?b=c", false)]
    [InlineData(" padded", false)]
    public void NASA_ids_are_checked_before_they_go_in_a_URL(string id, bool valid) =>
        Assert.Equal(valid, NasaVideoProvider.IsNasaId(id));

    // ── Wikimedia Commons ───────────────────────────────────────────────────────────────

    private static string CommonsVideo(int pageId, string license) => Fill("""
        {"query":{"pages":[{"pageid":@@0@@,"ns":6,"title":"File:Geyser @@1@@.webm","index":1,
          "videoinfo":[{"url":"https://upload.wikimedia.org/wikipedia/commons/a/ab/Geyser.webm","descriptionurl":"https://commons.wikimedia.org/wiki/File:Geyser.webm",
            "thumburl":"https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Geyser.webm/400px--Geyser.webm.jpg",
            "width":1920,"height":1080,"duration":42.5,"mime":"video/webm",
            "extmetadata":{"LicenseShortName":{"value":"@@2@@"},"LicenseUrl":{"value":"https://creativecommons.org/licenses/by-sa/4.0"},"Artist":{"value":"<a href=\"//commons.wikimedia.org/wiki/User:Jane\">Jane</a>"}},
            "derivatives":[
              {"src":"https://upload.wikimedia.org/wikipedia/commons/a/ab/Geyser.webm","type":"video/webm","width":1920,"height":1080},
              {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Geyser.webm/Geyser.webm.1080p.vp9.webm","type":"video/webm","width":1920,"height":1080},
              {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Geyser.webm/Geyser.webm.720p.vp9.webm","type":"video/webm","width":1280,"height":720},
              {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Geyser.webm/Geyser.webm.360p.vp9.webm","type":"video/webm","width":640,"height":360}]}]}]}}
        """, (object?)(pageId), (object?)(pageId), (object?)(license));

    [Fact]
    public async Task Commons_import_takes_the_720p_transcode_and_credits_author_and_licence()
    {
        var w = new World();
        w.Http.On("https://commons.wikimedia.org/w/api.php", CommonsVideo(77, "CC BY-SA 4.0"));
        w.Serves("https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Geyser.webm/Geyser.webm.720p.vp9.webm");

        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "wikimedia", Id = "77" }));

        Assert.Equal("Jane · CC BY-SA 4.0 · Wikimedia Commons", imported.Credit.Line);
        Assert.EndsWith("Geyser.webm.360p.vp9.webm", imported.PreviewUrl);
    }

    /// <summary>
    /// "60163 Tornado air compressor.ogv" as Commons lists it (2026-12-17): the 360p transcode is
    /// MPEG-4 Part 2 in QuickTime, which browsers can't decode — the editor's preview played its
    /// sound over a black frame. Only WebM and H.264 MP4 versions are taken.
    /// </summary>
    [Fact]
    public async Task Commons_takes_only_versions_a_browser_can_play()
    {
        var w = new World();
        w.Http.On("https://commons.wikimedia.org/w/api.php", Fill("""
            {"query":{"pages":[{"pageid":79,"ns":6,"title":"File:60163 Tornado air compressor.ogv","index":1,
              "videoinfo":[{"url":"https://upload.wikimedia.org/wikipedia/commons/c/cd/T.ogv","descriptionurl":"https://commons.wikimedia.org/wiki/File:T.ogv",
                "width":640,"height":480,"duration":5.6,"mime":"application/ogg",
                "extmetadata":{"LicenseShortName":{"value":"Public domain"},"Artist":{"value":"Ultra7"}},
                "derivatives":[
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/c/cd/T.ogv","type":"video/ogg; codecs=\"theora, vorbis\"","width":640,"height":480},
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.240p.vp9.webm","type":"video/webm; codecs=\"vp9, opus\"","width":320,"height":240},
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.360p.mpeg4.mov","type":"video/quicktime; codecs=\"mp4v\"","width":480,"height":360},
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.360p.ogv","type":"video/ogg; codecs=\"theora, vorbis\"","width":480,"height":360},
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.m3u8","type":"application/vnd.apple.mpegurl","width":640,"height":480},
                  {"src":"https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.480p.vp9.webm","type":"video/webm; codecs=\"vp9, opus\"","width":640,"height":480}]}]}]}}
            """));
        w.Serves("https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cd/T.ogv/T.ogv.480p.vp9.webm");

        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "wikimedia", Id = "79" }));

        Assert.EndsWith("T.ogv.480p.vp9.webm", imported.PreviewUrl);
    }

    [Theory]
    [InlineData("video/webm; codecs=\"vp9, opus\"", true)]
    [InlineData("video/webm; codecs=\"vp8, vorbis\"", true)]
    [InlineData("video/webm", true)]
    [InlineData("video/mp4; codecs=\"avc1.42E01E, mp4a.40.2\"", true)]
    [InlineData("video/mp4", true)]
    [InlineData("video/quicktime; codecs=\"mp4v\"", false)]
    [InlineData("video/mp4; codecs=\"mp4v\"", false)]
    [InlineData("video/ogg; codecs=\"theora, vorbis\"", false)]
    [InlineData("audio/ogg; codecs=\"vorbis\"", false)]
    [InlineData("audio/mpeg", false)]
    [InlineData("application/vnd.apple.mpegurl", false)]
    [InlineData(null, false)]
    public void Commons_playable_types(string? type, bool playable) =>
        Assert.Equal(playable, WikimediaVideoProvider.PlaysInBrowsers(type));

    /// <summary>
    /// Picking a free video imports it, so browsing the libraries fills the waiting list fast.
    /// Uploads keep their limit of 3; imports have their own, larger one, and the one doesn't
    /// use up the other (found 2026-12-17: the fourth pick of the evening was refused all day).
    /// </summary>
    [Fact]
    public async Task Free_video_imports_have_their_own_waiting_limit_apart_from_uploads()
    {
        var w = new World();
        for (var seed = 1; seed <= 3; seed++) await w.Video.UploadSource(VideoWorld.Author, seed: 100 + seed);

        async Task Import(int id)
        {
            w.Http.Clear();
            w.Http.On("https://commons.wikimedia.org/w/api.php", CommonsVideo(id, "CC BY 4.0"));
            w.Serves("https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Geyser.webm/Geyser.webm.720p.vp9.webm", seed: id);
            await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "wikimedia", Id = id.ToString() }));
        }

        // Three uploads waiting don't stop a pick from a library…
        for (var id = 1; id <= 10; id++) await Import(id);

        // …and ten picks waiting stop the eleventh, saying why.
        var full = await Assert.ThrowsAsync<QuotaExceededException>(() => Import(11));
        Assert.Contains("10 free videos", full.Message);
    }

    [Fact]
    public async Task A_busy_commons_is_unavailable_not_an_empty_video_search()
    {
        var w = new World();
        w.Http.On("https://commons.wikimedia.org/w/api.php", """{"error":{"code":"cirrussearch-too-busy-error","info":"busy"}}""");

        await Assert.ThrowsAsync<ServiceUnavailableException>(() => w.With(s => s.SearchAsync("wikimedia", "tornado", 1)));
    }

    [Fact]
    public async Task Commons_videos_under_a_non_commercial_licence_are_neither_offered_nor_imported()
    {
        var w = new World();
        w.Http.On("https://commons.wikimedia.org/w/api.php", CommonsVideo(78, "CC BY-NC 4.0"));

        Assert.Empty((await w.With(s => s.SearchAsync("wikimedia", "geyser", 1))).Items);
        await Assert.ThrowsAsync<NotFoundException>(() =>
            w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "wikimedia", Id = "78" })));
    }

    // ── Through the cut, onto the question ──────────────────────────────────────────────

    [Fact]
    public async Task A_library_clip_needs_no_rights_box_and_its_credit_reaches_the_question()
    {
        var w = new World();
        w.Http.On("https://api.pexels.com/v1/videos/videos/3571264", PexelsVideo);
        w.Serves("https://videos.pexels.com/video-files/3571264/hd720.mp4");
        var imported = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "3571264" }));

        VideoCutDTO cut;
        await using (var ctx = w.Video.Context())
            cut = await w.Video.Videos(ctx).RequestCutAsync(VideoWorld.Author,
                new VideoCutCM { SourceAssetId = imported.Source.AssetId, StartMs = 0, StopMs = 8_000, EndMs = 12_000 });
        await w.Video.Runner().RunAsync(cut.Id);
        var question = await w.Video.Question(await w.Video.SaveQuestion(VideoWorld.Author, cut.Id));

        Assert.Equal("Video: Jane Doe / Pexels", question.MediaCredit);
        Assert.Equal("https://www.pexels.com/video/a-dog-catching-a-frisbee-3571264/", question.MediaCreditUrl);
        var parts = (await w.Video.Assets()).Where(a => a.Id == question.MediaAssetId || a.Url == question.RevealUrl || a.Url == question.StopFrameUrl).ToList();
        Assert.Equal(3, parts.Count);
        Assert.All(parts, p => Assert.Equal(MediaSource.Pexels, p.Source));
    }

    [Fact]
    public async Task A_clip_someone_else_imported_first_can_be_cut_by_the_next_author()
    {
        var w = new World();
        w.Http.On("https://api.pexels.com/v1/videos/videos/3571264", PexelsVideo);
        w.Serves("https://videos.pexels.com/video-files/3571264/hd720.mp4");
        var first = await w.With(s => s.ImportAsync(VideoWorld.Author, new StockVideoImportCM { Provider = "pexels", Id = "3571264" }));
        var second = await w.With(s => s.ImportAsync(VideoWorld.OtherAuthor, new StockVideoImportCM { Provider = "pexels", Id = "3571264" }));

        // Stored once, by hash — and the second author may still cut it.
        Assert.Equal(first.Source.AssetId, second.Source.AssetId);
        await using var ctx = w.Video.Context();
        var cut = await w.Video.Videos(ctx).RequestCutAsync(VideoWorld.OtherAuthor,
            new VideoCutCM { SourceAssetId = second.Source.AssetId, StartMs = 0, StopMs = 8_000, EndMs = 12_000 });
        Assert.Equal("Processing", cut.Status);
    }

    [Fact]
    public async Task Someone_elses_own_upload_still_cant_be_cut()
    {
        var w = new World();
        var theirs = await w.Video.UploadSource(VideoWorld.OtherAuthor);
        await using var ctx = w.Video.Context();
        await Assert.ThrowsAsync<AppValidationException>(() => w.Video.Videos(ctx).RequestCutAsync(VideoWorld.Author,
            new VideoCutCM { RightsConfirmed = true, SourceAssetId = theirs, StartMs = 0, StopMs = 8_000, EndMs = 12_000 }));
    }

    // ── Pieces ──────────────────────────────────────────────────────────────────────────

    [Fact]
    public void The_download_is_the_smallest_rendition_that_reaches_720p_else_the_biggest()
    {
        var all = new[]
        {
            new VideoRendition("4k", 3840, 2160), new VideoRendition("1080", 1920, 1080),
            new VideoRendition("720", 1280, 720), new VideoRendition("360", 640, 360),
        };
        Assert.Equal("720", VideoRendition.Pick(all, 720)!.Url);
        Assert.Equal("360", VideoRendition.PickPreview(all)!.Url);
        Assert.Equal("360", VideoRendition.Pick(new[] { all[3], new VideoRendition("240", 426, 240) }, 720)!.Url);
        // Portrait video: the short edge is the width.
        Assert.Equal("p720", VideoRendition.Pick(new[] { new VideoRendition("p1080", 1080, 1920), new VideoRendition("p720", 720, 1280) }, 720)!.Url);
    }

    [Theory]
    [InlineData(MediaSource.Pexels, MediaKind.Video, "Jane", null, "Video: Jane / Pexels")]
    [InlineData(MediaSource.Pexels, MediaKind.Image, "Jane", null, "Photo: Jane / Pexels")]
    [InlineData(MediaSource.Pixabay, MediaKind.Video, "Coverr", null, "Video: Coverr / Pixabay")]
    [InlineData(MediaSource.Nasa, MediaKind.Video, null, null, "Video: NASA")]
    [InlineData(MediaSource.Nasa, MediaKind.Video, "NASA/Bill Ingalls", null, "Video: NASA/Bill Ingalls")]
    [InlineData(MediaSource.Wikimedia, MediaKind.Video, "Jane", "CC BY 4.0", "Jane · CC BY 4.0 · Wikimedia Commons")]
    public void Every_library_is_credited(MediaSource source, MediaKind kind, string? author, string? license, string expected) =>
        Assert.Equal(expected, MediaCredits.Line(new MediaAsset { Source = source, Kind = kind, CreditAuthor = author, CreditLicense = license }));
}
