using System.Net.Mail;
using System.Text.RegularExpressions;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.DTOs.Moderation;
using QuizAPI.Exceptions;
using QuizAPI.Models.Moderation;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Email;

namespace QuizAPI.Services.Moderation
{
    public interface ICopyrightNoticeService
    {
        /// <summary>A rights holder's notice, from the public form. No account needed.</summary>
        Task<CopyrightNoticeReceiptDTO> SubmitAsync(SubmitCopyrightNoticeCM cm, CancellationToken ct = default);

        /// <summary>Open notices (oldest first, with the linked quiz's media) or recently resolved ones.</summary>
        Task<List<CopyrightNoticeDTO>> ListAsync(CopyrightNoticeStatus status, CancellationToken ct = default);

        Task<int> CountOpenAsync(CancellationToken ct = default);

        /// <summary>Take the media down, or reject the notice with a reason. Both reply to the claimant.</summary>
        Task ResolveAsync(Guid moderatorId, Guid noticeId, ResolveCopyrightNoticeCM cm, CancellationToken ct = default);
    }

    /// <summary>
    /// The takedown channel (ADR 0052, docs/media/copyright.md). A rights holder tells us where their
    /// work is used; a moderator takes the media down — the file leaves every question and cover using
    /// it, and can't be uploaded again — or rejects the notice with a reason. Either way the claimant
    /// gets an email and the decision is audited; on a removal the author is told why, and the notice
    /// counts towards the repeat-infringer rule.
    ///
    /// <para><b>Acting on notices is what keeps the hosting protection</b>: the law protects a host that
    /// removes infringing material once it knows about it, not one that leaves it up. So nothing here
    /// judges the claim automatically — a person decides, and quickly.</para>
    /// </summary>
    public sealed class CopyrightNoticeService(
        ICopyrightNoticeRepository notices,
        IModerationRepository moderationRepo,
        IModerationService moderation,
        INotificationService notifications,
        IEmailSender email,
        IAuditService audit,
        IConfiguration configuration,
        TimeProvider clock,
        ILogger<CopyrightNoticeService> logger) : ICopyrightNoticeService
    {
        /// <summary>The paths of ours that name a quiz: its listing, play routes, dashboard pages.</summary>
        private static readonly Regex QuizPath = new(
            @"^/(?:q|quiz|associations|dashboard/quiz|my-dashboard/quiz|dashboard/quizzes/edit-quiz|my-dashboard/quizzes/edit)/(\d{1,9})(?:/|$)",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        private static readonly Regex SharePath = new(@"^/play/shared/([A-Za-z0-9_-]{1,100})/?$", RegexOptions.CultureInvariant);

        public static string ReferenceOf(Guid id) => "CN-" + id.ToString("N")[..8].ToUpperInvariant();

        public async Task<CopyrightNoticeReceiptDTO> SubmitAsync(SubmitCopyrightNoticeCM cm, CancellationToken ct = default)
        {
            var id = Guid.NewGuid();
            // A bot filled the field nobody can see. Answer as if it worked, so it learns nothing.
            if (!string.IsNullOrWhiteSpace(cm.Website))
                return new CopyrightNoticeReceiptDTO { Reference = ReferenceOf(id) };

            var name = Required(cm.ClaimantName, "your name", CopyrightNotice.MaxNameLength);
            var mail = Required(cm.ClaimantEmail, "your email", CopyrightNotice.MaxEmailLength);
            if (!IsEmail(mail)) throw new AppValidationException("Enter an email address we can reply to.");
            var work = Required(cm.Work, "the work that is yours", CopyrightNotice.MaxTextLength);
            var link = Required(cm.ContentUrl, "the link to where it appears", CopyrightNotice.MaxUrlLength);
            if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
                throw new AppValidationException("Paste the full link to the page, starting with https://.");
            var details = Optional(cm.Details, "the details", CopyrightNotice.MaxTextLength);
            var onBehalfOf = Optional(cm.OnBehalfOf, "the owner's name", CopyrightNotice.MaxNameLength);
            if (!cm.GoodFaith || !cm.Accurate)
                throw new AppValidationException("Both statements are needed for us to act on a notice.");
            var signature = Required(cm.Signature, "your full name as a signature", CopyrightNotice.MaxNameLength);

            var notice = new CopyrightNotice
            {
                Id = id,
                ReceivedAt = clock.GetUtcNow().UtcDateTime,
                ClaimantName = name,
                ClaimantEmail = mail,
                OnBehalfOf = onBehalfOf,
                Work = work,
                ContentUrl = link,
                Details = details,
                QuizId = await QuizIdFromAsync(uri, ct),
                Signature = signature,
            };
            await notices.AddAsync(notice, ct);
            await notices.SaveChangesAsync(ct);
            await audit.LogAsync("copyright.notice.received", "CopyrightNotice", id.ToString(),
                newValue: new { notice.QuizId, notice.ContentUrl }, ct: ct);

            // No acknowledgement email: the form takes any address, and an automatic mail to it is a
            // way to make us send mail to strangers. The reference on screen is the receipt; the
            // decision, made by a person, is the first email.
            return new CopyrightNoticeReceiptDTO { Reference = ReferenceOf(id) };
        }

        public Task<int> CountOpenAsync(CancellationToken ct = default) => notices.CountOpenAsync(ct);

        public async Task<List<CopyrightNoticeDTO>> ListAsync(CopyrightNoticeStatus status, CancellationToken ct = default)
        {
            var rows = await notices.ListAsync(status, status == CopyrightNoticeStatus.Open ? 100 : 50, ct);

            var media = new Dictionary<int, List<NoticeMediaCandidate>>();
            var titles = new Dictionary<int, string?>();
            foreach (var quizId in rows.Select(n => n.QuizId).OfType<int>().Distinct())
            {
                titles[quizId] = await notices.GetQuizTitleAsync(quizId, ct);
                if (status == CopyrightNoticeStatus.Open) media[quizId] = await notices.ListQuizMediaAsync(quizId, ct);
            }

            var authorIds = media.Values.SelectMany(m => m.Select(x => x.AuthorId))
                .Concat(rows.Select(n => n.AuthorId).OfType<Guid>()).Distinct().ToList();
            var names = await moderationRepo.GetUsernamesAsync(authorIds, ct);
            var removals = await notices.CountRemovedAgainstAsync(authorIds, ct);

            return rows.Select(n => new CopyrightNoticeDTO
            {
                Id = n.Id,
                Reference = ReferenceOf(n.Id),
                ReceivedAt = n.ReceivedAt,
                ClaimantName = n.ClaimantName,
                ClaimantEmail = n.ClaimantEmail,
                OnBehalfOf = n.OnBehalfOf,
                Work = n.Work,
                ContentUrl = n.ContentUrl,
                Details = n.Details,
                Signature = n.Signature,
                QuizId = n.QuizId,
                QuizTitle = n.QuizId is int z ? titles.GetValueOrDefault(z) : null,
                Status = n.Status.ToString(),
                Outcome = n.Outcome?.ToString(),
                QuestionId = n.QuestionId,
                Author = n.AuthorId is Guid a ? names.GetValueOrDefault(a) : null,
                ResolutionNote = n.ResolutionNote,
                ResolvedAt = n.ResolvedAt,
                Media = n.QuizId is int q && media.TryGetValue(q, out var items)
                    ? items.Select(m => ToDto(m, names, removals)).ToList()
                    : new(),
            }).ToList();
        }

        public async Task ResolveAsync(Guid moderatorId, Guid noticeId, ResolveCopyrightNoticeCM cm, CancellationToken ct = default)
        {
            if (!Enum.TryParse<CopyrightNoticeOutcome>(cm.Outcome, true, out var outcome) || !Enum.IsDefined(outcome))
                throw new AppValidationException("Decide Removed or Rejected.");
            var note = string.IsNullOrWhiteSpace(cm.Note) ? null : cm.Note.Trim();
            if (note is { Length: > CopyrightNotice.MaxNoteLength })
                throw new AppValidationException($"Keep the note under {CopyrightNotice.MaxNoteLength} characters.");

            var notice = await notices.GetAsync(noticeId, ct) ?? throw new NotFoundException("Notice not found.");
            if (notice.Status == CopyrightNoticeStatus.Resolved)
                throw new ConflictException("This notice has already been decided.");

            var now = clock.GetUtcNow().UtcDateTime;
            var reference = ReferenceOf(notice.Id);

            if (outcome == CopyrightNoticeOutcome.Rejected)
            {
                if (note is null)
                    throw new AppValidationException("Say why nothing was removed — the person who sent it is told.");
                Close(notice, outcome, note, moderatorId, now);
                await notices.SaveChangesAsync(ct);
                await audit.LogAsync("moderation.copyright.rejected", "CopyrightNotice", notice.Id.ToString(),
                    newValue: new { note }, userId: moderatorId, ct: ct);
                await ReplyAsync(notice, $"Your copyright notice {reference}: nothing was removed",
                [
                    $"We reviewed your notice about {notice.ContentUrl} and haven't removed anything.",
                    note,
                    "If you can add what was missing, send a new notice from the copyright page.",
                ], ct);
                return;
            }

            // What comes down: a question's media, or the linked quiz's cover.
            NoticeMediaCandidate target;
            if (cm.Cover)
            {
                if (notice.QuizId is not int quizId)
                    throw new AppValidationException("This notice doesn't link a quiz, so there is no cover to remove.");
                target = (await notices.ListQuizMediaAsync(quizId, ct)).FirstOrDefault(m => m.IsCover)
                    ?? throw new AppValidationException("That quiz has no cover to remove.");
            }
            else if (cm.QuestionId is int questionId)
            {
                target = await notices.GetQuestionMediaAsync(questionId, ct)
                    ?? throw new AppValidationException("That question has no media to remove.");
            }
            else throw new AppValidationException("Choose the question (or the cover) whose media to remove.");

            await moderation.RemoveMediaAsync(moderatorId, target.AssetId, ct);
            if (cm.HoldQuiz)
            {
                var quizIds = target.QuestionId is int q
                    ? (await moderationRepo.GetQuizzesWithLiveQuestionAsync(q, ct)).Select(z => z.Id).ToList()
                    : new List<int> { notice.QuizId!.Value };
                foreach (var quizId in quizIds) await moderation.SetQuizHeldAsync(moderatorId, quizId, true, ct);
            }

            Close(notice, outcome, note, moderatorId, now);
            notice.QuestionId = target.QuestionId;
            notice.AuthorId = target.AuthorId;
            notice.RemovedAssetId = target.AssetId;
            await notices.SaveChangesAsync(ct);
            await audit.LogAsync("moderation.copyright.removed", "CopyrightNotice", notice.Id.ToString(),
                newValue: new { target.QuestionId, cover = target.IsCover, target.AssetId, cm.HoldQuiz, note },
                userId: moderatorId, ct: ct);

            var what = target.IsCover ? "cover image" : target.MediaType switch
            {
                Models.QuestionMediaType.Video => "video",
                Models.QuestionMediaType.Audio => "audio clip",
                _ => "image",
            };
            var where = target.IsCover ? $"your quiz \"{ContentReportService.Shorten(target.Title)}\""
                : $"your question \"{ContentReportService.Shorten(target.Title)}\"";
            await notifications.CreateAsync(target.AuthorId, "report", "Media removed after a copyright notice",
                $"The {what} in {where} was removed because its copyright owner told us it was used without permission."
                + (note is null ? "" : $" {note}")
                + $" Only upload what you made or have the right to use — repeated notices can close an account. {CopyrightPage()}",
                ct);

            await ReplyAsync(notice, $"Your copyright notice {reference}: the material was removed",
            [
                $"Thank you for your notice about {notice.ContentUrl}. We have removed the material you reported, " +
                "and the same file can't be uploaded to Oxygen Quiz again.",
                .. note is null ? Array.Empty<string>() : new[] { note },
            ], ct);
        }

        private static void Close(CopyrightNotice n, CopyrightNoticeOutcome outcome, string? note, Guid moderatorId, DateTime now)
        {
            n.Status = CopyrightNoticeStatus.Resolved;
            n.Outcome = outcome;
            n.ResolutionNote = note;
            n.ResolvedById = moderatorId;
            n.ResolvedAt = now;
        }

        private string CopyrightPage() => AppLinks.FrontendBaseUrl(configuration).TrimEnd('/') + "/copyright";

        /// <summary>The claimant's reply. A failed send doesn't undo the decision — it is logged.</summary>
        private async Task ReplyAsync(CopyrightNotice notice, string subject, IReadOnlyList<string> paragraphs, CancellationToken ct)
        {
            var (html, text) = EmailTemplates.Message(notice.ClaimantName, subject, paragraphs,
                $"Reference {ReferenceOf(notice.Id)}. Copyright policy: {CopyrightPage()}");
            try { await email.SendAsync(notice.ClaimantEmail, subject, html, text, ct); }
            catch (Exception ex) { logger.LogError(ex, "Could not email the outcome of copyright notice {NoticeId}", notice.Id); }
        }

        private async Task<int?> QuizIdFromAsync(Uri uri, CancellationToken ct)
        {
            var path = uri.AbsolutePath;
            var m = QuizPath.Match(path);
            if (m.Success && int.TryParse(m.Groups[1].Value, out var id)) return id;
            var s = SharePath.Match(path);
            return s.Success ? await notices.GetQuizIdByShareTokenAsync(s.Groups[1].Value, ct) : null;
        }

        private static NoticeMediaDTO ToDto(NoticeMediaCandidate m, IReadOnlyDictionary<Guid, string> names, IReadOnlyDictionary<Guid, int> removals) => new()
        {
            QuestionId = m.QuestionId,
            IsCover = m.IsCover,
            Title = m.Title,
            AssetId = m.AssetId,
            MediaUrl = m.MediaUrl,
            StopFrameUrl = m.StopFrameUrl,
            MediaType = m.MediaType.ToString(),
            AuthorId = m.AuthorId,
            Author = names.GetValueOrDefault(m.AuthorId) ?? "",
            AuthorRemovals = removals.GetValueOrDefault(m.AuthorId),
        };

        private static string Required(string? value, string what, int max)
        {
            var v = value?.Trim();
            if (string.IsNullOrEmpty(v)) throw new AppValidationException($"Add {what}.");
            if (v.Length > max) throw new AppValidationException($"Keep {what} under {max} characters.");
            return v;
        }

        private static string? Optional(string? value, string what, int max)
        {
            var v = value?.Trim();
            if (string.IsNullOrEmpty(v)) return null;
            if (v.Length > max) throw new AppValidationException($"Keep {what} under {max} characters.");
            return v;
        }

        private static bool IsEmail(string value)
        {
            try { return new MailAddress(value).Address == value && value.Contains('.', StringComparison.Ordinal); }
            catch (FormatException) { return false; }
        }
    }
}
