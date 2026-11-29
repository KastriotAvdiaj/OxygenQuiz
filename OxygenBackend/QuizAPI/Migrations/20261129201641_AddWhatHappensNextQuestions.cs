using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QuizAPI.Migrations
{
    /// <inheritdoc />
    public partial class AddWhatHappensNextQuestions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LeadUpDurationMs",
                table: "Questions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RevealUrl",
                table: "Questions",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StopFrameUrl",
                table: "Questions",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "VideoCutId",
                table: "Questions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "VideoCuts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RequestedById = table.Column<Guid>(type: "uuid", nullable: false),
                    SourceAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    StartMs = table.Column<int>(type: "integer", nullable: false),
                    StopMs = table.Column<int>(type: "integer", nullable: false),
                    EndMs = table.Column<int>(type: "integer", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Error = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    LeadUpAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    RevealAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    StopFrameAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    LeadUpDurationMs = table.Column<int>(type: "integer", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VideoCuts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_VideoCuts_MediaAssets_LeadUpAssetId",
                        column: x => x.LeadUpAssetId,
                        principalTable: "MediaAssets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_VideoCuts_MediaAssets_RevealAssetId",
                        column: x => x.RevealAssetId,
                        principalTable: "MediaAssets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_VideoCuts_MediaAssets_SourceAssetId",
                        column: x => x.SourceAssetId,
                        principalTable: "MediaAssets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_VideoCuts_MediaAssets_StopFrameAssetId",
                        column: x => x.StopFrameAssetId,
                        principalTable: "MediaAssets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Questions_VideoCutId",
                table: "Questions",
                column: "VideoCutId");

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_LeadUpAssetId",
                table: "VideoCuts",
                column: "LeadUpAssetId");

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_RequestedById",
                table: "VideoCuts",
                column: "RequestedById");

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_RevealAssetId",
                table: "VideoCuts",
                column: "RevealAssetId");

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_SourceAssetId",
                table: "VideoCuts",
                column: "SourceAssetId");

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_Status_CreatedAt",
                table: "VideoCuts",
                columns: new[] { "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_VideoCuts_StopFrameAssetId",
                table: "VideoCuts",
                column: "StopFrameAssetId");

            migrationBuilder.AddForeignKey(
                name: "FK_Questions_VideoCuts_VideoCutId",
                table: "Questions",
                column: "VideoCutId",
                principalTable: "VideoCuts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Questions_VideoCuts_VideoCutId",
                table: "Questions");

            migrationBuilder.DropTable(
                name: "VideoCuts");

            migrationBuilder.DropIndex(
                name: "IX_Questions_VideoCutId",
                table: "Questions");

            migrationBuilder.DropColumn(
                name: "LeadUpDurationMs",
                table: "Questions");

            migrationBuilder.DropColumn(
                name: "RevealUrl",
                table: "Questions");

            migrationBuilder.DropColumn(
                name: "StopFrameUrl",
                table: "Questions");

            migrationBuilder.DropColumn(
                name: "VideoCutId",
                table: "Questions");
        }
    }
}
