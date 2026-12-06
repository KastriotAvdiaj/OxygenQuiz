using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace QuizAPI.Services.Media
{
    /// <summary>What ffprobe says a file is. Null from <see cref="IVideoTools.ProbeAsync"/> means it
    /// isn't a video at all.</summary>
    public sealed record VideoProbe(int DurationMs, int Width, int Height, bool HasAudio);

    /// <summary>The three parts of a cut, as local files the caller stores and then deletes.</summary>
    public sealed record VideoCutFiles(string LeadUpPath, string RevealPath, string StopFramePath, int LeadUpDurationMs);

    /// <summary>
    /// The ffmpeg work behind a what-happens-next question, behind an interface so the services
    /// above it are tested without a binary (docs/media/video-cuts.md, "How a cut is made").
    /// </summary>
    public interface IVideoTools
    {
        Task<VideoProbe?> ProbeAsync(string path, CancellationToken ct = default);

        /// <summary>Cuts <paramref name="sourcePath"/> into a lead-up, a reveal and a stop frame
        /// inside <paramref name="workDir"/>. Throws <see cref="VideoToolException"/> when ffmpeg fails.</summary>
        Task<VideoCutFiles> CutAsync(string sourcePath, int startMs, int stopMs, int endMs, string workDir, CancellationToken ct = default);
    }

    public sealed class VideoToolException(string message) : Exception(message);

    /// <summary>
    /// ffprobe and ffmpeg as child processes.
    ///
    /// <list type="bullet">
    /// <item><b>Every part is re-encoded</b> (H.264 + AAC in MP4, faststart), never stream-copied.
    /// Copying can only cut on a keyframe, which can be seconds away: the lead-up would run past
    /// the stop point and show the answer. Re-encoding is frame-accurate, and like an image's
    /// re-encode it drops whatever else the container carried — metadata, a phone's GPS, extra
    /// streams.</item>
    /// <item><b>The short side is scaled to at most 720 px</b>, never up.</item>
    /// <item><b>The stop frame is the lead-up's last frame</b>, read from the lead-up itself rather
    /// than seeked in the source, so it is exactly the picture the player's video froze on.</item>
    /// <item><b>Arguments are passed as a list, never a command line</b> — no shell, no quoting.</item>
    /// </list>
    /// </summary>
    public sealed class FfmpegVideoTools(IOptions<MediaOptions> options, ILogger<FfmpegVideoTools> logger) : IVideoTools
    {
        private readonly VideoOptions _o = options.Value.Video;

        public async Task<VideoProbe?> ProbeAsync(string path, CancellationToken ct = default)
        {
            var (code, stdout, _) = await RunAsync(_o.FfprobePath,
                ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], ct);
            if (code != 0) return null;

            using var doc = JsonDocument.Parse(stdout);
            var root = doc.RootElement;
            if (!root.TryGetProperty("streams", out var streams)) return null;

            JsonElement? video = null;
            var hasAudio = false;
            foreach (var s in streams.EnumerateArray())
            {
                var type = s.TryGetProperty("codec_type", out var t) ? t.GetString() : null;
                // An attached cover picture in an audio file is a "video" stream too; it isn't one.
                var isPicture = s.TryGetProperty("disposition", out var d)
                    && d.TryGetProperty("attached_pic", out var pic) && pic.GetInt32() == 1;
                if (type == "video" && !isPicture) video ??= s;
                if (type == "audio") hasAudio = true;
            }
            if (video is null) return null;

            var seconds = ReadDouble(root, "format", "duration");
            if (seconds is null or <= 0) return null;

            var v = video.Value;
            var width = v.TryGetProperty("width", out var w) ? w.GetInt32() : 0;
            var height = v.TryGetProperty("height", out var h) ? h.GetInt32() : 0;
            if (width <= 0 || height <= 0) return null;

            return new VideoProbe((int)Math.Round(seconds.Value * 1000), width, height, hasAudio);
        }

        public async Task<VideoCutFiles> CutAsync(string sourcePath, int startMs, int stopMs, int endMs, string workDir, CancellationToken ct = default)
        {
            var leadUp = Path.Combine(workDir, "lead-up.mp4");
            var reveal = Path.Combine(workDir, "reveal.mp4");
            var frame = Path.Combine(workDir, "stop-frame.png");

            await EncodeAsync(sourcePath, startMs, stopMs, leadUp, ct);
            await EncodeAsync(sourcePath, stopMs, endMs, reveal, ct);

            // -sseof seeks from the end; -update 1 keeps overwriting the one output, so the last
            // decoded frame is what remains.
            await RunCheckedAsync(_o.FfmpegPath,
                ["-nostdin", "-y", "-v", "error", "-sseof", "-0.5", "-i", leadUp, "-update", "1", "-frames:v", "100", frame],
                "read the stop frame", ct);
            if (!File.Exists(frame)) throw new VideoToolException("ffmpeg wrote no stop frame.");

            var probe = await ProbeAsync(leadUp, ct)
                ?? throw new VideoToolException("The lead-up ffmpeg wrote isn't a readable video.");
            return new VideoCutFiles(leadUp, reveal, frame, probe.DurationMs);
        }

        private Task EncodeAsync(string source, int fromMs, int toMs, string output, CancellationToken ct) =>
            RunCheckedAsync(_o.FfmpegPath,
            [
                "-nostdin", "-y", "-v", "error",
                "-ss", Seconds(fromMs), "-i", source, "-t", Seconds(toMs - fromMs),
                "-map", "0:v:0", "-map", "0:a:0?",
                // Short side ≤ MaxShortEdge, never upscaled; -2 keeps the other side even, as H.264 needs.
                "-vf", $"scale='if(gt(iw,ih),-2,min({_o.MaxShortEdge},iw))':'if(gt(iw,ih),min({_o.MaxShortEdge},ih),-2)'",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ac", "2",
                "-map_metadata", "-1", "-movflags", "+faststart",
                output,
            ], $"cut {Path.GetFileNameWithoutExtension(output)}", ct);

        private async Task RunCheckedAsync(string exe, IReadOnlyList<string> args, string what, CancellationToken ct)
        {
            var (code, _, stderr) = await RunAsync(exe, args, ct);
            if (code != 0)
            {
                logger.LogWarning("ffmpeg could not {What}: {Error}", what, stderr);
                throw new VideoToolException($"ffmpeg could not {what}.");
            }
        }

        private async Task<(int Code, string Stdout, string Stderr)> RunAsync(string exe, IReadOnlyList<string> args, CancellationToken ct)
        {
            var info = new ProcessStartInfo(exe)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            foreach (var a in args) info.ArgumentList.Add(a);

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Max(10, _o.CutTimeoutSeconds)));

            using var process = new Process { StartInfo = info };
            try
            {
                process.Start();
            }
            catch (System.ComponentModel.Win32Exception ex)
            {
                throw new VideoToolException($"{Path.GetFileName(exe)} isn't installed ({ex.Message}).");
            }

            var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch { /* already gone */ }
                if (ct.IsCancellationRequested) throw;
                throw new VideoToolException($"{Path.GetFileName(exe)} took longer than {_o.CutTimeoutSeconds} s.");
            }
            return (process.ExitCode, await stdout, Trim(await stderr));
        }

        private static string Seconds(int ms) => (ms / 1000.0).ToString("0.000", CultureInfo.InvariantCulture);

        private static double? ReadDouble(JsonElement root, string obj, string prop) =>
            root.TryGetProperty(obj, out var o) && o.TryGetProperty(prop, out var p)
            && double.TryParse(p.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d)
                ? d : null;

        private static string Trim(string s) => s.Length <= 2000 ? s : s[..2000];
    }
}
