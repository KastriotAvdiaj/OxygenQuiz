using System.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using QuizAPI.Services.Media;
using SixLabors.ImageSharp;
using Xunit;

namespace QuizAPI.Tests.Media;

/// <summary>A fact that needs ffmpeg and ffprobe on PATH — the API image has them
/// (docs/media/video-cuts.md); a developer machine may not, and then these are skipped, not failed.</summary>
public sealed class FfmpegFactAttribute : FactAttribute
{
    public FfmpegFactAttribute()
    {
        if (!FfmpegVideoToolsTests.FfmpegAvailable)
            Skip = "ffmpeg and ffprobe aren't on PATH.";
    }
}

/// <summary>
/// The real ffmpeg behind <see cref="IVideoTools"/>: what a probe sees, and that a cut is
/// frame-accurate, scaled, and freezes on the lead-up's own last frame. The source is generated
/// here with ffmpeg's test pattern, so no video fixture is committed.
/// </summary>
public class FfmpegVideoToolsTests : IDisposable
{
    internal static readonly bool FfmpegAvailable = Runs("ffmpeg") && Runs("ffprobe");

    private readonly string _dir = Directory.CreateTempSubdirectory("oq-ffmpeg-test-").FullName;
    private readonly FfmpegVideoTools _tools = new(Options.Create(new MediaOptions()), NullLogger<FfmpegVideoTools>.Instance);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    /// <summary>A 1920×1080, 6-second test pattern with a tone — larger than we keep, on purpose.</summary>
    private string Source(string args = "testsrc2=size=1920x1080:rate=25:duration=6")
    {
        var path = Path.Combine(_dir, "source.mp4");
        Run("ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "lavfi", "-i", args,
            "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-shortest",
            "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac",
            "-metadata", "title=Secret Title", path);
        return path;
    }

    [FfmpegFact]
    public async Task A_probe_reads_length_size_and_sound()
    {
        var probe = await _tools.ProbeAsync(Source());

        Assert.NotNull(probe);
        Assert.InRange(probe!.DurationMs, 5_900, 6_100);
        Assert.Equal((1920, 1080), (probe.Width, probe.Height));
        Assert.True(probe.HasAudio);
    }

    [FfmpegFact]
    public async Task A_file_that_isnt_a_video_probes_as_nothing()
    {
        var path = Path.Combine(_dir, "page.mp4");
        await File.WriteAllTextAsync(path, "<html><script>alert(1)</script></html>");

        Assert.Null(await _tools.ProbeAsync(path));
    }

    [FfmpegFact]
    public async Task Audio_alone_is_not_a_video()
    {
        var path = Path.Combine(_dir, "tone.m4a");
        Run("ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=duration=2", "-c:a", "aac", path);

        Assert.Null(await _tools.ProbeAsync(path));
    }

    [FfmpegFact]
    public async Task A_cut_is_frame_accurate_scaled_to_720p_and_stripped()
    {
        var files = await _tools.CutAsync(Source(), startMs: 1_000, stopMs: 3_500, endMs: 5_000, _dir);

        // Re-encoded, so the lead-up ends at the stop point — not at the next keyframe, which
        // could be past it and show the answer.
        Assert.InRange(files.LeadUpDurationMs, 2_400, 2_600);
        var leadUp = await _tools.ProbeAsync(files.LeadUpPath);
        var reveal = await _tools.ProbeAsync(files.RevealPath);
        Assert.Equal((1280, 720), (leadUp!.Width, leadUp.Height));
        Assert.InRange(reveal!.DurationMs, 1_400, 1_600);
        Assert.True(leadUp.HasAudio);

        // -map_metadata -1: nothing of the source's container travels with the parts.
        var tags = Output("ffprobe", "-v", "error", "-show_entries", "format_tags", "-of", "default=nw=1", files.LeadUpPath);
        Assert.DoesNotContain("Secret Title", tags);
    }

    [FfmpegFact]
    public async Task The_stop_frame_is_a_still_the_size_of_the_lead_up()
    {
        var files = await _tools.CutAsync(Source(), 0, 2_000, 4_000, _dir);

        using var image = Image.Load(files.StopFramePath);
        Assert.Equal((1280, 720), (image.Width, image.Height));
    }

    [FfmpegFact]
    public async Task A_portrait_video_keeps_its_short_side_at_720()
    {
        var files = await _tools.CutAsync(Source("testsrc2=size=1080x1920:rate=25:duration=6"), 0, 2_000, 4_000, _dir);

        var leadUp = await _tools.ProbeAsync(files.LeadUpPath);
        Assert.Equal((720, 1280), (leadUp!.Width, leadUp.Height));
    }

    [FfmpegFact]
    public async Task A_small_video_is_not_upscaled()
    {
        var files = await _tools.CutAsync(Source("testsrc2=size=640x360:rate=25:duration=6"), 0, 2_000, 4_000, _dir);

        var leadUp = await _tools.ProbeAsync(files.LeadUpPath);
        Assert.Equal((640, 360), (leadUp!.Width, leadUp.Height));
    }

    private static void Run(string exe, params string[] args)
    {
        var (code, error) = Exec(exe, args);
        if (code != 0) throw new InvalidOperationException($"{exe} failed: {error}");
    }

    private static string Output(string exe, params string[] args)
    {
        var info = new ProcessStartInfo(exe) { RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var a in args) info.ArgumentList.Add(a);
        using var p = Process.Start(info)!;
        var stdout = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        return stdout;
    }

    private static (int Code, string Error) Exec(string exe, string[] args)
    {
        var info = new ProcessStartInfo(exe) { RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var a in args) info.ArgumentList.Add(a);
        using var p = Process.Start(info)!;
        var error = p.StandardError.ReadToEnd();
        p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        return (p.ExitCode, error);
    }

    private static bool Runs(string exe)
    {
        try { return Exec(exe, ["-version"]).Code == 0; }
        catch { return false; }
    }
}
