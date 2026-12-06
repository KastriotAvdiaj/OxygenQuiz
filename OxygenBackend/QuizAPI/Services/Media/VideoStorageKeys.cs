namespace QuizAPI.Services.Media
{
    /// <summary>
    /// Where a what-happens-next video's files live in storage (docs/media/video-cuts.md).
    ///
    /// <para><b>A source video sits under <c>incoming/</c></b>, at a key with the uploader's id and
    /// an unguessable upload id in it. It is never served: the editor plays the author's own file
    /// from their disk. The bucket is public, so the key's secrecy is what keeps it unread for its
    /// 24 hours; it holds the answer. A production R2 lifecycle rule on <c>incoming/</c> deletes
    /// uploads that were started and never completed (they have no row for the sweep to find).</para>
    ///
    /// <para><b>The parts sit with every other asset</b> — <c>videos/{sha256}.mp4</c> and
    /// <c>images/{sha256}.webp</c> — content-addressed and immutable.</para>
    /// </summary>
    public static class VideoStorageKeys
    {
        public const string SourcePrefix = "incoming/";

        /// <summary>The key a source upload is written to. Built from the caller's own id, so a
        /// completing request can't name someone else's upload.</summary>
        public static string Source(Guid uploaderId, Guid uploadId) => $"{SourcePrefix}{uploaderId:N}/{uploadId:N}";
    }
}
