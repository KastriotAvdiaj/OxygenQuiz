using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuizAPI.DTOs.Friends;
using QuizAPI.Middleware;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Friends;

namespace QuizAPI.Controllers.Friends
{
    /// <summary>
    /// The caller's friends (docs/auth/friends.md). Every route acts as the signed-in account; the
    /// id in a path is always the OTHER person.
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/friends")]
    public class FriendsController(IFriendService service, ICurrentUserService current) : ControllerBase
    {
        private Guid UserId => current.UserId ?? throw new InvalidOperationException("User ID not found or invalid");

        /// <summary>Friends (and who is online), requests both ways, and who the caller has blocked.</summary>
        [HttpGet]
        public async Task<ActionResult<FriendsOverviewDTO>> Get(CancellationToken ct) =>
            Ok(await service.GetOverviewAsync(UserId, ct));

        /// <summary>A friend's profile: who they are and how they play. 404 for anyone else.</summary>
        [HttpGet("{userId:guid}/profile")]
        public async Task<ActionResult<FriendProfileDTO>> Profile(Guid userId, CancellationToken ct) =>
            Ok(await service.GetProfileAsync(UserId, userId, ct));

        /// <summary>People by that username, or one close to it. At most five.</summary>
        [HttpGet("search")]
        [EnableRateLimiting(RateLimitingExtensions.FriendSearchPolicy)]
        public async Task<ActionResult<IReadOnlyList<FoundUserDTO>>> Search([FromQuery] string? name, CancellationToken ct) =>
            Ok(await service.SearchAsync(UserId, name, ct));

        /// <summary>Ask someone. Accepts instead when they had already asked.</summary>
        [HttpPost("requests")]
        [EnableRateLimiting(RateLimitingExtensions.FriendRequestPolicy)]
        public async Task<ActionResult<FriendRequestResultDTO>> Send([FromBody] SendFriendRequestDTO dto, CancellationToken ct) =>
            Ok(await service.RequestAsync(UserId, dto, ct));

        [HttpPost("requests/{userId:guid}/accept")]
        public async Task<IActionResult> Accept(Guid userId, CancellationToken ct)
        {
            await service.AcceptAsync(UserId, userId, ct);
            return NoContent();
        }

        /// <summary>Decline their request, cancel yours, or stop being friends.</summary>
        [HttpDelete("{userId:guid}")]
        public async Task<IActionResult> Remove(Guid userId, CancellationToken ct)
        {
            await service.RemoveAsync(UserId, userId, ct);
            return NoContent();
        }

        /// <summary>Invite an online friend to the lobby the caller is in.</summary>
        [HttpPost("{userId:guid}/lobby-invite")]
        [EnableRateLimiting(RateLimitingExtensions.LobbyInvitePolicy)]
        public async Task<IActionResult> InviteToLobby(Guid userId, [FromBody] LobbyInviteDTO dto, CancellationToken ct)
        {
            await service.InviteToLobbyAsync(UserId, userId, dto.RoomCode, ct);
            return NoContent();
        }

        [HttpPut("blocks/{userId:guid}")]
        public async Task<IActionResult> Block(Guid userId, CancellationToken ct)
        {
            await service.BlockAsync(UserId, userId, ct);
            return NoContent();
        }

        [HttpDelete("blocks/{userId:guid}")]
        public async Task<IActionResult> Unblock(Guid userId, CancellationToken ct)
        {
            await service.UnblockAsync(UserId, userId, ct);
            return NoContent();
        }
    }
}
