using System.Globalization;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Dom;
using AngleSharp.Html.Parser;

namespace QuizAPI.Services.Ai.Sources
{
    /// <summary>One data table of a Wikipedia page, as rows of column → text.</summary>
    /// <param name="Label">What the table is about, for the heading the model reads: its caption, else the section it sits in.</param>
    /// <param name="Columns">Column names, after merging a multi-row header. Columns that hold no facts (references, images, notes) are gone.</param>
    /// <param name="Rows">Each row's cells, aligned with <paramref name="Columns"/>; an empty cell is "".</param>
    public sealed record WikiTable(string? Label, IReadOnlyList<string> Columns, IReadOnlyList<IReadOnlyList<string>> Rows);

    /// <summary>
    /// The data tables (<c>table.wikitable</c>) of a Wikipedia page's HTML, as plain rows
    /// (docs/quiz/table-facts.md). Pure: HTML in, tables out — the network is elsewhere.
    ///
    /// <para><b>What real list pages do, and what this undoes</b> (five pages measured 2026-12-10):</para>
    /// <list type="bullet">
    ///   <item><b>rowspan and colspan</b> — a reign spanning two rows, a dynasty heading spanning
    ///   the table. Cells are laid on a grid, so a spanned value is repeated in every row it
    ///   covers and the columns stay aligned.</item>
    ///   <item><b>Multi-row headers</b> — "Score" over "Home | Away". The leading all-<c>th</c> rows
    ///   are merged per column ("Score Home").</item>
    ///   <item><b>A row that spans the whole table</b> — "Nerva–Antonine dynasty (96–192)". It is a
    ///   group, not a fact: carried as a <c>Group</c> column on the rows under it.</item>
    ///   <item><b>Noise in cells</b> — footnote markers <c>[3]</c>, sort keys hidden in spans,
    ///   edit links, images, inline styles, nested tables. Removed before the text is read;
    ///   line breaks become " / ".</item>
    ///   <item><b>Columns with no facts</b> — "Ref.", "Notes", "Image", "#", "No.". Dropped, as is
    ///   any column empty in every row.</item>
    ///   <item><b>Repeated header rows</b> in the middle of long tables. Dropped.</item>
    ///   <item><b>Legend marks</b> — "2–1†", "0–0*" point at a key the model never sees. Removed;
    ///   the row's other cells (who won) still say what happened.</item>
    ///   <item><b>Tables of prose</b> ("Subject | Description") — a third or more of the cells cut
    ///   short. Not a list of facts; dropped.</item>
    /// </list>
    /// </summary>
    public static class WikiTables
    {
        private static readonly Regex Space = new(@"\s+", RegexOptions.Compiled);
        private static readonly Regex Daggers = new(@"[†‡§¶]+|(?<=\d)\*+", RegexOptions.Compiled);

        /// <summary>A sum of money written to the unit, a million or more: "$1,028,570,889".</summary>
        private static readonly Regex ExactMoney = new(
            @"(?<cur>US\$|\$|€|£|¥)\s?(?<num>\d{1,3}(?:,\d{3}){2,})(?:\.\d+)?(?!\d)", RegexOptions.Compiled);
        private static readonly Regex Bracketed = new(@"\[(?:\d+|[a-z]|note \d+|nb \d+|citation needed|[A-Z])\]", RegexOptions.Compiled);
        private static readonly Regex NoFacts = new(
            @"^(refs?\.?|references?|sources?|notes?|image|images|photo|picture|portrait|map|#|no\.?|nr\.?|ref\.|cite|citation|referenca|burimi|shënime|foto)$",
            RegexOptions.Compiled | RegexOptions.IgnoreCase);

        public static IReadOnlyList<WikiTable> Parse(string html, int maxCellChars = 100)
        {
            var document = new HtmlParser().ParseDocument(html);

            // Noise first, once for the whole page: footnotes, hidden sort keys, edit links,
            // styles and images never carry a fact a question could ask about.
            foreach (var node in document.QuerySelectorAll(
                         "sup.reference, sup.noprint, .mw-ref, .reference, .sortkey, .mw-editsection, style, script, link, img, " +
                         "[style*='display:none'], [style*='display: none'], .noprint.Inline-Template")
                         .ToList())
                node.Remove();
            foreach (var br in document.QuerySelectorAll("br").ToList())
                br.Replace(document.CreateTextNode(" / "));
            // Block elements inside a cell ("(aged 75)" then a paragraph of notes) would run together.
            foreach (var block in document.QuerySelectorAll("td p, td div, td li, td small, th p, th div, th li").ToList())
            {
                block.Before(document.CreateTextNode(" "));
                block.After(document.CreateTextNode(" "));
            }

            var tables = new List<WikiTable>();
            // A table inside another table's cell is part of that cell, not a list of its own —
            // decided before any is parsed, since parsing removes the nested ones.
            var topLevel = document.QuerySelectorAll("table.wikitable").OfType<IHtmlTableElement>()
                .Where(t => t.ParentElement?.Closest("table") is null)
                .ToList();
            foreach (var table in topLevel)
            {
                var parsed = ParseTable(table, maxCellChars);
                if (parsed is not null) tables.Add(parsed);
            }
            return tables;
        }

