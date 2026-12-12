using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using QuizAPI.Data;
using QuizAPI.Models;
using QuizAPI.Services;
using QuizAPI.Tests.TestSupport;
using Xunit;

namespace QuizAPI.Tests.Seeding;

/// <summary>
/// The starter categories, difficulties and languages are seeded in every environment (ADR 0052).
/// Production restarted empty on 2026-12-06 with only Development seeding them, and AI generation
/// failed — "at least one difficulty name is required" — until someone noticed the slider was gone.
/// </summary>
public class ReferenceDataSeedingTests
{
    [Fact]
    public async Task A_fresh_production_database_gets_the_starter_catalogue()
    {
        await using var db = NewDatabase();

        await Seeder(db, Environments.Production).SeedAsync();

        Assert.Equal(
            ["Easy", "Medium-Easy", "Medium", "Medium-Hard", "Hard", "Expert"],
            await db.QuestionDifficulties.OrderBy(d => d.Weight).Select(d => d.Level).ToListAsync());
        Assert.Equal(
            ["English", "Albanian", "Spanish", "French"],
            await db.QuestionLanguages.OrderBy(l => l.Id).Select(l => l.Language).ToListAsync());
        Assert.Equal(24, await db.QuestionCategories.CountAsync());
        var science = await db.QuestionCategories.SingleAsync(c => c.Name == "Science");
        Assert.True(science.Gradient);
        Assert.Equal("""["#2563EB","#22D3EE"]""", science.ColorPaletteJson);
        // Production gets the catalogue, not Development's sample questions.
        Assert.False(await db.Questions.IgnoreQueryFilters().AnyAsync());
    }

    [Fact]
    public async Task Every_start_after_the_first_leaves_the_catalogue_as_it_is()
    {
        await using var db = NewDatabase();

        await Seeder(db, Environments.Production).SeedAsync();
        await Seeder(db, Environments.Production).SeedAsync();

        Assert.Equal(6, await db.QuestionDifficulties.CountAsync());
        Assert.Equal(4, await db.QuestionLanguages.CountAsync());
        Assert.Equal(24, await db.QuestionCategories.CountAsync());
    }

    [Fact]
    public async Task A_table_an_admin_has_filled_is_never_added_to()
    {
        await using var db = NewDatabase();
        await Seeder(db, Environments.Production).SeedAsync();
        var admin = await db.Users.FirstAsync(u => u.Email == "admin@example.com");
        db.QuestionDifficulties.RemoveRange(db.QuestionDifficulties);
        db.QuestionDifficulties.Add(new QuestionDifficulty { Level = "Our own", Weight = 1, UserId = admin.Id, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        await Seeder(db, Environments.Production).SeedAsync();

        Assert.Equal(["Our own"], await db.QuestionDifficulties.Select(d => d.Level).ToListAsync());
    }

    [Fact]
    public async Task Development_sample_questions_are_built_on_the_starter_catalogue()
    {
        await using var db = NewDatabase();

        await Seeder(db, Environments.Development).SeedAsync();

        Assert.True(await db.Questions.IgnoreQueryFilters().AnyAsync());
        Assert.Equal(6, await db.QuestionDifficulties.CountAsync());
    }

    private static ApplicationDbContext NewDatabase()
    {
        var db = new ApplicationDbContext(
            new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options,
            new TestCurrentUserService());
        db.Database.EnsureCreated(); // roles and permissions, from HasData
        return db;
    }

    private static DbSeeder Seeder(ApplicationDbContext db, string environment) =>
        new(db,
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Seed:AdminPassword"] = "a-long-test-password-1",
            }).Build(),
            new Environment(environment),
            NullLogger<DbSeeder>.Instance);

    private sealed class Environment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "QuizAPI";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
