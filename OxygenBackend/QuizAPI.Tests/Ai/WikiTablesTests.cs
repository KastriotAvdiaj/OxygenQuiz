using QuizAPI.Services.Ai.Sources;
using Xunit;

namespace QuizAPI.Tests.Ai;

/// <summary>
/// The Wikipedia table parser (docs/quiz/table-facts.md): what real list pages do to a table —
/// spans, multi-row headers, group rows, footnotes, legend marks, columns with no facts — and a real
/// page's tables (<c>Fixtures/wikipedia-world-cup-finals.html</c>).
/// </summary>
public class WikiTablesTests
{
    private static WikiTable Only(string tableHtml) =>
        Assert.Single(WikiTables.Parse($"<html><body><section><h2>Section</h2>{tableHtml}</section></body></html>"));

    [Theory]
    [InlineData("$1,028,570,889", "$1.03 billion")]
    [InlineData("$871,014,978", "$871 million")]
    [InlineData("$51,112,314", "$51.1 million")]
    [InlineData("US$1,000,000", "US$1 million")]
    [InlineData("€ 2,500,000,000", "€2.5 billion")]
    [InlineData("$1,066,969,703.50", "$1.07 billion")]
    // Under a million, a year, a bare number and an already rounded sum are left as written.
    [InlineData("$950,000", "$950,000")]
    [InlineData("1995", "1995")]
    [InlineData("1,028,570,889", "1,028,570,889")]
    [InlineData("$200 million", "$200 million")]
    public void Money_to_the_unit_is_rounded_to_three_figures(string cell, string expected) =>
        Assert.Equal(expected, WikiTables.RoundMoney(cell));

    [Fact]
    public void A_box_office_cell_reaches_the_row_rounded()
    {
        // 2026-12-10, "Pixar films": four options for the gross, differing only in their digits.
        var table = Only("""
            <table class="wikitable">
              <tr><th>Film</th><th>Worldwide</th></tr>
              <tr><td>Finding Dory</td><td>$1,028,570,889<sup class="reference">[12]</sup></td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Finding Dory", "$1.03 billion" }, table.Rows[0]);
    }

    [Fact]
    public void A_rowspan_repeats_the_value_in_every_row_it_covers()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>Year</th><th>Winner</th><th>Host</th></tr>
              <tr><td>1934</td><td>Italy</td><td rowspan="2">Europe</td></tr>
              <tr><td>1938</td><td>Italy</td></tr>
              <tr><td>1950</td><td>Uruguay</td><td>Brazil</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Year", "Winner", "Host" }, table.Columns);
        Assert.Equal(new[] { "1938", "Italy", "Europe" }, table.Rows[1]);
        Assert.Equal(new[] { "1950", "Uruguay", "Brazil" }, table.Rows[2]);
    }

    [Fact]
    public void A_colspan_keeps_the_columns_aligned()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>Name</th><th>Born</th><th>Died</th></tr>
              <tr><td>Augustus</td><td colspan="2">63 BC – AD 14</td></tr>
              <tr><td>Tiberius</td><td>42 BC</td><td>AD 37</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Augustus", "63 BC – AD 14", "63 BC – AD 14" }, table.Rows[0]);
        Assert.Equal(new[] { "Tiberius", "42 BC", "AD 37" }, table.Rows[1]);
    }

    [Fact]
    public void A_two_row_header_is_merged_per_column()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th rowspan="2">Film</th><th colspan="2">Box office</th></tr>
              <tr><th>US</th><th>Worldwide</th></tr>
              <tr><td>Toy Story</td><td>$192m</td><td>$373m</td></tr>
              <tr><td>Up</td><td>$293m</td><td>$735m</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Film", "Box office US", "Box office Worldwide" }, table.Columns);
        Assert.Equal(new[] { "Up", "$293m", "$735m" }, table.Rows[1]);
    }

    [Fact]
    public void A_row_spanning_the_table_is_a_group_carried_on_the_rows_under_it()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>Name</th><th>Reign</th><th>Succession</th></tr>
              <tr><td colspan="3">Flavian dynasty</td></tr>
              <tr><td>Vespasian</td><td>69–79</td><td>Proclaimed by the legions</td></tr>
              <tr><td>Titus</td><td>79–81</td><td>Son of Vespasian</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Name", "Reign", "Succession", "Group" }, table.Columns);
        Assert.Equal(2, table.Rows.Count);
        Assert.Equal(new[] { "Titus", "79–81", "Son of Vespasian", "Flavian dynasty" }, table.Rows[1]);
    }

    [Fact]
    public void A_full_width_heading_right_under_the_header_is_a_group_not_part_of_the_header()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>No.</th><th>President</th><th>Took office</th></tr>
              <tr><th colspan="3">Republic of Kosova</th></tr>
              <tr><td>1</td><td>Ibrahim Rugova</td><td>1992</td></tr>
              <tr><td>2</td><td>Fatmir Sejdiu</td><td>2006</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "President", "Took office", "Group" }, table.Columns);
        Assert.Equal(new[] { "Ibrahim Rugova", "1992", "Republic of Kosova" }, table.Rows[0]);
    }

    [Fact]
    public void Footnotes_sort_keys_and_legend_marks_never_reach_a_cell()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>Year</th><th>Score</th><th>Winner</th></tr>
              <tr><td><span class="sortkey" style="display:none">1994</span>1994</td><td>0–0*</td><td>Brazil<sup class="reference">[12]</sup></td></tr>
              <tr><td>2010</td><td>1–0†</td><td>Spain [a]</td></tr>
            </table>
            """);

        Assert.Equal(new[] { "1994", "0–0", "Brazil" }, table.Rows[0]);
        Assert.Equal(new[] { "2010", "1–0", "Spain" }, table.Rows[1]);
    }