        /// <summary>
        /// Tables with the same columns, as one: <i>List of Roman emperors</i> keeps one small table
        /// per dynasty (26 of 3–7 rows), which alone would each be too small to use. Their rows are
        /// joined in page order, each carrying its table's label as <c>Group</c>; a table whose
        /// columns no other shares is kept as it is.
        /// </summary>
        public static IReadOnlyList<WikiTable> MergeAlike(IReadOnlyList<WikiTable> tables)
        {
            var merged = new List<WikiTable>();
            foreach (var group in tables.GroupBy(t => string.Join("\u0001", t.Columns), StringComparer.OrdinalIgnoreCase))
            {
                var list = group.ToList();
                if (list.Count == 1 || list[0].Columns.Contains("Group", StringComparer.OrdinalIgnoreCase))
                {
                    merged.AddRange(list);
                    continue;
                }
                var columns = list[0].Columns.Append("Group").ToList();
                var rows = list
                    .SelectMany(t => t.Rows.Select(r => (IReadOnlyList<string>)r.Append(t.Label ?? "").ToList()))
                    .ToList();
                merged.Add(new WikiTable(null, columns, rows));
            }
            return merged;
        }

        private sealed record Cell(string Text, bool IsHeader);

        private static WikiTable? ParseTable(IHtmlTableElement table, int maxCellChars)
        {
            // Nested tables inside cells: their text would be noise in one cell.
            foreach (var nested in table.QuerySelectorAll("table").ToList()) nested.Remove();

            var grid = Grid(table, maxCellChars);
            if (grid.Count < 2) return null;
            var width = grid.Max(r => r.Count);
            if (width < 2) return null;

            // The header: the leading rows made only of th — but not a th spanning the whole table
            // ("Republic of Kosova" right under the header on *President of Kosovo*): that is a
            // group, and merged into the header it would be glued onto every column's name.
            var headerRows = grid
                .TakeWhile(r => r.Count > 0 && r.All(c => c is null || c.IsHeader) && !(width > 2 && SpansAll(r)))
                .ToList();
            if (headerRows.Count == 0) return null;
            var columns = Enumerable.Range(0, width).Select(c =>
            {
                var parts = headerRows
                    .Select(r => c < r.Count ? r[c]?.Text ?? "" : "")
                    .Where(t => t.Length > 0)
                    .Distinct(StringComparer.OrdinalIgnoreCase);
                return string.Join(" ", parts);
            }).ToList();

            var rows = new List<string[]>();
            string? group = null;
            foreach (var row in grid.Skip(headerRows.Count))
            {
                var texts = Enumerable.Range(0, width).Select(c => c < row.Count ? row[c]?.Text ?? "" : "").ToArray();
                var distinct = texts.Where(t => t.Length > 0).Distinct(StringComparer.Ordinal).ToList();
                if (distinct.Count == 0) continue;

                // One value across the whole row: a group heading for the rows that follow.
                if (distinct.Count == 1 && texts.All(t => t == distinct[0]) && width > 2)
                {
                    group = distinct[0];
                    continue;
                }
                // A header row repeated in the middle of a long table.
                if (row.All(c => c is null || c.IsHeader) && texts.SequenceEqual(columns, StringComparer.OrdinalIgnoreCase)) continue;

                rows.Add(group is null ? texts : texts.Append(group).ToArray());
            }

            var hasGroup = rows.Any(r => r.Length > width);
            if (hasGroup)
            {
                columns.Add("Group");
                for (var i = 0; i < rows.Count; i++)
                    if (rows[i].Length == width) rows[i] = rows[i].Append("").ToArray();
            }

            // Columns that hold no facts: by name, or empty everywhere.
            var keep = Enumerable.Range(0, columns.Count)
                .Where(c => !NoFacts.IsMatch(columns[c].Trim()) && rows.Any(r => r[c].Length > 0))
                .ToList();
            if (keep.Count < 2 || rows.Count == 0) return null;

            // A column whose header is empty gets a name the model can use.
            var named = keep.Select((c, i) => columns[c].Length > 0 ? columns[c] : $"Column {i + 1}").ToList();
            var kept = rows
                .Select(r => (IReadOnlyList<string>)keep.Select(c => r[c]).ToList())
                .Where(r => r.Count(v => v.Length > 0) >= 2)
                .ToList();

            // A table of prose (a "see also" box: Subject | Description) is not a list of facts:
            // most of its cells are paragraphs cut short.
            var cells = kept.SelectMany(r => r).Where(v => v.Length > 0).ToList();
            if (cells.Count == 0 || cells.Count(v => v.EndsWith('…')) * 3 > cells.Count) return null;

            return new WikiTable(Label(table), named, kept);
        }

