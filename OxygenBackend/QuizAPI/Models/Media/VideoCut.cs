using System.ComponentModel.DataAnnotations;

namespace QuizAPI.Models.Media
{
    public enum VideoCutStatus
    {
        /// <summary>Waiting for, or being cut by, the video worker.</summary>
        Processing = 0,

        /// <summary>The three parts are stored and can be attached.</summary>
        Ready = 1,

        /// <summary>It couldn't be cut; <see cref="VideoCut.Error"/> says why. Upload again.</summary>
        Failed = 2,
    }

    /// <summary>
    /// One request to cut a source video into the three parts a what-happens-next question plays:
    /// the <b>lead-up</b> (start → stop point), the <b>reveal</b> (stop point → reveal end) and the
    /// <b>stop frame</b> (a still at the stop point). docs/media/video-cuts.md.
    ///
    /// <para><b>Why a row and not just three assets.</b> Cutting runs in the background and a
    /// question may be saved before it has finished (it waits, unready, and is attached when the
    /// cut is done), so something has to hold "this question is waiting for that work". It also
    /// keeps the times the author chose, so the editor can show them again.</para>
    ///
    /// <para><b>Never edited once Ready.</b> A new stop point is a new cut. The parts are ordinary
    /// <see cref="MediaAsset"/>s — content-addressed, swept when nothing points at them. The FKs
    /// to them null out rather than restrict: the sweep deletes the parts of a cut nobody saved,
    /// and the abandoned cut row with them.</para>
    /// </summary>
    public class VideoCut
    {
        [Key]
        public Guid Id { get; set; }

        /// <summary>Who asked for it. Only they may attach it to a new question.</summary>
        public Guid RequestedById { get; set; }

        /// <summary>The source video. Null once the sweep has removed it (after 24 hours) — a Ready
        /// cut doesn't need it any more.</summary>
        public Guid? SourceAssetId { get; set; }
        public MediaAsset? SourceAsset { get; set; }

        public int StartMs { get; set; }
        public int StopMs { get; set; }
        public int EndMs { get; set; }

        public VideoCutStatus Status { get; set; }

        /// <summary>Failed only: what to tell the author.</summary>
        [MaxLength(300)]
        public string? Error { get; set; }

        public Guid? LeadUpAssetId { get; set; }
        public MediaAsset? LeadUpAsset { get; set; }

        public Guid? RevealAssetId { get; set; }
        public MediaAsset? RevealAsset { get; set; }

        public Guid? StopFrameAssetId { get; set; }
        public MediaAsset? StopFrameAsset { get; set; }

        /// <summary>The lead-up's measured length once cut — what the question's clock waits for.</summary>
        public int? LeadUpDurationMs { get; set; }

        /// <summary>
        /// When the author confirmed they filmed the video or have the right to use it — required
        /// for an uploaded source (ADR 0052). Kept on the cut, not the source, because the source
        /// is swept after 24 hours and the cut lives as long as a question uses it.
        /// <see cref="RequestedById"/> is who confirmed.
        /// </summary>
        public DateTime? RightsConfirmedAt { get; set; }

        /// <summary>
        /// The source video's SHA-256. If the cut is taken down, a tombstone with this hash stops the
        /// same file being uploaded again — the source row itself is long gone by then.
        /// </summary>
        [MaxLength(64)]
        public string? SourceContentHash { get; set; }

        public DateTime CreatedAt { get; set; }
        public DateTime? CompletedAt { get; set; }
    }
}