    [Fact]
    public void Line_breaks_become_slashes_and_blocks_keep_their_space()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>Name</th><th>Life</th></tr>
              <tr><td>Augustus<br/>Caesar Augustus</td><td>(aged 75)<p>Died of natural causes</p></td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Augustus / Caesar Augustus", "(aged 75)Died of natural causes" }.Length, table.Rows[0].Count);
        Assert.Equal("Augustus / Caesar Augustus", table.Rows[0][0]);
        Assert.Equal("(aged 75) Died of natural causes", table.Rows[0][1]);
    }

    [Fact]
    public void Columns_that_hold_no_facts_are_dropped()
    {
        var table = Only("""
            <table class="wikitable">
              <tr><th>No.</th><th>Image</th><th>Name</th><th>Year</th><th>Ref.</th><th>Empty</th></tr>
              <tr><td>1</td><td><img src="x.png"/></td><td>Toy Story</td><td>1995</td><td>[1]</td><td></td></tr>
              <tr><td>2</td><td><img src="y.png"/></td><td>A Bug's Life</td><td>1998</td><td>[2]</td><td></td></tr>
            </table>
            """);

        Assert.Equal(new[] { "Name", "Year" }, table.Columns);
    }

    [Fact]
    public void A_table_of_prose_is_not_a_list()
    {
        var prose = new string('x', 150);
        var tables = WikiTables.Parse($"""
            <table class="wikitable">
              <tr><th>Subject</th><th>Description</th></tr>
              <tr><td>Usurpers</td><td>{prose}</td></tr>
              <tr><td>Claimants</td><td>{prose}</td></tr>
            </table>
            """);

        Assert.Empty(tables);
    }

    [Fact]
    public void Only_wikitables_and_never_a_table_nested_in_a_cell()
    {
        var tables = WikiTables.Parse("""
            <table class="infobox"><tr><th>Born</th><td>63 BC</td></tr></table>
            <table class="wikitable">
              <tr><th>Name</th><th>Title</th></tr>
              <tr><td>Augustus</td><td>first<table class="wikitable"><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table></td></tr>
            </table>
            """);

        var table = Assert.Single(tables);
        Assert.Equal(new[] { "Augustus", "first" }, table.Rows[0]);
    }

    [Fact]
    public void Tables_with_the_same_columns_become_one_with_their_labels_as_groups()
    {
        var tables = WikiTables.Parse("""
            <section><h2>Julio-Claudian dynasty</h2>
            <table class="wikitable"><tr><th>Name</th><th>Reign</th></tr><tr><td>Augustus</td><td>27 BC – AD 14</td></tr></table></section>
            <section><h2>Flavian dynasty</h2>
            <table class="wikitable"><tr><th>Name</th><th>Reign</th></tr><tr><td>Vespasian</td><td>69–79</td></tr></table></section>
            <section><h2>Other</h2>
            <table class="wikitable"><tr><th>Title</th><th>Holder</th></tr><tr><td>Caesar</td><td>Many</td></tr></table></section>
            """);

        var merged = WikiTables.MergeAlike(tables);

        Assert.Equal(2, merged.Count);
        var emperors = merged.Single(t => t.Columns.Contains("Group"));
        Assert.Equal(new[] { "Vespasian", "69–79", "Flavian dynasty" }, emperors.Rows[1]);
    }

    // ── A real page ──────────────────────────────────────────────────────────────────────────

    private static readonly IReadOnlyList<WikiTable> Finals = WikiTables.Parse(
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Ai", "Fixtures", "wikipedia-world-cup-finals.html")));

    [Fact]
    public void The_real_list_of_World_Cup_finals_reads_as_one_row_per_final()
    {
        var finals = Finals[0];

        Assert.Equal(new[] { "Year", "Winners", "Score", "Runners-up", "Venue", "Location", "Attendance" }, finals.Columns);
        Assert.True(finals.Rows.Count >= 22, $"{finals.Rows.Count} rows");
        var y2022 = finals.Rows.Single(r => r[0] == "2022");
        Assert.Equal("Argentina", y2022[1]);
        Assert.Equal("3–3", y2022[2]);
        Assert.Equal("France", y2022[3]);
        // No footnote or legend mark anywhere.
        Assert.DoesNotContain(finals.Rows.SelectMany(r => r), v => v.Contains('[') || v.Contains('†') || v.EndsWith('*'));
    }

    [Fact]
    public void The_real_pages_key_is_not_a_table_of_facts_and_captions_label_the_rest() =>
        // "Key to the list" (colour swatches, one column of text) is gone; the 2-row confederation
        // summary stays here — the minimum row count is the fetcher's rule, not the parser's.
        Assert.Equal(new[] { "List of FIFA World Cup finals", "Results by nation", "Results by confederation" }, Finals.Select(t => t.Label));

    [Fact]
    public void A_table_without_a_caption_is_labelled_by_its_section()
    {
        var tables = WikiTables.Parse("""
            <section><h2>Emperors</h2><section><h3>Flavian dynasty</h3>
            <table class="wikitable"><tr><th>Name</th><th>Reign</th></tr><tr><td>Titus</td><td>79–81</td></tr></table>
            </section></section>
            """);

        Assert.Equal("Flavian dynasty", Assert.Single(tables).Label);
    }
}