        private static bool SpansAll(List<Cell?> row) =>
            row.Where(c => c is not null).Select(c => c!.Text).Where(t => t.Length > 0).Distinct(StringComparer.Ordinal).Count() == 1
            && row.All(c => c is not null);

        /// <summary>The table laid on a grid, rowspan and colspan expanded.</summary>
        private static List<List<Cell?>> Grid(IHtmlTableElement table, int maxCellChars)
        {
            var grid = new List<List<Cell?>>();
            // Column → (cell, rows still to cover) for spans coming down from above.
            var pending = new Dictionary<int, (Cell Cell, int Left)>();

            foreach (var tr in table.Rows)
            {
                var row = new List<Cell?>();
                var col = 0;

                void FillPending()
                {
                    while (pending.TryGetValue(col, out var p))
                    {
                        Set(row, col, p.Cell);
                        if (p.Left <= 1) pending.Remove(col); else pending[col] = (p.Cell, p.Left - 1);
                        col++;
                    }
                }

                foreach (var element in tr.Cells)
                {
                    FillPending();
                    var cell = new Cell(Text(element, maxCellChars), element.LocalName == "th");
                    var colSpan = Math.Clamp(element.ColumnSpan, 1, 50);
                    var rowSpan = Math.Clamp(element.RowSpan, 1, 500);
                    for (var i = 0; i < colSpan; i++)
                    {
                        Set(row, col, cell);
                        if (rowSpan > 1) pending[col] = (cell, rowSpan - 1);
                        col++;
                    }
                }
                FillPending();
                // Spans that continue past the row's own cells.
                foreach (var c in pending.Keys.Where(k => k >= col).OrderBy(k => k).ToList())
                {
                    var p = pending[c];
                    Set(row, c, p.Cell);
                    if (p.Left <= 1) pending.Remove(c); else pending[c] = (p.Cell, p.Left - 1);
                }
                grid.Add(row);
            }
            return grid;
        }

        private static void Set(List<Cell?> row, int col, Cell cell)
        {
            while (row.Count <= col) row.Add(null);
            row[col] = cell;
        }

        private static string Text(IElement cell, int maxChars)
        {
            var text = Space.Replace(cell.TextContent, " ").Trim();
            // Daggers and their kin point at a legend the model never sees ("2–1†" = after extra time).
            text = Daggers.Replace(Bracketed.Replace(text, ""), "").Replace(" / / ", " / ").Trim(' ', '/');
            text = Space.Replace(text, " ").Trim();
            text = RoundMoney(text);
            return text.Length <= maxChars ? text : text[..maxChars].TrimEnd() + "…";
        }

        /// <summary>
        /// "$1,028,570,889" → "$1.03 billion", "$51,112,314" → "$51.1 million": three significant
        /// figures. A quiz asked for the gross to the dollar, with options that differ only in their
        /// digits — nobody knows that, and nobody should (2026-12-10, "Pixar films"). Done here, so
        /// the row the model reads and quotes, and the text its quote is checked against, agree.
        /// </summary>
        internal static string RoundMoney(string text) =>
            ExactMoney.Replace(text, m =>
            {
                var value = decimal.Parse(m.Groups["num"].Value.Replace(",", ""), CultureInfo.InvariantCulture);
                var (scaled, unit) = value >= 1_000_000_000m ? (value / 1_000_000_000m, "billion") : (value / 1_000_000m, "million");
                var decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
                var rounded = Math.Round(scaled, decimals, MidpointRounding.AwayFromZero);
                return $"{m.Groups["cur"].Value}{rounded.ToString("0.##", CultureInfo.InvariantCulture)} {unit}";
            });

        /// <summary>The caption, else the heading of the section the table is in (Parsoid wraps each section in a <c>section</c>).</summary>
        private static string? Label(IElement table)
        {
            var caption = table.QuerySelector("caption")?.TextContent;
            if (!string.IsNullOrWhiteSpace(caption)) return Space.Replace(caption, " ").Trim();

            for (var section = table.Closest("section"); section is not null; section = section.ParentElement?.Closest("section"))
            {
                foreach (var child in section.Children)
                {
                    var heading = child.LocalName is "h2" or "h3" or "h4"
                        ? child
                        : child.ClassList.Contains("mw-heading") ? child.QuerySelector("h2, h3, h4") : null;
                    if (heading is null) continue;
                    var text = Space.Replace(heading.TextContent, " ").Trim();
                    if (text.Length > 0) return text;
                }
            }
            return null;
        }
    }
}
