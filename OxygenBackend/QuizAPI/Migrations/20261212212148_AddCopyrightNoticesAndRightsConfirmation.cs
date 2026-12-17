using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QuizAPI.Migrations
{
    /// <inheritdoc />
    public partial class AddCopyrightNoticesAndRightsConfirmation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "RightsConfirmedAt",
                table: "VideoCuts",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SourceContentHash",
                table: "VideoCuts",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CopyrightNotices",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ReceivedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ClaimantName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ClaimantEmail = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: false),
                    OnBehalfOf = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    Work = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    ContentUrl = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    Details = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    QuizId = table.Column<int>(type: "integer", nullable: true),
                    Signature = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Outcome = table.Column<int>(type: "integer", nullable: true),
                    QuestionId = table.Column<int>(type: "integer", nullable: true),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: true),
                    RemovedAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    ResolutionNote = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    ResolvedById = table.Column<Guid>(type: "uuid", nullable: true),
                    ResolvedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CopyrightNotices", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CopyrightNotices_AuthorId_Outcome",
                table: "CopyrightNotices",
                columns: new[] { "AuthorId", "Outcome" });

            migrationBuilder.CreateIndex(
                name: "IX_CopyrightNotices_Status_ReceivedAt",
                table: "CopyrightNotices",
                columns: new[] { "Status", "ReceivedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CopyrightNotices");

            migrationBuilder.DropColumn(
                name: "RightsConfirmedAt",
                table: "VideoCuts");

            migrationBuilder.DropColumn(
                name: "SourceContentHash",
                table: "VideoCuts");
        }
    }
}
