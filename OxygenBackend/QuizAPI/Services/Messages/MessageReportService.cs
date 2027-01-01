using System.Text.Json;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.DTOs.Messages;
using QuizAPI.Exceptions;
using QuizAPI.Models.Moderation;
using QuizAPI.MongoDB.Models;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Audit;

namespace QuizAPI.Services.Messages
{
    public interface IMessageReportService
    {
        Task ReportAsync(Guid userId, ReportMessageDTO dto, CancellationToken ct = default);
        Task<List<MessageReportDTO>> ListAsync(Guid moderatorId, ReportStatus status, CancellationToken ct = default);
        Task<int> CountOpenAsync(Guid moderatorId, CancellationToken ct = default);
        Task ResolveAsync(Guid moderatorId, Guid reportId, ResolveMessageReportDTO dto, CancellationToken ct = default);
    }

    /// <summary>
    /// Reported messages (docs/auth/messages.md). A report is the only way a moderator sees anything
    /// private, and shows only the message and the few before it.
    /// </summary>
    public class MessageReportService(
        IMessageRepository messages, IMessageReportRepository reports, IModerationRepository moderation,
        INotificationService notifications, IAuditService audit, TimeProvider clock) : IMessageReportService
    {
        /// <summary>The dialog says this number before anyone sends a report (report-dialog.tsx).</summary>
        internal const int MessagesBefore = 10;

        public async Task ReportAsync(Guid userId, ReportMessageDTO dto, CancellationToken ct = default)
        {
            if (!Enum.TryParse<ReportReason>(dto.Reason, true, out var reason) || !MessageReport.Reasons.Contains(reason))
                throw new AppValidationException("Choose a reason.");
            var details = string.IsNullOrWhiteSpace(dto.Details) ? null : dto.Details.Trim();
            if (details is null && reason == ReportReason.Other)
                throw new AppValidationException("Tell us what's wrong.");
            if (details?.Length > ContentReport.MaxDetailsLength)
                throw new AppValidationException($"Keep it under {ContentReport.MaxDetailsLength} characters.");

            var message = await messages.FindMessageAsync(dto.MessageId ?? string.Empty, ct);
            // Someone else's conversation looks exactly like a message that was never there. And no
            // friendship is asked for: unfriending someone must not protect what you wrote to them.
            if (message is null || message.ConversationId != PrivateConversation.Key(userId, message.SenderId))
                throw new NotFoundException("That message is no longer there.");
            if (await reports.HasOpenAsync(userId, message.Id, ct))
                throw new ConflictException("You've already reported this message.");

            var transcript = await messages.ListMessagesAsync(message.ConversationId, message.Id, MessagesBefore, ct);
            transcript.Reverse();
            transcript.Add(message);
            reports.Add(new MessageReport
            {
                Id = Guid.NewGuid(),
                MessageId = message.Id,
                ReporterId = userId,
                SenderId = message.SenderId,
                Reason = reason,
                Details = details,
                TranscriptJson = JsonSerializer.Serialize(
                    transcript.Select(m => new MessageReport.Line(m.SenderId, m.Text, m.SentAt))),
                CreatedAt = clock.GetUtcNow().UtcDateTime,
            });
            await reports.SaveChangesAsync(ct);
        }

        public Task<int> CountOpenAsync(Guid moderatorId, CancellationToken ct = default) => reports.CountOpenAsync(moderatorId, ct);

        public async Task<List<MessageReportDTO>> ListAsync(Guid moderatorId, ReportStatus status, CancellationToken ct = default)
        {
            var rows = await reports.ListAsync(status, moderatorId, status == ReportStatus.Open ? 100 : 50, ct);
            var names = await moderation.GetUsernamesAsync(rows.SelectMany(r => new[] { r.ReporterId, r.SenderId }), ct);
            var upheld = await reports.CountUpheldAgainstAsync(rows.Select(r => r.SenderId), ct);
            string NameOf(Guid id) => names.GetValueOrDefault(id, "Someone");

            return rows.Select(r => new MessageReportDTO
            {
                Id = r.Id,
                CreatedAt = r.CreatedAt,
                Reporter = NameOf(r.ReporterId),
                Sender = NameOf(r.SenderId),
                SenderUpheld = upheld.GetValueOrDefault(r.SenderId),
                Reason = r.Reason.ToString(),
                Details = r.Details,
                Messages = (r.TranscriptJson is null ? [] : JsonSerializer.Deserialize<List<MessageReport.Line>>(r.TranscriptJson)!)
                    .Select(l => new ReportedMessageDTO { From = NameOf(l.SenderId), Text = l.Text, SentAt = l.SentAt }).ToList(),
                Status = r.Status.ToString(),
                Outcome = r.Outcome?.ToString(),
                ResolutionNote = r.ResolutionNote,
                ResolvedAt = r.ResolvedAt,
            }).ToList();
        }

        public async Task ResolveAsync(Guid moderatorId, Guid reportId, ResolveMessageReportDTO dto, CancellationToken ct = default)
        {
            if (!Enum.TryParse<ReportOutcome>(dto.Outcome, true, out var outcome)
                || outcome is not (ReportOutcome.Upheld or ReportOutcome.Rejected))
                throw new AppValidationException("Decide Upheld or Rejected.");
            var note = string.IsNullOrWhiteSpace(dto.Note) ? null : dto.Note.Trim();
            if (note?.Length > ContentReport.MaxNoteLength)
                throw new AppValidationException($"Keep the note under {ContentReport.MaxNoteLength} characters.");

            var report = await reports.GetAsync(reportId, ct);
            if (report is null || report.SenderId == moderatorId)
                throw new NotFoundException("Report not found.");
            if (report.Status == ReportStatus.Resolved)
                throw new ConflictException("This report has already been decided.");

            report.Status = ReportStatus.Resolved;
            report.Outcome = outcome;
            report.ResolutionNote = note;
            report.ResolvedById = moderatorId;
            report.ResolvedAt = clock.GetUtcNow().UtcDateTime;
            report.TranscriptJson = null;
            await reports.SaveChangesAsync(ct);
            await audit.LogAsync($"moderation.message.{outcome.ToString().ToLowerInvariant()}", "MessageReport",
                report.Id.ToString(), newValue: new { report.SenderId, note }, userId: moderatorId, ct: ct);

            var withNote = note is null ? string.Empty : $" The moderator wrote: \"{note}\"";
            if (outcome == ReportOutcome.Upheld)
                await notifications.CreateAsync(report.SenderId, "warning", "A message you sent broke the rules",
                    $"A moderator read a message you sent and agreed it isn't allowed here.{withNote}", ct);
            await notifications.CreateAsync(report.ReporterId, "report", "Your report was reviewed",
                (outcome == ReportOutcome.Upheld
                    ? "We agreed about the message you reported, and warned the person who sent it."
                    : "We looked at the message you reported and found nothing against the rules.") + withNote, ct);
        }
    }
}
