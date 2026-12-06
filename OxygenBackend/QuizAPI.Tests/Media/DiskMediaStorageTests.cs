using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using Moq;
using QuizAPI.Services.Media;
using Xunit;

namespace QuizAPI.Tests.Media;

/// <summary>
/// Where a file on disk is served from (<see cref="DiskMediaStorage.UrlFor"/>). The video cut
/// worker stores files outside any request; it once got relative "/uploads/media/…" URLs, which the
/// browser resolved against the SPA's origin — the clip and its stop frame never loaded.
/// </summary>
public class DiskMediaStorageTests
{
    private static DiskMediaStorage Storage(string publicBase, HttpContext? request)
    {
        var options = new MediaOptions();
        options.Disk.PublicBaseUrl = publicBase;
        var env = Mock.Of<IWebHostEnvironment>(e => e.ContentRootPath == Path.GetTempPath());
        var http = Mock.Of<IHttpContextAccessor>(h => h.HttpContext == request);
        return new DiskMediaStorage(Options.Create(options), env, http);
    }

    private static HttpContext Request(string host)
    {
        var context = new DefaultHttpContext();
        context.Request.Scheme = "https";
        context.Request.Host = new HostString(host);
        return context;
    }

    [Fact]
    public void A_configured_base_is_used_inside_a_request_or_out()
    {
        Assert.Equal("https://api.example.com/uploads/media/videos/a.mp4",
            Storage("https://api.example.com/uploads/media/", null).UrlFor("videos/a.mp4"));
        Assert.Equal("https://api.example.com/uploads/media/videos/a.mp4",
            Storage("https://api.example.com/uploads/media", Request("other:1")).UrlFor("videos/a.mp4"));
    }

    [Fact]
    public void Without_one_a_request_gives_this_apis_origin()
    {
        Assert.Equal("https://localhost:7153/uploads/media/images/b.webp",
            Storage("", Request("localhost:7153")).UrlFor("images/b.webp"));
    }

    [Fact]
    public void Without_one_and_outside_a_request_it_refuses_rather_than_give_a_relative_url()
    {
        var ex = Assert.Throws<InvalidOperationException>(() => Storage("", null).UrlFor("videos/a.mp4"));
        Assert.Contains("Media:Disk:PublicBaseUrl", ex.Message);
    }
}
