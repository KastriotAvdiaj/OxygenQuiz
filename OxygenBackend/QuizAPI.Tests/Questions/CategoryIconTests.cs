using System.ComponentModel.DataAnnotations;
using QuizAPI.Common;
using QuizAPI.DTOs.Question;
using QuizAPI.Mapping;
using Xunit;

namespace QuizAPI.Tests.Questions;

/// <summary>A category's picked icon: saved, cleared again, and checked for shape only (docs/quiz/quiz-card.md).</summary>
public class CategoryIconTests
{
    [Fact]
    public void A_picked_icon_is_saved_and_read_back_and_null_puts_it_back_to_automatic()
    {
        var category = new QuestionCategoryCM { Name = "Trips", Icon = "plane" }.ToEntity();
        Assert.Equal("plane", category.ToDto().Icon);

        new QuestionCategoryCM { Name = "Trips" }.ApplyTo(category);
        Assert.Null(category.ToDto().Icon);
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("plane", true)]
    [InlineData("heart-pulse", true)]
    [InlineData("<svg>", false)]
    [InlineData("Heart Pulse", false)]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", false)]
    public void The_api_takes_a_key_and_nothing_else(string? icon, bool valid)
    {
        var model = new QuestionCategoryCM { Name = "Trips", Icon = icon };

        Assert.Equal(valid, Validator.TryValidateObject(model, new ValidationContext(model), null, true));
        Assert.Equal(valid ? icon : null, CategoryIconKey.OrNull(icon));
    }
}
