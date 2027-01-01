using QuizAPI.DTOs.Friends;
using QuizAPI.Models.Friends;

namespace QuizAPI.Repositories.Interfaces
{
    /// <param name="ImmutableName">The name they signed up with, which still finds them after a rename.</param>
    public record NameCandidate(Guid UserId, string Username, string ImmutableName, string? ProfileImageUrl);

    /// <summary>
    /// Friendships and blocks. Every read is one account's own; the lists join live accounts, so
    /// someone whose account is closing or deleted is simply not in them.
    /// </summary>
    public interface IFriendRepository
    {
        Task<FriendsOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default);
        /// <summary>
        /// Accounts whose name could be meant by this lower-cased one: the same, starting with it, or about
        /// as long. Never the caller, the guest account, or anyone who blocked the caller.
        /// </summary>
        Task<List<NameCandidate>> FindByNameAsync(Guid userId, string name, CancellationToken ct = default);
        /// <summary>The pair's row, tracked, whichever of the two asked.</summary>
        Task<Friendship?> FindAsync(Guid one, Guid other, CancellationToken ct = default);
        Task<UserBlock?> FindBlockAsync(Guid blockerId, Guid blockedId, CancellationToken ct = default);
        void Add(Friendship friendship);
        void Remove(Friendship friendship);
        void AddBlock(UserBlock block);
        void RemoveBlock(UserBlock block);
        /// <summary>Saves; a row someone else wrote or removed in the meantime is a ConflictException.</summary>
        Task SaveChangesAsync(CancellationToken ct = default);
    }
}
