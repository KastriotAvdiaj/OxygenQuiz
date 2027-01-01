using Microsoft.AspNetCore.SignalR;
using QuizAPI.DTOs.Messages;
using QuizAPI.Exceptions;
using QuizAPI.Hubs;
using QuizAPI.Hubs.Clients;
using QuizAPI.Models;
using QuizAPI.MongoDB.Models;
using QuizAPI.Repositories.Interfaces;

namespace QuizAPI.Services.Messages
{
    /// <summary>Whether an account may use private messages: 16 and over, by the birth year it gave.</summary>
    public enum MessagingAge { Unknown, Allowed, TooYoung }

    public interface IMessageService
    {
        Task<MessagesOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default);
        Task<ConversationDTO> GetAsync(Guid userId, Guid otherId, string? before = null, CancellationToken ct = default);
        Task<MessageDTO> SendAsync(Guid userId, Guid otherId, string? text, CancellationToken ct = default);
        Task MarkReadAsync(Guid userId, Guid otherId, string? upTo, CancellationToken ct = default);
        Task TypingAsync(Guid userId, Guid otherId, CancellationToken ct = default);
        Task SetBirthYearAsync(Guid userId, int birthYear, CancellationToken ct = default);
    }

    /// <summary>
    /// Writing to a friend (docs/auth/messages.md). Only friends can write, and only at 16 or over;
    /// what was written before a friendship ended stays readable, or unfriending would hide a message
    /// from the person who wants to report it.
    /// </summary>
    public class MessageService(
        IMessageRepository messages, IFriendRepository friends, IUserRepository users,
        IHubContext<NotificationHub, INotificationClient> hub, TimeProvider clock)
        : IMessageService
    {
        public const int MinimumAge = 16;
        internal const int PageSize = 50;

        private DateTime Now => clock.GetUtcNow().UtcDateTime;

        /// <summary>
        /// A birth year alone leaves a year of doubt, and the doubt goes to the younger age: someone
        /// who turns 16 this year may still be 15 today, so they wait until January.
        /// </summary>
        internal MessagingAge AgeOf(User user) => user.BirthYear switch
        {
            null => MessagingAge.Unknown,
            { } year when Now.Year - year > MinimumAge => MessagingAge.Allowed,
            _ => MessagingAge.TooYoung,
        };

        public async Task<MessagesOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default)
        {
            var age = AgeOf(await MeAsync(userId, ct));
            var dto = new MessagesOverviewDTO { Age = age.ToString() };
            if (age == MessagingAge.TooYoung) return dto;

            var conversations = await messages.ListConversationsAsync(userId, ct);
            // Closed accounts are left out, as opening one is refused.
            var people = (await users.GetByIdsAsync(conversations.Select(c => c.OtherThan(userId)).ToList(), ct)).ToDictionary(u => u.Id);
            // Not asked yet: told that there is something, not what it says.
            var last = age == MessagingAge.Allowed
                ? (await messages.FindMessagesAsync(conversations.Select(c => c.LastMessageId), ct)).ToDictionary(m => m.Id)
                : [];
            // Only those with something new are counted, so a long list costs no more than what is waiting.
            var unread = (await Task.WhenAll(conversations.Where(c => c.IsUnreadBy(userId)).Select(async c =>
                (c.Id, Count: await messages.CountUnreadAsync(c.Id, c.ReadUpToBy(userId), ct))))).ToDictionary(u => u.Id, u => u.Count);
            dto.Conversations = conversations
                .Where(c => people.ContainsKey(c.OtherThan(userId)))
                .OrderByDescending(c => c.LastMessageAt)
                .Select(c =>
                {
                    var other = people[c.OtherThan(userId)];
                    return new ConversationSummaryDTO
                    {
                        UserId = other.Id, Username = other.Username, ProfileImageUrl = other.ProfileImageUrl,
                        Unread = unread.GetValueOrDefault(c.Id), LastAt = c.LastMessageAt,
                        Last = last.TryGetValue(c.LastMessageId, out var m) ? ToDto(m, userId) : null,
                    };
                }).ToList();
            return dto;
        }

        public async Task<ConversationDTO> GetAsync(Guid userId, Guid otherId, string? before = null, CancellationToken ct = default)
        {
            var age = AgeOf(await MeAsync(userId, ct));
            var (other, isFriend) = await OtherAsync(userId, otherId, ct);
            // Asked even of a friend: with the store down, this page says so instead of looking empty.
            var conversation = await messages.FindConversationAsync(userId, otherId, ct);
            if (!isFriend && conversation is null)
                throw new NotFoundException("You can only write to your friends.");

            var dto = new ConversationDTO
            {
                UserId = other.Id,
                Username = other.Username,
                ProfileImageUrl = other.ProfileImageUrl,
                Age = age.ToString(),
                ClosedBecause = !isFriend ? $"You and {other.Username} aren't friends any more."
                    : AgeOf(other) == MessagingAge.TooYoung ? CantReceive(other)
                    : null,
            };
            if (age != MessagingAge.Allowed || conversation is null) return dto;

            var page = await messages.ListMessagesAsync(conversation.Id, before, PageSize + 1, ct);
            dto.HasOlder = page.Count > PageSize;
            dto.Messages = page.Take(PageSize).Reverse().Select(m => ToDto(m, userId)).ToList();
            return dto;
        }

        public async Task<MessageDTO> SendAsync(Guid userId, Guid otherId, string? text, CancellationToken ct = default)
        {
            text = text?.Trim();
            if (string.IsNullOrEmpty(text))
                throw new AppValidationException("Write a message first.");
            if (text.Length > ChatMessage.MaxTextLength)
                throw new AppValidationException($"Keep it under {ChatMessage.MaxTextLength} characters.");

            var me = await MeAsync(userId, ct);
            var (other, isFriend) = await OtherAsync(userId, otherId, ct);
            if (!isFriend)
                throw new ConflictException("You can only write to your friends.");
            if (AgeOf(me) != MessagingAge.Allowed)
                throw new ForbiddenException($"Messages are for people aged {MinimumAge} and over.");
            // Not asked yet is fine: they are asked before they see it.
            if (AgeOf(other) == MessagingAge.TooYoung)
                throw new ConflictException(CantReceive(other));

            var message = new ChatMessage { SenderId = userId, Text = text, SentAt = Now };
            var before = await messages.AddAsync(userId, otherId, message, ct);

            await hub.Clients.User(otherId.ToString())
                .MessageReceived(userId, me.Username, first: before is null || !before.IsUnreadBy(otherId));
            return ToDto(message, userId);
        }

        public async Task MarkReadAsync(Guid userId, Guid otherId, string? upTo, CancellationToken ct = default)
        {
            if (AgeOf(await MeAsync(userId, ct)) != MessagingAge.Allowed) return;
            await messages.MarkReadAsync(userId, otherId, upTo ?? string.Empty, ct);
        }

        /// <summary>
        /// Tells a friend the caller is writing to them, when that message could be sent and they could
        /// read it. Otherwise nothing happens: it is a hint, and sending gives the reason.
        /// </summary>
        public async Task TypingAsync(Guid userId, Guid otherId, CancellationToken ct = default)
        {
            var (other, isFriend) = await OtherAsync(userId, otherId, ct);
            if (!isFriend || AgeOf(other) != MessagingAge.Allowed || AgeOf(await MeAsync(userId, ct)) != MessagingAge.Allowed)
                return;
            await hub.Clients.User(otherId.ToString()).FriendTyping(userId);
        }

        /// <summary>Once: whoever is told they are too young must not simply answer again.</summary>
        public async Task SetBirthYearAsync(Guid userId, int birthYear, CancellationToken ct = default)
        {
            if (birthYear < Now.Year - 120 || birthYear > Now.Year)
                throw new AppValidationException("Choose the year you were born.");
            var me = await MeAsync(userId, ct, tracked: true);
            if (me.BirthYear is not null)
                throw new ConflictException("You've already told us your birth year.");

            me.BirthYear = birthYear;
            // What friends wrote before we knew must not wait here for a birthday.
            if (AgeOf(me) == MessagingAge.TooYoung) await messages.DeleteAllOfAsync(userId, ct);
            await users.SaveChangesAsync(ct);
        }

        private async Task<User> MeAsync(Guid userId, CancellationToken ct, bool tracked = false) =>
            await users.GetByIdAsync(userId, tracked, ct) ?? throw new UnauthorizedException("Sign in first.");

        private async Task<(User Other, bool IsFriend)> OtherAsync(Guid userId, Guid otherId, CancellationToken ct)
        {
            var other = await users.GetByIdAsync(otherId, ct: ct)
                ?? throw new NotFoundException("That player no longer exists.");
            return (other, await friends.FindAsync(userId, otherId, ct) is { AcceptedAt: not null });
        }

        private static string CantReceive(User other) => $"{other.Username} can't get messages.";

        private static MessageDTO ToDto(ChatMessage m, Guid userId) =>
            new() { Id = m.Id, Mine = m.SenderId == userId, Text = m.Text, SentAt = m.SentAt };
    }
}
