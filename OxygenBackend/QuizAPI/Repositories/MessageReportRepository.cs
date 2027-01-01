using Microsoft.EntityFrameworkCore;
using QuizAPI.Data;
using QuizAPI.Exceptions;
using QuizAPI.Models.Moderation;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Repositories.Interfaces
{
    public interface IMessageReportRepository
    {
        void Add(MessageReport report);

        /// <summary>Tracked.</summary>
        Task<MessageReport?> GetAsync(Guid id, CancellationToken ct = default);
        Task<bool> HasOpenAsync(Guid reporterId, string messageId, CancellationToken ct = default);

        /// <summary>
        /// Open ones oldest first, or the latest decided. Never one about <paramref name="moderatorId"/>'s
        /// own message: it would name who reported them.
        /// </summary>
        Task<List<MessageReport>> ListAsync(ReportStatus status, Guid moderatorId, int take, CancellationToken ct = default);
        Task<int> CountOpenAsync(Guid moderatorId, CancellationToken ct = default);
        Task<Dictionary<Guid, int>> CountUpheldAgainstAsync(IEnumerable<Guid> senderIds, CancellationToken ct = default);
        Task SaveChangesAsync(CancellationToken ct = default);
    }
}

namespace QuizAPI.Repositories
{
    public sealed class MessageReportRepository(ApplicationDbContext db) : IMessageReportRepository
    {
        public void Add(MessageReport report) => db.MessageReports.Add(report);

        public Task<MessageReport?> GetAsync(Guid id, CancellationToken ct = default) =>
            db.MessageReports.FirstOrDefaultAsync(r => r.Id == id, ct);

        public Task<bool> HasOpenAsync(Guid reporterId, string messageId, CancellationToken ct = default) =>
            db.MessageReports.AnyAsync(
                r => r.ReporterId == reporterId && r.MessageId == messageId && r.Status == ReportStatus.Open, ct);

        public Task<List<MessageReport>> ListAsync(ReportStatus status, Guid moderatorId, int take, CancellationToken ct = default)
        {
            var rows = db.MessageReports.AsNoTracking().Where(r => r.Status == status && r.SenderId != moderatorId);
            rows = status == ReportStatus.Open ? rows.OrderBy(r => r.CreatedAt) : rows.OrderByDescending(r => r.ResolvedAt);
            return rows.Take(take).ToListAsync(ct);
        }

        public Task<int> CountOpenAsync(Guid moderatorId, CancellationToken ct = default) =>
            db.MessageReports.CountAsync(r => r.Status == ReportStatus.Open && r.SenderId != moderatorId, ct);

        public Task<Dictionary<Guid, int>> CountUpheldAgainstAsync(IEnumerable<Guid> senderIds, CancellationToken ct = default)
        {
            var ids = senderIds.Distinct().ToList();
            return db.MessageReports.Where(r => r.Outcome == ReportOutcome.Upheld && ids.Contains(r.SenderId))
                .GroupBy(r => r.SenderId).Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        }

        public async Task SaveChangesAsync(CancellationToken ct = default)
        {
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException) // two presses of Send report at once: the index refuses the second
            {
                throw new ConflictException("You've already reported this message.");
            }
        }
    }
}
