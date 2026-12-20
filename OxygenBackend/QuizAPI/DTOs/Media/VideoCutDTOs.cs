namespace QuizAPI.DTOs.Media
{
    /// <summary>Asking to upload a source video. Only its size is taken on trust — and checked again
    /// once the file has arrived.</summary>
    public sealed class VideoSourceUploadCM
    {
        public long ByteSize { get; set; }

        /// <summary>The browser's claim (<c>File.type</c>). Only decides the header the upload is
        /// signed with; what the file really is, ffprobe decides on completion.</summary>
        public string? ContentType { get; set; }

        /// <summary>The author confirms they filmed the video or have the right to use it. Required:
        /// nothing reaches storage without it (ADR 0053).</summary>
        public bool RightsConfirmed { get; set; }
    }

    /// <summary>Where to PUT the source video, and with which <c>Content-Type</c>.</summary>
    public sealed class VideoSourceUploadDTO
    {
        public Guid UploadId { get; set; }
        public string UploadUrl { get; set; } = string.Empty;
        public string ContentType { get; set; } = string.Empty;

        /// <summary>True when the URL is this API (disk storage) — then it is relative to the API's
        /// base URL and the PUT carries the caller's credentials. False for a signed storage URL,
        /// which is absolute and must be sent without them.</summary>
        public bool ThroughApi { get; set; }

        public DateTime ExpiresAt { get; set; }
    }

    /// <summary>A completed source upload. Never carries a URL: the editor plays the author's own
    /// file, and the source holds the answer.</summary>
    public sealed class VideoSourceDTO
    {
        public Guid AssetId { get; set; }
        public int DurationMs { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
    }

    public sealed class VideoCutCM
    {
        public Guid SourceAssetId { get; set; }
        public int StartMs { get; set; }
        public int StopMs { get; set; }
        public int EndMs { get; set; }

        /// <summary>The same confirmation, recorded on the cut — the record that outlives the source.</summary>
        public bool RightsConfirmed { get; set; }
    }

    /// <summary>A cut as its author sees it — the reveal included, since they made it.</summary>
    public sealed class VideoCutDTO
    {
        public Guid Id { get; set; }

        /// <summary><c>Processing</c>, <c>Ready</c> or <c>Failed</c>.</summary>
        public string Status { get; set; } = string.Empty;
        public string? Error { get; set; }

        public int StartMs { get; set; }
        public int StopMs { get; set; }
        public int EndMs { get; set; }

        public string? LeadUpUrl { get; set; }
        public string? RevealUrl { get; set; }
        public string? StopFrameUrl { get; set; }
        public int? LeadUpDurationMs { get; set; }
    }
}
