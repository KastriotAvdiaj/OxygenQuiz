using System.Text.RegularExpressions;

namespace QuizAPI.Common
{
    /// <summary>
    /// The shape of a category's icon key. Only the shape: the set of icons is drawn by the frontend
    /// (category-icon.ts), which falls back to matching the name for a key it doesn't know, so a new
    /// icon needs no change here.
    /// </summary>
    public static class CategoryIconKey
    {
        public const int MaxLength = 40;
        public const string Pattern = "^[a-z0-9]+(-[a-z0-9]+)*$";

        /// <summary>An imported file's value: the key, or null when it is blank or not one.</summary>
        public static string? OrNull(string? value)
        {
            var key = value?.Trim();
            return !string.IsNullOrEmpty(key) && key.Length <= MaxLength && Regex.IsMatch(key, Pattern)
                ? key
                : null;
        }
    }
}
