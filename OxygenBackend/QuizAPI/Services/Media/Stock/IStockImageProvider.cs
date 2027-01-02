namespace QuizAPI.Services.Media.Stock
{
    /// <summary>One outside image source. Searches and looks images up by id; never downloads — the
    /// service does that, against the host the provider declares.</summary>
    public interface IStockImageProvider
    {
        /// <summary>Lower-case id used on the wire ("wikimedia", "pixabay", "pexels", "nasa").</summary>
        string Id { get; }
        string Name { get; }
        bool Enabled { get; }

        /// <summary>A source whose terms ask for searches to be kept longer than our own setting says so here.</summary>
        int? MinSearchCacheMinutes => null;

        /// <summary>The only hosts an image of this provider is downloaded (and previewed) from. An
        /// image whose URL points anywhere else is refused — the import is never a way to make the
        /// server fetch an arbitrary URL.</summary>
        IReadOnlySet<string> DownloadHosts { get; }

        Task<StockSearchResultDTO> SearchAsync(string query, int page, CancellationToken ct);

        /// <summary>Null when the id doesn't exist, isn't an image, or (Wikimedia) its licence isn't one we accept.</summary>
        Task<StockImageDetail?> GetAsync(string id, CancellationToken ct);
    }
}
