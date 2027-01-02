using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QuizAPI.DTOs.Media;
using QuizAPI.Exceptions;

namespace QuizAPI.Services.Media.Stock
{
    public interface IStockImageService
    {
        /// <summary>Every source that is on, blended into one page.</summary>
        Task<StockSearchResultDTO> SearchAllAsync(string? query, int page, CancellationToken ct = default);
        Task<StockSearchResultDTO> SearchAsync(string provider, string? query, int page, CancellationToken ct = default);
        Task<MediaAssetDTO> ImportAsync(Guid userId, StockImportCM cm, CancellationToken ct = default);

        /// <summary>
        /// The image for an AI-written question's search phrase: the best Commons result, else the
        /// best Pexels or Pixabay one, imported exactly as a pick would be. NotFound when none has a usable one.
        /// </summary>
        Task<MediaAssetDTO> AutoImportAsync(Guid userId, string? query, CancellationToken ct = default);
    }

    /// <summary>
    /// Search Wikimedia Commons, Pixabay, Pexels and NASA from the editor, and import a chosen image into our own
    /// storage (docs/media/media-pipeline.md, "Outside sources").
    ///
    /// <para><b>The import takes a provider and an id — never a URL, never a credit.</b> The server
    /// asks the provider about that id, downloads from the one host the provider declares, and
    /// records the credit the provider gave. A client can't make the server fetch an arbitrary URL
    /// (SSRF), and can't attach a made-up credit or licence to an image. The bytes then go through
    /// <see cref="IMediaService.UploadAsync"/> like any upload: sniffed, re-encoded, deduplicated,
    /// counted towards the unsaved pile, and charged to the quota only when saved.</para>
    /// </summary>
    public sealed class StockImageService(
        IEnumerable<IStockImageProvider> providers,
        IMediaService media,
        IHttpClientFactory httpFactory,
        IMemoryCache cache,
        IOptions<StockImageOptions> options) : IStockImageService
    {
        public const string DownloadClient = "stock-download";
        public const int MaxQueryLength = 100;
        public const int MaxPage = 20;
        public const int MaxIdLength = 200;

        /// <summary>How long a blended search waits for its slowest source before going on without it.</summary>
        internal static readonly TimeSpan BlendPatience = TimeSpan.FromSeconds(6);

        private readonly StockImageOptions _o = options.Value;
        private readonly Dictionary<string, IStockImageProvider> _providers =
            providers.ToDictionary(p => p.Id, StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// All sources at once, taken in turn — one from each, then the next from each — so none buries
        /// the others, and then those whose title names what was searched for first: NASA answers
        /// "coffee" too, and its near misses belong at the end.
        ///
        /// <para>A source that fails is left out and named. If nothing else found anything either, its
        /// failure is the answer: "nothing found" would claim a search that never ran.</para>
        /// </summary>
        public async Task<StockSearchResultDTO> SearchAllAsync(string? query, int page, CancellationToken ct = default)
        {
            var sources = _providers.Values.Where(p => p.Enabled).ToList();
            var answers = await Task.WhenAll(sources.Select(async source =>
            {
                using var patience = CancellationTokenSource.CreateLinkedTokenSource(ct);
                patience.CancelAfter(BlendPatience);
                try { return (source, found: (StockSearchResultDTO?)await SearchAsync(source.Id, query, page, patience.Token), error: (ServiceUnavailableException?)null); }
                catch (ServiceUnavailableException e) { return (source, null, e); }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return (source, null, Unreachable(source)); }
            }));

            var found = answers.Select(a => a.found).OfType<StockSearchResultDTO>().ToList();
            var items = found.SelectMany(f => f.Items.Select((item, rank) => (item, rank)))
                .OrderBy(x => x.rank).Select(x => x.item).ToList(); // stable: ties keep the sources' order
            if (items.Count == 0 && answers.Select(a => a.error).FirstOrDefault(e => e is not null) is { } error) throw error;

            return new StockSearchResultDTO
            {
                Items = RankByTitle(items, query!).ToList(),
                Page = page,
                HasMore = found.Any(f => f.HasMore),
                Unavailable = answers.Where(a => a.error is not null).Select(a => a.source.Name).ToList(),
            };
        }

        public async Task<StockSearchResultDTO> SearchAsync(string provider, string? query, int page, CancellationToken ct = default)
        {
            var source = Resolve(provider);
            var q = (query ?? string.Empty).Trim();
            if (q.Length == 0) throw new AppValidationException("Type something to search for.");
            if (q.Length > MaxQueryLength) throw new AppValidationException($"Keep the search under {MaxQueryLength} characters.");
            if (page < 1 || page > MaxPage) throw new AppValidationException($"Pages run from 1 to {MaxPage}.");

            var key = $"stock:{source.Id}:{q.ToLowerInvariant()}:{page}";
            if (cache.TryGetValue(key, out StockSearchResultDTO? hit) && hit is not null) return hit;

            var result = await Reach(source, () => source.SearchAsync(q, page, ct), ct);
            // The grid loads these in the author's browser: only https previews from the source's
            // own image host, so a strange answer can't turn the picker into a tracker or a
            // mixed-content page.
            result.Items = result.Items.Where(i => IsOnHost(i.ThumbUrl, source.DownloadHosts)).ToList();
            cache.Set(key, result, TimeSpan.FromMinutes(Math.Max(_o.SearchCacheMinutes, source.MinSearchCacheMinutes ?? 0)));
            return result;
        }

        public async Task<MediaAssetDTO> ImportAsync(Guid userId, StockImportCM cm, CancellationToken ct = default)
        {
            var source = Resolve(cm.Provider);
            if (string.IsNullOrWhiteSpace(cm.Id) || cm.Id.Length > MaxIdLength)
                throw new AppValidationException("Choose an image to import.");

            var detail = await Reach(source, () => source.GetAsync(cm.Id.Trim(), ct), ct)
                ?? throw new NotFoundException("That image isn't available any more, or its licence doesn't allow reuse.");

            var url = detail.DownloadUrl;
            if (!IsOnHost(url.AbsoluteUri, source.DownloadHosts))
                throw new AppValidationException("That image can't be imported.");

            var bytes = await Reach(source, () => DownloadAsync(url, ct), ct);
            return await media.UploadAsync(bytes, userId, detail.Credit, ct);
        }

        /// <summary>Commons first: AI images are for factual subjects (flags, landmarks, artworks),
        /// which is what Commons holds; Pexels and Pixabay are the fallback for everyday ones. Not NASA:
        /// nobody looks at the picture here, and it answers everyday words with something from space.</summary>
        public static readonly string[] AutoOrder = { "wikimedia", "pexels", "pixabay" };

        public async Task<MediaAssetDTO> AutoImportAsync(Guid userId, string? query, CancellationToken ct = default)
        {
            ServiceUnavailableException? unavailable = null;
            foreach (var id in AutoOrder)
            {
                if (!_providers.TryGetValue(id, out var source) || !source.Enabled) continue;
                try
                {
                    var page = await SearchAsync(id, query, 1, ct);
                    // A result can still fail at import (its licence changed, its file is too big
                    // or not an image we take): try the next few before giving up on this source.
                    foreach (var candidate in RankByTitle(page.Items, query!).Take(3))
                    {
                        try { return await ImportAsync(userId, new StockImportCM { Provider = id, Id = candidate.Id }, ct); }
                        catch (NotFoundException) { }
                        catch (AppValidationException) when (!ct.IsCancellationRequested) { }
                    }
                }
                catch (ServiceUnavailableException e) { unavailable = e; }
            }
            if (unavailable is not null) throw unavailable;
            throw new NotFoundException("No free image was found for that.");
        }

        private static readonly HashSet<string> StopWords =
            new(StringComparer.Ordinal) { "of", "the", "a", "an", "and", "in", "on", "de", "la", "le" };

        /// <summary>
        /// Nobody looks at the picture on the AI path, so the search's own order decides — and for
        /// "Flag of Kosovo" that can put a map or a protest photo first. Results whose title holds
        /// the whole phrase go first, then those holding every word of it, then the rest; within
        /// each, the source's order. A title that matches nothing still beats no picture at all.
        /// </summary>
        public static IEnumerable<StockImageDTO> RankByTitle(IEnumerable<StockImageDTO> items, string query)
        {
            var phrase = Normalise(query);
            var words = phrase.Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => !StopWords.Contains(w)).ToArray();
            int Score(StockImageDTO i)
            {
                var title = Normalise(i.Title ?? string.Empty);
                if (phrase.Length > 0 && $" {title} ".Contains($" {phrase} ", StringComparison.Ordinal)) return 2;
                var titleWords = title.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.Ordinal);
                return words.Length > 0 && words.All(titleWords.Contains) ? 1 : 0;
            }
            return items.Select((item, rank) => (item, rank, score: Score(item)))
                .OrderByDescending(x => x.score).ThenBy(x => x.rank).Select(x => x.item);
        }

        /// <summary>Lower case, letters and digits only, single spaces: "Flag_of_Kosovo (2008)" →
        /// "flag of kosovo 2008".</summary>
        private static string Normalise(string s)
        {
            var chars = s.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : ' ').ToArray();
            return string.Join(' ', new string(chars).Split(' ', StringSplitOptions.RemoveEmptyEntries));
        }

        /// <summary>
        /// A source that can't be reached at all — DNS, TLS, a dropped connection, its timeout — is
        /// the same "try again later" as one that answers 429, not a 500 with no explanation.
        /// The caller giving up (their own cancellation) is left alone.
        /// </summary>
        private static async Task<T> Reach<T>(IStockImageProvider source, Func<Task<T>> call, CancellationToken ct)
        {
            try { return await call(); }
            catch (HttpRequestException) { throw Unreachable(source); }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw Unreachable(source); }
            catch (System.Text.Json.JsonException) { throw Unreachable(source); }
        }

        private static ServiceUnavailableException Unreachable(IStockImageProvider source) =>
            new($"{source.Name} couldn't be reached. Try again in a moment.");

        private static bool IsOnHost(string? url, IReadOnlySet<string> hosts) =>
            Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps
            && hosts.Contains(uri.Host);

        private IStockImageProvider Resolve(string? provider)
        {
            if (string.IsNullOrWhiteSpace(provider) || !_providers.TryGetValue(provider, out var source))
                throw new AppValidationException("That image source isn't one we search.");
            if (!source.Enabled) throw new ServiceUnavailableException($"{source.Name} isn't set up on this site.");
            return source;
        }

        /// <summary>Reads at most <see cref="StockImageOptions.MaxDownloadBytes"/>; the client follows
        /// no redirects (a redirect could leave the declared host).</summary>
        private async Task<byte[]> DownloadAsync(Uri url, CancellationToken ct)
        {
            var http = httpFactory.CreateClient(DownloadClient);
            using var response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
                throw new ServiceUnavailableException("The image couldn't be downloaded from its source. Try another.");
            if (response.Content.Headers.ContentLength > _o.MaxDownloadBytes)
                throw new AppValidationException("That image is too large to import.");

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var buffer = new MemoryStream();
            var chunk = new byte[81920];
            int read;
            while ((read = await stream.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > _o.MaxDownloadBytes)
                    throw new AppValidationException("That image is too large to import.");
                buffer.Write(chunk, 0, read);
            }
            return buffer.ToArray();
        }
    }
}
