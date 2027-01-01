using Microsoft.EntityFrameworkCore;
using QuizAPI.Data;
using QuizAPI.DTOs.Friends;
using QuizAPI.Exceptions;
using QuizAPI.Models.Friends;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services;

namespace QuizAPI.Repositories
{
    public class FriendRepository : IFriendRepository
    {
        private readonly ApplicationDbContext _context;

        public FriendRepository(ApplicationDbContext context) => _context = context;

        // ponytail: every list whole, in one answer. Page the friends list when someone has hundreds.
        public async Task<FriendsOverviewDTO> GetOverviewAsync(Guid userId, CancellationToken ct = default)
        {
            // context.Users carries the !IsDeleted filter, which is what drops closed accounts here.
            var pairs = await (
                from f in _context.Friendships.AsNoTracking()
                where f.UserAId == userId || f.UserBId == userId
                join u in _context.Users on (f.UserAId == userId ? f.UserBId : f.UserAId) equals u.Id
                orderby u.Username
                select new
                {
                    Mine = f.RequestedById == userId,
                    Accepted = f.AcceptedAt != null,
                    User = new FriendUserDTO
                    {
                        UserId = u.Id,
                        Username = u.Username,
                        ProfileImageUrl = u.ProfileImageUrl,
                        Since = f.AcceptedAt ?? f.CreatedAt,
                    },
                }).ToListAsync(ct);

            var blocked = await (
                from b in _context.UserBlocks.AsNoTracking()
                where b.BlockerId == userId
                join u in _context.Users on b.BlockedId equals u.Id
                orderby u.Username
                select new FriendUserDTO
                {
                    UserId = u.Id,
                    Username = u.Username,
                    ProfileImageUrl = u.ProfileImageUrl,
                    Since = b.CreatedAt,
                }).ToListAsync(ct);

            return new FriendsOverviewDTO
            {
                Friends = pairs.Where(p => p.Accepted).Select(p => p.User).ToList(),
                Received = pairs.Where(p => !p.Accepted && !p.Mine).Select(p => p.User).ToList(),
                Sent = pairs.Where(p => !p.Accepted && p.Mine).Select(p => p.User).ToList(),
                Blocked = blocked,
            };
        }

        // ponytail: reads the name of every account about as long. pg_trgm with an index when that is tens of thousands.
        public Task<List<NameCandidate>> FindByNameAsync(Guid userId, string name, CancellationToken ct = default) => (
            from u in _context.Users.AsNoTracking()
            where u.Id != userId && u.Id != GuestAccount.Id
                && !_context.UserBlocks.Any(b => b.BlockerId == u.Id && b.BlockedId == userId)
                && (u.ImmutableName == name || u.Username.ToLower().StartsWith(name)
                    || (u.Username.Length >= name.Length - 2 && u.Username.Length <= name.Length + 2))
            select new NameCandidate(u.Id, u.Username, u.ImmutableName, u.ProfileImageUrl)).ToListAsync(ct);

        public Task<Friendship?> FindAsync(Guid one, Guid other, CancellationToken ct = default)
        {
            var (a, b) = Friendship.Key(one, other);
            return _context.Friendships.FirstOrDefaultAsync(f => f.UserAId == a && f.UserBId == b, ct);
        }

        public Task<UserBlock?> FindBlockAsync(Guid blockerId, Guid blockedId, CancellationToken ct = default) =>
            _context.UserBlocks.FirstOrDefaultAsync(b => b.BlockerId == blockerId && b.BlockedId == blockedId, ct);

        public void Add(Friendship friendship) => _context.Friendships.Add(friendship);
        public void Remove(Friendship friendship) => _context.Friendships.Remove(friendship);
        public void AddBlock(UserBlock block) => _context.UserBlocks.Add(block);
        public void RemoveBlock(UserBlock block) => _context.UserBlocks.Remove(block);

        public async Task SaveChangesAsync(CancellationToken ct = default)
        {
            try
            {
                await _context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException) // both asked at the same moment, or one cancelled as the other accepted
            {
                throw new ConflictException("That just changed. Please try again.");
            }
        }
    }
}
