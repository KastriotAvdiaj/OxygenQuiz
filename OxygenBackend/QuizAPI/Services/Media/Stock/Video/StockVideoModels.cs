using QuizAPI.DTOs.Media;

namespace QuizAPI.Services.Media.Stock.Video
{
    /// <summary>
    /// One outside video library a Video question's clip can come from (docs/media/free-video-sources.md).
    /// Searches and looks a video up by id; never downloads — <see cref="StockVideoService"/> does,
    /// against the hosts the provider declares.
    /// </summary>
    public interface IStockVideoProvider
    {
        /// <summary>Lower-case id used on the wire: "pexels", "pixabay", "nasa", "wikimedia".</summary>
        string Id { get; }
        string Name { get; }
        bool Enabled { get; }

        /// <summary>How long a search's answer is reused — at least what the source's API terms ask
        /// (Pixabay: 24 hours), and our own <see cref="StockImageOptions.SearchCacheMinutes"/> otherwise.</summary>
        int SearchCacheMinutes { get; }

        /// <summary>
        /// The only hosts a file of this provider is downloaded from, and the only hosts its
        /// thumbnails and previews may load from in the author's browser. Anything else is refused
        /// — the import is never a way to make the server fetch an arbitrary URL.
        /// </summary>
        IReadOnlySet<string> Hosts { get; }

        Task<StockVideoSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct);

        /// <summary>Null when the id doesn't exist, isn't a video, or its licence or credit isn't one we accept.</summary>
        Task<StockVideoDetail?> GetAsync(string id, CancellationToken ct);
    }

    /// <summary>One result in the "Find a free video" grid. The import names it by provider and id only.</summary>
    public sealed class StockVideoDTO
    {
        public string Provider { get; set; } = string.Empty;
        public string Id { get; set; } = string.Empty;
        /// <summary>A still served by the source itself; nothing stores it.</summary>
        public string ThumbUrl { get; set; } = string.Empty;
        /// <summary>Null when the source doesn't say in its search results (NASA).</summary>
        public int? DurationMs { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public string? Title { get; set; }
        public string? Author { get; set; }
        public string? License { get; set; }
    }

    public sealed class StockVideoSearchResultDTO
    {
        public List<StockVideoDTO> Items { get; set; } = new();
        public int Page { get; set; }
        public bool HasMore { get; set; }
    }

    public sealed class StockVideoImportCM
    {
        public string Provider { get; set; } = string.Empty;
        public string Id { get; set; } = string.Empty;
    }

    /// <summary>
    /// An imported video, ready to cut: the source (as an upload's would be) and where the editor
    /// plays it while the author sets the stop point — a rendition on the provider's own host, the
    /// same file family the server downloaded, so the times line up.
    /// </summary>
    public sealed class StockVideoImportDTO
    {
        public VideoSourceDTO Source { get; set; } = new();
        public string PreviewUrl { get; set; } = string.Empty;
        public string? Title { get; set; }
        public MediaCreditDTO Credit { get; set; } = new();
    }

    /// <summary>
    /// What a provider says about one video when asked by id: the file to download (the smallest
    /// rendition that is still at least <see cref="StockVideoService.TargetShortEdge"/> on its
    /// short side, or the largest below it), the one the editor previews, and the credit — all
    /// from the source, never from the client.
    /// </summary>
    public sealed record StockVideoDetail(Uri DownloadUrl, Uri PreviewUrl, string? Title, MediaImportCredit Credit);

    /// <summary>A file a source offers in several sizes; the provider picks one with <see cref="Pick"/>.</summary>
    public sealed record VideoRendition(string Url, int Width, int Height)
    {
        public int ShortEdge => Math.Min(Width, Height);

        /// <summary>
        /// The download: the smallest rendition whose short edge reaches <paramref name="target"/>
        /// (we store 720p — anything bigger is bytes we'd download only to throw away), else the
        /// biggest there is. Unknown sizes (0) sort last.
        /// </summary>
        public static VideoRendition? Pick(IEnumerable<VideoRendition> renditions, int target)
        {
            var known = renditions.Where(r => !string.IsNullOrWhiteSpace(r.Url)).ToList();
            return known.Where(r => r.ShortEdge >= target).OrderBy(r => r.ShortEdge).FirstOrDefault()
                ?? known.Where(r => r.ShortEdge > 0).OrderByDescending(r => r.ShortEdge).FirstOrDefault()
                ?? known.FirstOrDefault();
        }

        /// <summary>The editor's preview: the smallest rendition at least 360p tall, so scrubbing is quick.</summary>
        public static VideoRendition? PickPreview(IEnumerable<VideoRendition> renditions) =>
            Pick(renditions, 360);
    }
}
