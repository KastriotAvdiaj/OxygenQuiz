namespace QuizAPI.Services.Media
{
    /// <summary>
    /// The <c>Media</c> configuration section. Every value has a default, so a fresh checkout runs
    /// on local disk with no configuration at all. See docs/deployment/configuration.md, "Media".
    /// </summary>
    public sealed class MediaOptions
    {
        public const string Section = "Media";

        /// <summary><c>Disk</c> (default) or <c>R2</c>. Development may use R2 via user-secrets;
        /// the unit tests and the E2E stack always use Disk.</summary>
        public string Storage { get; set; } = "Disk";

        public DiskStorageOptions Disk { get; set; } = new();
        public R2StorageOptions R2 { get; set; } = new();

        // ── What an upload may be ──────────────────────────────────────────────────────────
        /// <summary>Largest image accepted before re-encoding. Phone photos run 3–8 MB; what we
        /// store is a ≤1600px WebP far below this.</summary>
        public long ImageMaxSourceBytes { get; set; } = 10L * 1024 * 1024;

        /// <summary>Largest audio clip accepted, stored as uploaded.</summary>
        public long AudioMaxBytes { get; set; } = 10L * 1024 * 1024;

        /// <summary>The product rule for audio: a clip, not an album.</summary>
        public int AudioMaxSeconds { get; set; } = 60;

        /// <summary>Long edge of the stored image.</summary>
        public int ImageMaxEdge { get; set; } = 1600;

        /// <summary>Long edge of the thumbnail.</summary>
        public int ThumbEdge { get; set; } = 400;

        /// <summary>Refuse to decode an image whose header claims more pixels than this — a
        /// "decompression bomb" is a tiny file that expands to gigabytes in memory.</summary>
        public long MaxSourcePixels { get; set; } = 40_000_000;

        /// <summary>Refuse an image with either side longer than this, whatever its pixel count.</summary>
        public int MaxSourceEdge { get; set; } = 12_000;

        public int WebpQuality { get; set; } = 80;

        /// <summary>Video questions' videos (docs/media/video-cuts.md).</summary>
        public VideoOptions Video { get; set; } = new();

        // ── Lifecycle ──────────────────────────────────────────────────────────────────────
        /// <summary>How long an upload that was never saved anywhere is kept.</summary>
        public int NeverAttachedGraceHours { get; set; } = 24;

        /// <summary>How long a once-saved file nothing points at any more is kept.</summary>
        public int DetachedGraceDays { get; set; } = 7;

        /// <summary>How many uploads one account may have waiting, unsaved, at once.</summary>
        public int MaxUnsavedPerUser { get; set; } = 50;

        /// <summary>How many assets one sweep run deletes at most, so a backlog can't make one run
        /// hold a long transaction.</summary>
        public int SweepBatchSize { get; set; } = 200;

        // ── Quotas by role (docs/media/media-pipeline.md, "Every signed-in user may upload") ──
        public MediaQuota UserQuota { get; set; } = new() { DailyNew = 15, StorageBytes = 100L * 1024 * 1024 };
        public MediaQuota StaffQuota { get; set; } = new() { DailyNew = 200, StorageBytes = 2560L * 1024 * 1024 };
    }

    /// <summary>The <c>Media:Video</c> section. docs/media/video-cuts.md, "Limits".</summary>
    public sealed class VideoOptions
    {
        /// <summary>Largest source video accepted. Phone video is large; what we keep is ≤25 s at
        /// 720p, a few MB.</summary>
        public long MaxSourceBytes { get; set; } = 200L * 1024 * 1024;

        /// <summary>Longest source video accepted.</summary>
        public int MaxSourceSeconds { get; set; } = 180;

        /// <summary>Longest cut: start → reveal end. The product rule — and what storage costs.</summary>
        public int MaxCutMs { get; set; } = 25_000;

        /// <summary>Shortest lead-up and shortest reveal. Less than this isn't a video to watch.</summary>
        public int MinPartMs { get; set; } = 1_000;

        /// <summary>The short side of what we store (720p), never upscaled.</summary>
        public int MaxShortEdge { get; set; } = 720;

        /// <summary>Source videos one account may have waiting at once — uploaded, not yet in a
        /// saved question. On top of <c>MaxUnsavedPerUser</c>, which counts files, not gigabytes:
        /// fifty 200 MB sources would be 10 GB parked by one account.</summary>
        public int MaxWaitingSources { get; set; } = 3;

        /// <summary>Free-library videos one account may have waiting at once, counted apart from
        /// uploads. Picking one imports it, so browsing the libraries fills this fast; each import
        /// is already rate-limited (<c>media-upload</c>) and swept after a day if unused
        /// (docs/media/free-video-sources.md §3).</summary>
        public int MaxWaitingImports { get; set; } = 10;

        /// <summary>How long a signed direct-upload URL stays valid.</summary>
        public int DirectUploadMinutes { get; set; } = 30;

        /// <summary>The binaries. On PATH in the API image (Dockerfile installs ffmpeg).</summary>
        public string FfmpegPath { get; set; } = "ffmpeg";
        public string FfprobePath { get; set; } = "ffprobe";

        /// <summary>A cut that runs longer than this is killed and fails.</summary>
        public int CutTimeoutSeconds { get; set; } = 180;

        /// <summary>How many cuts run at once. ffmpeg uses every core it gets; on the small VPS
        /// one at a time keeps play requests responsive.</summary>
        public int MaxConcurrentCuts { get; set; } = 1;
    }

    public sealed class DiskStorageOptions
    {
        /// <summary>Folder for stored files, relative to the content root. Inside
        /// <c>wwwroot/uploads</c> because that folder is already a writable volume in Docker.</summary>
        public string RootPath { get; set; } = "wwwroot/uploads/media";

        /// <summary>Public base URL of <see cref="RootPath"/>. Empty means "this API's own origin +
        /// /uploads/media", taken from the request.</summary>
        public string PublicBaseUrl { get; set; } = "";
    }

    public sealed class R2StorageOptions
    {
        public string AccountId { get; set; } = "";
        public string AccessKeyId { get; set; } = "";
        public string SecretAccessKey { get; set; } = "";
        public string Bucket { get; set; } = "";

        /// <summary>The bucket's public hostname, e.g. <c>https://media.oxygenquiz.com</c> in
        /// production or the bucket's r2.dev URL in development.</summary>
        public string PublicBaseUrl { get; set; } = "";
    }

    public sealed class MediaQuota
    {
        /// <summary>New media saved per UTC day. Null = unlimited.</summary>
        public int? DailyNew { get; set; }

        /// <summary>Total bytes of distinct media in the account's content. Null = unlimited.</summary>
        public long? StorageBytes { get; set; }
    }
}
