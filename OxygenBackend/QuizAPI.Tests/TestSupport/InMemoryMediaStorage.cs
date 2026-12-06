using QuizAPI.Services.Media;

namespace QuizAPI.Tests.TestSupport;

/// <summary>An <see cref="IMediaStorage"/> that keeps objects in a dictionary, so tests can see
/// exactly what was written and deleted. <see cref="FailDeletes"/> simulates an unreachable bucket.</summary>
internal sealed class InMemoryMediaStorage : IMediaStorage
{
    public Dictionary<string, (byte[] Bytes, string ContentType)> Objects { get; } = new();
    public bool FailDeletes { get; set; }

    public Task PutAsync(string key, byte[] bytes, string contentType, CancellationToken ct = default)
    {
        Objects[key] = (bytes, contentType);
        return Task.CompletedTask;
    }

    public Task DeleteAsync(string key, CancellationToken ct = default)
    {
        if (FailDeletes) throw new IOException("bucket unreachable");
        Objects.Remove(key);
        return Task.CompletedTask;
    }

    public string UrlFor(string key) => $"https://media.test/{key}";

    /// <summary>Like R2 when true: hands out a signed URL. False is the disk's answer (none).</summary>
    public bool SupportsDirectUpload { get; set; } = true;

    public Task<DirectUpload?> CreateDirectUploadAsync(string key, string contentType, TimeSpan validFor, CancellationToken ct = default) =>
        Task.FromResult(SupportsDirectUpload
            ? new DirectUpload($"https://upload.test/{key}?sig=1", contentType, DateTime.UtcNow.Add(validFor))
            : null);

    public Task<long?> GetSizeAsync(string key, CancellationToken ct = default) =>
        Task.FromResult(Objects.TryGetValue(key, out var o) ? o.Bytes.LongLength : (long?)null);

    public async Task DownloadToFileAsync(string key, string path, CancellationToken ct = default) =>
        await File.WriteAllBytesAsync(path, Objects[key].Bytes, ct);

    public async Task PutStreamAsync(string key, Stream content, string contentType, CancellationToken ct = default)
    {
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        Objects[key] = (buffer.ToArray(), contentType);
    }
}
