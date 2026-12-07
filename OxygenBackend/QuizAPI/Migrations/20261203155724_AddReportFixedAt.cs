using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QuizAPI.Migrations
{
    /// <inheritdoc />
    public partial class AddReportFixedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ContentReports_QuestionId",
                table: "ContentReports");

            migrationBuilder.AddColumn<DateTime>(
                name: "FixedAt",
                table: "ContentReports",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "FixedById",
                table: "ContentReports",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ContentReports_QuestionId_Outcome_FixedAt",
                table: "ContentReports",
                columns: new[] { "QuestionId", "Outcome", "FixedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ContentReports_QuestionId_Outcome_FixedAt",
                table: "ContentReports");

            migrationBuilder.DropColumn(
                name: "FixedAt",
                table: "ContentReports");

            migrationBuilder.DropColumn(
                name: "FixedById",
                table: "ContentReports");

            migrationBuilder.CreateIndex(
                name: "IX_ContentReports_QuestionId",
                table: "ContentReports",
                column: "QuestionId");
        }
    }
}
