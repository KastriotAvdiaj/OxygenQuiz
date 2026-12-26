using QuizAPI.DTOs.Question;
using QuizAPI.Common;
using QuizAPI.Models;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace QuizAPI.Models
{
    public class QuestionCategory
    {
        public int Id { get; set; }

        public string Name { get; set; }

        [ForeignKey("UserId")]
        public User User { get; set; }//CreatedBy

        public DateTime CreatedAt { get; set; }

        public Guid UserId { get; set; }
        public ICollection<QuestionBase> Questions { get; set; }
        public string? ColorPaletteJson { get; set; }

        public bool Gradient { get; set; } = false;

        /// <summary>
        /// The icon an admin picked, by its key in the frontend's set (category-icon.ts), such as
        /// "plane". Null = none picked: the app matches one to the name (docs/quiz/quiz-card.md).
        /// </summary>
        [MaxLength(CategoryIconKey.MaxLength)]
        public string? Icon { get; set; }

    }
}
