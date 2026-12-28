using QuizAPI.Data;
using QuizAPI.DTOs.Authentication;
using QuizAPI.Exceptions;
using QuizAPI.ManyToManyTables;
using QuizAPI.Mapping;
using QuizAPI.Models;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services.AccountClosure;
using QuizAPI.Services.Audit;
using QuizAPI.Services.Roles;
using QuizAPI.Services.Email;
using QuizAPI.Services.Invitations;
using QuizAPI.Services.Password;
using QuizAPI.Controllers.Notifications.Services;
using QuizAPI.Services.AuthenticationService.External;
using Microsoft.Extensions.Configuration;

namespace QuizAPI.Services.AuthenticationService;

public class AuthenticationService(
    IUserRepository userRepository,
    IRoleRepository roleRepository,
    IRefreshTokenRepository refreshTokenRepository,
    IEmailVerificationTokenRepository emailVerificationTokenRepository,
    IPasswordResetTokenRepository passwordResetTokenRepository,
    IInviteCodeRepository inviteCodeRepository,
    IInviteCodeGenerator inviteCodeGenerator,
    IExternalLoginRepository externalLoginRepository,
    IEnumerable<IExternalIdentityVerifier> externalIdentityVerifiers,
    ITokenService tokenService,
    IAuditService auditService,
    INotificationService notificationService,
    IEmailSender emailSender,
    IBreachedPasswordChecker breachedPasswordChecker,
    ApplicationDbContext dbContext,
    IAccountClosureService accountClosure,
    IConfiguration configuration) : IAuthenticationService
{
    private const string DefaultRoleName = RoleRules.DefaultRole;

    /// <summary>
    /// The only thing signup says about an address it won't accept, on both signup paths. It covers
    /// a live account and one inside its closure grace period without distinguishing them, so the
    /// endpoint stays a single bit; the second sentence is the way back for the person it belongs
    /// to, and costs nothing to show the person who mistyped a stranger's address.
    /// </summary>
    private const string EmailInUseMessage =
        "Email is already in use. If this is your account, log in to recover it.";

    private readonly IUserRepository _userRepository = userRepository;
    private readonly IRoleRepository _roleRepository = roleRepository;
    private readonly IRefreshTokenRepository _refreshTokenRepository = refreshTokenRepository;
    private readonly IEmailVerificationTokenRepository _emailVerificationTokenRepository = emailVerificationTokenRepository;
    private readonly IPasswordResetTokenRepository _passwordResetTokenRepository = passwordResetTokenRepository;
    private readonly IInviteCodeRepository _inviteCodeRepository = inviteCodeRepository;
    private readonly IInviteCodeGenerator _inviteCodeGenerator = inviteCodeGenerator;
    private readonly IExternalLoginRepository _externalLoginRepository = externalLoginRepository;
    private readonly IEnumerable<IExternalIdentityVerifier> _externalIdentityVerifiers = externalIdentityVerifiers;
    private readonly ITokenService _tokenService = tokenService;
    private readonly IAuditService _auditService = auditService;
    private readonly INotificationService _notificationService = notificationService;
    private readonly IEmailSender _emailSender = emailSender;
    private readonly IBreachedPasswordChecker _breachedPasswordChecker = breachedPasswordChecker;
    private readonly ApplicationDbContext _dbContext = dbContext;
    private readonly IAccountClosureService _accountClosure = accountClosure;
    private readonly IConfiguration _configuration = configuration;

    public async Task<AuthResult> SignupAsync(SignupDTO dto, CancellationToken ct = default)
    {
        var immutableName = dto.Username.ToLowerInvariant();

        // Invite-code gate (only when the flag is on — see docs/auth/invite-code-system-plan.md).
        // Validate early for fast, friendly rejection before any writes; the code is only
        // *consumed* after the user row is created (below), in the same transaction, so a failed
        // signup never burns a code.
        var requireInviteCode = _configuration.GetValue<bool>("Signup:RequireInviteCode");
        var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
        string? inviteCodeHash = null;
        InviteCode? redeemedCode = null;
        if (requireInviteCode)
        {
            if (string.IsNullOrWhiteSpace(dto.InviteCode))
                throw new AppValidationException("An invite code is required.");

            inviteCodeHash = _inviteCodeGenerator.Hash(dto.InviteCode);
            redeemedCode = await _inviteCodeRepository.GetRedeemableByHashAsync(inviteCodeHash, ct)
                ?? throw new AppValidationException("Invalid or already-used invite code.");

            // A code issued to one address may only be spent by that address. Said plainly rather
            // than folded into "invalid code": the holder is the intended recipient using the wrong
            // email, and telling them so is the difference between a fixable mistake and a dead end.
            // The binding is re-checked inside the atomic consume below, which is the authority.
            EnsureInviteCodeEmailMatches(redeemedCode, normalizedEmail);
        }

        // Breached-password screening. After the invite gate and before the uniqueness queries
        // that follow, so a request that was going to be rejected for a cheaper reason never pays
        // for a network round trip. Fails open — see IBreachedPasswordChecker.
        await GuardAgainstBreachedPasswordAsync(dto.Password, ct);

        // One message for two cases — the address is live, or it belongs to an account inside its
        // closure grace period. Saying which would turn signup into an "is X leaving?" oracle for
        // any address; the recovery hint is safe precisely because it is shown for both.
        if (await _userRepository.EmailExistsAsync(dto.Email, ct))
            throw new ConflictException(EmailInUseMessage);

        if (await _userRepository.UsernameExistsAsync(immutableName, ct))
            throw new ConflictException("Username is already taken.");

        var defaultRole = await _roleRepository.GetByNameAsync(DefaultRoleName, ct)
            ?? throw new InvalidOperationException(
                $"Default role '{DefaultRoleName}' is missing. Seed it before allowing signups.");

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = dto.Email,
            Username = dto.Username,
            ImmutableName = immutableName,
            EmailConfirmed = false,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            DateRegistered = DateTime.UtcNow,
            LastLogin = DateTime.UtcNow,
            IsDeleted = false,
            ProfileImageUrl = string.Empty,
            UserRoles = BuildRolesForNewUser(defaultRole, redeemedCode)
        };

        // Wrap user creation + invite-code consumption in one transaction. If we lose the race for
        // the code (someone else spent it between the early check and now), TryConsumeAsync reports
        // 0 rows and we roll the new user back — so the cap is never exceeded and no half-state
        // (a user with no code spent) is persisted.
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);

        await _userRepository.AddAsync(user, ct);
        await _userRepository.SaveChangesAsync(ct);

        if (requireInviteCode)
        {
            var rows = await _inviteCodeRepository.TryConsumeAsync(
                inviteCodeHash!, user.Id, normalizedEmail, ct);
            if (rows != 1)
            {
                await transaction.RollbackAsync(ct);
                throw new AppValidationException("Invalid or already-used invite code.");
            }
        }

        await transaction.CommitAsync(ct);

        // Everything below is a post-commit side effect: a rolled-back signup must send no email,
        // create no notification, and write no audit row.

        // Send the email-confirmation link. Soft gate: the account is usable immediately, but the
        // UI nudges the user to confirm (see docs/auth/email-verification.md).
        await IssueAndSendVerificationEmailAsync(user, ct);

        // Welcome the new user with a persistent notification (waits in their bell until
        // they next load the app) and record the signup as a critical action.
        await _notificationService.CreateAsync(
            user.Id,
            "welcome",
            "Welcome to Oxygen Quiz!",
            $"Hi {user.Username}, your account is ready. Jump in and start a quiz.",
            ct);

        await _auditService.LogAsync(
            AuditActions.UserSignedUp, entity: "User", entityId: user.Id.ToString(), userId: user.Id, ct: ct);

        if (requireInviteCode)
            await LogInviteCodeRedeemedAsync(redeemedCode!, user.Id, ct);

        // Reload with the full role/permission graph: the in-memory entity above
        // only carries RoleIds, so user.ToDto() (which walks Role + RolePermissions)
        // would otherwise NPE / return no permissions.
        var created = await _userRepository.GetByIdAsync(user.Id, tracked: false, ct)
            ?? throw new InvalidOperationException("User not found immediately after creation.");

        var roleNames = created.UserRoles.Select(ur => ur.Role.Name!).ToArray();
        return await BuildAuthResultAsync(created, roleNames, ct);
    }

    /// <summary>
    /// Role set for a newly created account: always the default "User" role, plus whatever role the
    /// redeemed invite code granted. Additive on purpose — an account missing "User" would surprise
    /// every path that assumes every account holds it, and an Admin who is also a User is exactly
    /// what the admin Users table produces today.
    ///
    /// AssignedByUserId stays null: nobody granted this interactively. The InviteCodeRedeemed audit
    /// records which code did, and that code's own generation audit records which admin minted it.
    /// </summary>
    private static List<UserRole> BuildRolesForNewUser(Role defaultRole, InviteCode? redeemedCode)
    {
        var roles = new List<UserRole>
        {
            new() { RoleId = defaultRole.Id, AssignedAt = DateTime.UtcNow }
        };

        if (redeemedCode?.GrantedRoleId is { } grantedRoleId && grantedRoleId != defaultRole.Id)
            roles.Add(new UserRole { RoleId = grantedRoleId, AssignedAt = DateTime.UtcNow });

        return roles;
    }

    /// <summary>
    /// Rejects a signup whose email doesn't match the address a bound code was issued to. An
    /// unbound code (IntendedEmail null) matches anyone.
    /// </summary>
    private static void EnsureInviteCodeEmailMatches(InviteCode code, string normalizedEmail)
    {
        if (code.IntendedEmail is not null &&
            !string.Equals(code.IntendedEmail, normalizedEmail, StringComparison.OrdinalIgnoreCase))
            throw new AppValidationException(
                "This invite code was issued for a different email address.");
    }

    /// <summary>
    /// Audits a redemption against the code's <c>Id</c> — not its hash, which is what this used to
    /// record and which no other invite audit uses, so a redemption couldn't be joined to the row
    /// it spent. The granted role rides along because an elevated grant that arrived this way never
    /// passes through UserRolesChanged, and would otherwise appear nowhere in the audit trail.
    /// </summary>
    private Task LogInviteCodeRedeemedAsync(InviteCode code, Guid userId, CancellationToken ct) =>
        _auditService.LogAsync(
            AuditActions.InviteCodeRedeemed, entity: "InviteCode", entityId: code.Id.ToString(),
            newValue: new { grantedRole = code.GrantedRole?.Name },
            userId: userId, ct: ct);

    public async Task<bool> IsInviteCodeRedeemableAsync(string? code, CancellationToken ct = default)
    {
        // Blank never matches — short-circuit before hashing.
        if (string.IsNullOrWhiteSpace(code))
            return false;

        // Same Normalize+Hash path as generation and redemption, so a code that reads as valid
        // here is looked up exactly as it will be at submit.
        //
        // Deliberately blind to the email binding: this runs on the invite gate, the first screen,
        // before any address has been typed. A code bound to someone else's email therefore reads as
        // valid here and is rejected at submit with a message that says so. Taking an email here to
        // close that gap would turn a boolean into an "is X invited?" oracle, which is worse.
        var hash = _inviteCodeGenerator.Hash(code);
        var redeemable = await _inviteCodeRepository.GetRedeemableByHashAsync(hash, ct);
        return redeemable is not null;
    }

    public async Task<AuthResult> LoginAsync(LoginDTO dto, CancellationToken ct = default)
    {
        // Past the soft-delete filter on purpose: an account in its closure grace period is
        // soft-deleted, and signing in is how the person cancels it (docs/adr/0012-...). Which
        // kind of deleted row this is gets decided below, AFTER the password check.
        var user = await _userRepository.GetByEmailIncludingDeletedAsync(dto.Email, tracked: true, ct);

        // A null/empty hash means the account was created via Google/Microsoft and has no
        // password. It must fail BEFORE BCrypt.Verify (which throws on a malformed hash), and it
        // fails with the same generic message as a wrong password — a distinct one would let
        // anyone probe which emails are external-only accounts. The login page carries a static
        // hint pointing such users at the provider buttons instead.
        if (user is null ||
            string.IsNullOrEmpty(user.PasswordHash) ||
            !BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
        {
            await _auditService.LogAsync(
                AuditActions.LoginFailed, entity: "User", newValue: new { dto.Email }, ct: ct);
            throw new UnauthorizedException("Invalid credentials.");
        }

        var closureCancelled = await AdmitOrRejectDeletedAsync(user, ct);

        user.LastLogin = DateTime.UtcNow;
        await _userRepository.SaveChangesAsync(ct);

        var roleNames = user.UserRoles
            .Select(ur => ur.Role.Name!)
            .ToArray();

        await _auditService.LogAsync(
            AuditActions.UserLoggedIn, entity: "User", entityId: user.Id.ToString(), userId: user.Id, ct: ct);

        return await BuildAuthResultAsync(user, roleNames, ct, closureCancelled);
    }

    /// <summary>
    /// The one place that decides what a soft-deleted row means at sign-in. EVERY sign-in path must
    /// call it after it has proven the person is who they say they are — password, Google,
    /// Microsoft — because each one loads the user past the <c>!IsDeleted</c> filter and each one
    /// therefore inherits the same two-way decision.
    ///
    /// <para>Soft-deleted with no closure request = an ADMIN removed this account. That is a
    /// lockout and stays one: same generic message, so the widened lookup cannot be used to tell a
    /// removed account apart from a wrong password. Soft-deleted WITH a closure request is a person
    /// coming back inside the grace period, and signing in restores the account outright (ADR 0012)
    /// — the gentlest possible recovery, and it fails in the safe direction: the worst case is an
    /// account that was going to be scrubbed isn't, which the person can redo in two clicks.</para>
    ///
    /// <para>An anonymised account cannot reach the password path at all (its hash is null, so the
    /// BCrypt check already rejected it) — it is named anyway, because the external paths have no
    /// such accident to rely on, and because relying on it would be relying on a detail of a
    /// different method.</para>
    ///
    /// <para>CancelClosureAsync operates on the same scoped DbContext, so it un-deletes the very
    /// entity tracked by the caller. It returns false for the overwhelming majority of sign-ins,
    /// which have nothing pending.</para>
    /// </summary>
    /// <returns>
    /// True if this sign-in cancelled a pending closure, so the caller can say so in the response —
    /// otherwise the recovery is invisible to the person it happened to.
    /// </returns>
    private async Task<bool> AdmitOrRejectDeletedAsync(User user, CancellationToken ct)
    {
        if (user.AnonymisedAt is not null || (user.IsDeleted && user.DeletionRequestedAt is null))
        {
            await _auditService.LogAsync(
                AuditActions.LoginFailed, entity: "User", newValue: new { user.Email }, ct: ct);
            throw new UnauthorizedException("Invalid credentials.");
        }

        return await _accountClosure.CancelClosureAsync(user.Id, ct);
    }

    public async Task<ExternalLoginOutcome> ExternalLoginAsync(ExternalLoginDTO dto, CancellationToken ct = default)
    {
        var identity = await VerifyExternalTokenAsync(dto.Provider, dto.IdToken, ct);

        // 1. Known identity → plain login. Lookup is by (provider, sub) — the provider's
        //    permanent account id — never by email, which can change or be recycled.
        var existingLink = await _externalLoginRepository.GetByProviderSubjectAsync(
            identity.Provider, identity.SubjectId, ct);
        if (existingLink is not null)
        {
            // Tracked load: LastLogin is updated and saved inside BuildAuthResultAsync's save.
            //
            // Past the soft-delete filter for the same reason LoginAsync is: an account in its
            // closure grace period is soft-deleted, and signing in — by ANY method the person has —
            // is how they cancel it. The filtered GetByIdAsync returned null here, which turned a
            // returning Google user into "Invalid credentials" and made the account unrecoverable
            // for anyone who had never set a password.
            var linkedUser = await _userRepository.GetByIdIncludingDeletedAsync(
                    existingLink.UserId, tracked: true, ct)
                ?? throw new UnauthorizedException("Invalid credentials.");

            var linkedClosureCancelled = await AdmitOrRejectDeletedAsync(linkedUser, ct);

            linkedUser.LastLogin = DateTime.UtcNow;
            await _auditService.LogAsync(
                AuditActions.UserLoggedIn, entity: "User", entityId: linkedUser.Id.ToString(),
                newValue: new { identity.Provider }, userId: linkedUser.Id, ct: ct);

            var linkedRoles = linkedUser.UserRoles.Select(ur => ur.Role.Name!).ToArray();
            return ExternalLoginOutcome.LoggedIn(
                await BuildAuthResultAsync(linkedUser, linkedRoles, ct, linkedClosureCancelled));
        }

        // 2. First contact for this identity. If its email matches an existing account, link —
        //    but only when the PROVIDER vouches for the email. An unverified claim here would be
        //    an account-takeover vector: anyone can type someone else's address into a profile.
        if (identity.Email is not null)
        {
            // Widened like the branch above: a first Google sign-in by someone whose password
            // account is mid-closure has to find that account, or it falls through to signup and
            // silently creates a SECOND account on the same address.
            var emailOwner = await _userRepository.GetByEmailIncludingDeletedAsync(
                identity.Email, tracked: true, ct);
            if (emailOwner is not null)
            {
                if (!identity.EmailVerified)
                    throw new ConflictException(
                        "An account with this email already exists. Log in with your password to use it.");

                // Provider vouched for the address, so this is the owner: same two-way decision as
                // everywhere else — an admin-deleted account stays locked out, a closing one is
                // restored — before a link is written to it.
                var ownerClosureCancelled = await AdmitOrRejectDeletedAsync(emailOwner, ct);

                await _externalLoginRepository.AddAsync(new ExternalLogin
                {
                    UserId = emailOwner.Id,
                    Provider = identity.Provider,
                    ProviderSubjectId = identity.SubjectId,
                    Email = identity.Email,
                    CreatedAt = DateTime.UtcNow,
                }, ct);

                emailOwner.LastLogin = DateTime.UtcNow;
                await _auditService.LogAsync(
                    AuditActions.ExternalAccountLinked, entity: "User",
                    entityId: emailOwner.Id.ToString(), newValue: new { identity.Provider },
                    userId: emailOwner.Id, ct: ct);
                await _auditService.LogAsync(
                    AuditActions.UserLoggedIn, entity: "User", entityId: emailOwner.Id.ToString(),
                    newValue: new { identity.Provider }, userId: emailOwner.Id, ct: ct);

                var ownerRoles = emailOwner.UserRoles.Select(ur => ur.Role.Name!).ToArray();
                // The new link row and LastLogin are saved by BuildAuthResultAsync (shared context).
                return ExternalLoginOutcome.LoggedIn(
                    await BuildAuthResultAsync(emailOwner, ownerRoles, ct, ownerClosureCancelled));
            }
        }

        // 3. Nobody home → the client must complete signup (username + invite code while gated).
        //    The ticket pins the verified identity across that round-trip; no session yet.
        return ExternalLoginOutcome.NeedsSignup(new ExternalSignupRequiredDTO
        {
            SignupTicket = _tokenService.GenerateExternalSignupTicket(identity),
            Email = identity.Email,
            SuggestedUsername = SuggestUsername(identity),
        });
    }

    public async Task<AuthResult> ExternalSignupAsync(ExternalSignupDTO dto, CancellationToken ct = default)
    {
        var identity = _tokenService.ValidateExternalSignupTicket(dto.SignupTicket)
            ?? throw new UnauthorizedException("Your signup session has expired. Please try again.");

        var immutableName = dto.Username.ToLowerInvariant();

        // Invite-code gate — identical contract to password signup (validate early, consume
        // atomically inside the transaction below).
        var requireInviteCode = _configuration.GetValue<bool>("Signup:RequireInviteCode");
        string? inviteCodeHash = null;
        InviteCode? redeemedCode = null;
        if (requireInviteCode)
        {
            if (string.IsNullOrWhiteSpace(dto.InviteCode))
                throw new AppValidationException("An invite code is required.");

            inviteCodeHash = _inviteCodeGenerator.Hash(dto.InviteCode);
            redeemedCode = await _inviteCodeRepository.GetRedeemableByHashAsync(inviteCodeHash, ct)
                ?? throw new AppValidationException("Invalid or already-used invite code.");

            // The email-binding check waits until the identity is validated below: on this path the
            // address comes from the provider, not the form, so there is nothing to compare yet.
        }

        // Races since the ticket was minted (10-minute window): the identity may have been
        // linked by a double submit, or the email/username claimed by someone else.
        if (await _externalLoginRepository.GetByProviderSubjectAsync(
                identity.Provider, identity.SubjectId, ct) is not null)
            throw new ConflictException(
                "This external account is already connected to a user. Try signing in instead.");

        if (identity.Email is null)
            throw new AppValidationException(
                "Your provider account did not share an email address. Please sign up with the form instead.");

        var normalizedEmail = identity.Email.Trim().ToLowerInvariant();

        // Now that the provider-supplied address is known, apply the code's email binding.
        if (redeemedCode is not null)
            EnsureInviteCodeEmailMatches(redeemedCode, normalizedEmail);

        // Same message as password signup, and reachable for the same two reasons. Unlike the
        // login-or-link path above, this one can only be here with an UNVERIFIED provider email —
        // a verified one would have linked rather than reached signup.
        if (await _userRepository.EmailExistsAsync(identity.Email, ct))
            throw new ConflictException(EmailInUseMessage);

        if (await _userRepository.UsernameExistsAsync(immutableName, ct))
            throw new ConflictException("Username is already taken.");

        var defaultRole = await _roleRepository.GetByNameAsync(DefaultRoleName, ct)
            ?? throw new InvalidOperationException(
                $"Default role '{DefaultRoleName}' is missing. Seed it before allowing signups.");

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = identity.Email,
            Username = dto.Username,
            ImmutableName = immutableName,
            // Provider-verified email → nothing left to confirm; the verification flow is skipped
            // entirely (one of the UX wins of external signup).
            EmailConfirmed = identity.EmailVerified,
            PasswordHash = null, // external-only account; LoginAsync guards against this
            DateRegistered = DateTime.UtcNow,
            LastLogin = DateTime.UtcNow,
            IsDeleted = false,
            ProfileImageUrl = string.Empty,
            UserRoles = BuildRolesForNewUser(defaultRole, redeemedCode)
        };

        // Same transactional shape as SignupAsync: user + identity link + consumed invite code
        // commit together or not at all. Losing the invite race rolls everything back.
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);

        await _userRepository.AddAsync(user, ct);
        await _externalLoginRepository.AddAsync(new ExternalLogin
        {
            UserId = user.Id,
            Provider = identity.Provider,
            ProviderSubjectId = identity.SubjectId,
            Email = identity.Email,
            CreatedAt = DateTime.UtcNow,
        }, ct);
        await _userRepository.SaveChangesAsync(ct);

        if (requireInviteCode)
        {
            var rows = await _inviteCodeRepository.TryConsumeAsync(
                inviteCodeHash!, user.Id, normalizedEmail, ct);
            if (rows != 1)
            {
                await transaction.RollbackAsync(ct);
                throw new AppValidationException("Invalid or already-used invite code.");
            }
        }

        await transaction.CommitAsync(ct);

        // Post-commit side effects only — a rolled-back signup must leave no trace.
        if (!identity.EmailVerified)
            await IssueAndSendVerificationEmailAsync(user, ct);

        await _notificationService.CreateAsync(
            user.Id,
            "welcome",
            "Welcome to Oxygen Quiz!",
            $"Hi {user.Username}, your account is ready. Jump in and start a quiz.",
            ct);

        await _auditService.LogAsync(
            AuditActions.UserSignedUp, entity: "User", entityId: user.Id.ToString(),
            newValue: new { identity.Provider }, userId: user.Id, ct: ct);
        await _auditService.LogAsync(
            AuditActions.ExternalAccountLinked, entity: "User", entityId: user.Id.ToString(),
            newValue: new { identity.Provider }, userId: user.Id, ct: ct);

        if (requireInviteCode)
            await LogInviteCodeRedeemedAsync(redeemedCode!, user.Id, ct);

        // Reload with the full role/permission graph — same rationale as SignupAsync.
        var created = await _userRepository.GetByIdAsync(user.Id, tracked: false, ct)
            ?? throw new InvalidOperationException("User not found immediately after creation.");

        var roleNames = created.UserRoles.Select(ur => ur.Role.Name!).ToArray();
        return await BuildAuthResultAsync(created, roleNames, ct);
    }

    /// <summary>
    /// Resolves the verifier for a provider (must exist AND be enabled in config) and validates
    /// the ID token. A failed validation is audited like a failed password login.
    /// </summary>
    private async Task<ExternalIdentity> VerifyExternalTokenAsync(
        string provider, string idToken, CancellationToken ct)
    {
        var normalized = provider.Trim().ToLowerInvariant();

        var enabled = _configuration.GetValue<bool>($"Authentication:{Capitalize(normalized)}:Enabled");
        var verifier = _externalIdentityVerifiers.FirstOrDefault(v => v.Provider == normalized);
        if (verifier is null || !enabled)
            throw new AppValidationException("Unknown or disabled sign-in provider.");

        try
        {
            return await verifier.VerifyAsync(idToken, ct);
        }
        catch (UnauthorizedException)
        {
            await _auditService.LogAsync(
                AuditActions.LoginFailed, entity: "User", newValue: new { Provider = normalized }, ct: ct);
            throw;
        }
    }

    /// <summary>
    /// A friendly prefill for the username field, derived from the provider profile. Purely
    /// advisory: the form live-checks availability and the server enforces uniqueness on submit.
    /// </summary>
    private static string? SuggestUsername(ExternalIdentity identity)
    {
        var source = !string.IsNullOrWhiteSpace(identity.DisplayName)
            ? identity.DisplayName
            : identity.Email?.Split('@')[0];
        if (source is null) return null;

        var cleaned = new string(source.Where(char.IsLetterOrDigit).ToArray());
        if (cleaned.Length < 3) return null;
        return cleaned.Length > 50 ? cleaned[..50] : cleaned;
    }

    private static string Capitalize(string value) =>
        value.Length == 0 ? value : char.ToUpperInvariant(value[0]) + value[1..];

    public async Task<AuthResult> RefreshAsync(string rawRefreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
            throw new UnauthorizedException("Missing refresh token.");

        var hash = _tokenService.HashRefreshToken(rawRefreshToken);
        var stored = await _refreshTokenRepository.GetActiveByHashAsync(hash, ct)
            ?? throw new UnauthorizedException("Invalid or expired refresh token.");

        // Rotate: revoke the presented token before issuing a new one.
        stored.RevokedAt = DateTime.UtcNow;

        var user = await _userRepository.GetByIdAsync(stored.UserId, tracked: false, ct)
            ?? throw new UnauthorizedException("Invalid or expired refresh token.");

        var roleNames = user.UserRoles
            .Select(ur => ur.Role.Name!)
            .ToArray();

        return await BuildAuthResultAsync(user, roleNames, ct);
    }

    public async Task LogoutAsync(string? rawRefreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
            return;

        var hash = _tokenService.HashRefreshToken(rawRefreshToken);
        var stored = await _refreshTokenRepository.GetActiveByHashAsync(hash, ct);
        if (stored is not null)
        {
            stored.RevokedAt = DateTime.UtcNow;
            await _refreshTokenRepository.SaveChangesAsync(ct);
        }
    }

    /// <summary>
    /// Mints an access token, persists a fresh refresh token, and packages both with the user DTO.
    /// Any pending tracked changes (e.g. a rotated token's RevokedAt) are saved here in one round-trip.
    /// </summary>
    /// <param name="closureCancelled">
    /// Passed through to the response so the client can tell the person their closure was undone.
    /// Defaults to false for the paths where it cannot be true — signup, external signup, refresh —
    /// which is also why it sits after <paramref name="ct"/> rather than in the middle of the
    /// signature: those call sites stay untouched, and the only callers that pass it are the three
    /// sign-in paths that actually asked.
    /// </param>
    private async Task<AuthResult> BuildAuthResultAsync(
        User user, string[] roleNames, CancellationToken ct, bool closureCancelled = false)
    {
        var accessToken = _tokenService.GenerateToken(user, roleNames);
        var (rawRefresh, refreshHash, refreshExpiry) = _tokenService.GenerateRefreshToken();

        await _refreshTokenRepository.AddAsync(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = refreshHash,
            ExpiresAt = refreshExpiry,
            CreatedAt = DateTime.UtcNow
        }, ct);

        await _refreshTokenRepository.SaveChangesAsync(ct);

        return new AuthResult
        {
            Response = new AuthResponseDTO
            {
                Token = accessToken,
                User = user.ToDto(),
                ClosureCancelled = closureCancelled,
            },
            RawRefreshToken = rawRefresh,
            RefreshTokenExpiresAt = refreshExpiry
        };
    }

    public async Task VerifyEmailAsync(string rawToken, CancellationToken ct = default)
    {
        // 400 (not 401) on failure: this is an anonymous endpoint, and a 401 would trip the
        // frontend's silent-refresh interceptor.
        if (string.IsNullOrWhiteSpace(rawToken))
            throw new AppValidationException("Invalid or expired verification link.");

        var hash = _tokenService.HashToken(rawToken);
        var stored = await _emailVerificationTokenRepository.GetActiveByHashAsync(hash, ct)
            ?? throw new AppValidationException("Invalid or expired verification link.");

        stored.ConsumedAt = DateTime.UtcNow;

        var user = await _userRepository.GetByIdAsync(stored.UserId, tracked: true, ct)
            ?? throw new AppValidationException("Invalid or expired verification link.");

        user.EmailConfirmed = true;

        // The consumed token and the user flag are tracked on the same DbContext, so one save
        // persists both.
        await _userRepository.SaveChangesAsync(ct);

        await _auditService.LogAsync(
            AuditActions.UserEmailConfirmed, entity: "User", entityId: user.Id.ToString(),
            userId: user.Id, ct: ct);
    }

    public async Task ResendVerificationAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _userRepository.GetByIdAsync(userId, tracked: false, ct);
        if (user is null || user.EmailConfirmed)
            return; // already confirmed (or unknown) — nothing to do, and don't leak which

        await IssueAndSendVerificationEmailAsync(user, ct);
    }

    // Supersedes any outstanding token for the user, issues a fresh single-use token (hash stored,
    // raw value emailed), and sends the confirmation link. Shared by signup and resend.
    /// <summary>
    /// Issues a reset link, or quietly does nothing.
    ///
    /// <para><b>This method never reports failure, and that is the feature.</b> The endpoint
    /// answers 200 whether or not the address belongs to an account, because any other behaviour —
    /// a 404, a different message, even a measurably faster response — turns the form into an
    /// oracle for "does this person have an account here". The caller therefore cannot distinguish
    /// success from a typo, which is the accepted cost.</para>
    ///
    /// <para><b>Accounts with no password are included on purpose.</b> A Google-only user has
    /// <c>PasswordHash</c> null, and this lets them set one. Control of the inbox is the same
    /// evidence a reset normally rests on, and refusing would strand anyone who lost access to
    /// their Google account with no route back in. They end up with both sign-in methods; neither
    /// displaces the other. See docs/auth/password-reset.md.</para>
    /// </summary>
    public async Task RequestPasswordResetAsync(string email, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(email)) return;

        var user = await _userRepository.GetByEmailAsync(email.Trim(), tracked: false, ct);
        if (user is null) return;

        // Supersede any earlier link. Someone who clicks "forgot password" three times should not
        // leave three working keys to their account sitting in an inbox.
        await _passwordResetTokenRepository.InvalidateActiveForUserAsync(user.Id, ct);

        var (raw, hash, expiresAt) = _tokenService.GeneratePasswordResetToken();
        await _passwordResetTokenRepository.AddAsync(new PasswordResetToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = hash,
            ExpiresAt = expiresAt,
            CreatedAt = DateTime.UtcNow
        }, ct);
        await _passwordResetTokenRepository.SaveChangesAsync(ct);

        var link = $"{FrontendBaseUrl()}/reset-password?token={Uri.EscapeDataString(raw)}";
        var (html, text) = EmailTemplates.Tiles(
            recipientName: user.Username,
            preheader: "Your reset link is valid for one hour.",
            tiles: ["●", "●", "●", "?"],
            headline: "Forgot the answer?",
            intro: "Someone asked to reset the password on your Oxygen Quiz account. " +
                   "If that was you, choose a new one here.",
            buttonLabel: "Choose a new password",
            url: link,
            footer: "This link expires in 1 hour and can only be used once. If it wasn't you, " +
                    "ignore this email — your password has not changed.");

        await _emailSender.SendAsync(
            user.Email, "Reset your Oxygen Quiz password", html, text, ct);

        // Logged even though the endpoint is silent, so a burst against one account is visible
        // afterwards even though the requester was told nothing.
        await _auditService.LogAsync(
            AuditActions.PasswordResetRequested, entity: "User", entityId: user.Id.ToString(),
            userId: user.Id, ct: ct);
    }

    /// <summary>
    /// Redeems a reset link and sets the new password.
    /// </summary>
    /// <remarks>
    /// Three things happen besides the password change, and each is load-bearing:
    /// <list type="bullet">
    ///   <item><description><b>The token is consumed.</b> Single use — a link that stays valid
    ///     after it has worked is a link that still works when the email is later forwarded,
    ///     backed up or breached.</description></item>
    ///   <item><description><b>Every refresh token is revoked.</b> The likeliest reason for a
    ///     reset is that someone else has the old password. Leaving their sessions alive would
    ///     mean the reset locked out the owner and nobody else.</description></item>
    ///   <item><description><b>The email is marked confirmed.</b> Redeeming the link is proof of
    ///     inbox control, which is exactly what the verification flow asks for — so an unconfirmed
    ///     account that resets its password should not then be nagged to prove the same
    ///     thing.</description></item>
    /// </list>
    /// The failure message is identical for a malformed, unknown, expired and already-used token,
    /// so a caller cannot use it to learn which tokens once existed.
    /// </remarks>
    public async Task ResetPasswordAsync(string rawToken, string newPassword, CancellationToken ct = default)
    {
        // 400 (not 401) on failure, like VerifyEmailAsync: this is an anonymous endpoint and a 401
        // would trip the frontend's silent-refresh interceptor.
        if (string.IsNullOrWhiteSpace(rawToken))
            throw new AppValidationException("Invalid or expired reset link.");

        var hash = _tokenService.HashToken(rawToken);
        var stored = await _passwordResetTokenRepository.GetActiveByHashAsync(hash, ct)
            ?? throw new AppValidationException("Invalid or expired reset link.");

        stored.ConsumedAt = DateTime.UtcNow;

        var user = await _userRepository.GetByIdAsync(stored.UserId, tracked: true, ct)
            ?? throw new AppValidationException("Invalid or expired reset link.");

        // Screened here too, not only at signup: a reset is the other way a password gets onto an
        // account, and a policy that only guards the front door is not a policy.
        await GuardAgainstBreachedPasswordAsync(newPassword, ct);

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
        user.EmailConfirmed = true;

        await _refreshTokenRepository.RevokeAllForUserAsync(user.Id, ct);

        // The consumed token, the user changes and the revoked sessions are all tracked on the
        // same DbContext, so one save persists the lot — either it all lands or none of it does.
        await _userRepository.SaveChangesAsync(ct);

        await _auditService.LogAsync(
            AuditActions.PasswordReset, entity: "User", entityId: user.Id.ToString(),
            userId: user.Id, ct: ct);
    }

    /// <summary>
    /// Rejects a password that appears in the breached corpus.
    ///
    /// <para>The message names the reason without naming the source. "This password has appeared
    /// in a data breach" is what the user needs to act on; telling them we asked a third party
    /// invites the reasonable-but-wrong worry that we sent their password somewhere. We did not —
    /// see <see cref="PwnedPasswordsChecker"/> — but a signup form is the wrong place to explain
    /// k-anonymity.</para>
    /// </summary>
    private async Task GuardAgainstBreachedPasswordAsync(string password, CancellationToken ct)
    {
        if (await _breachedPasswordChecker.IsBreachedAsync(password, ct))
            throw new AppValidationException(
                "This password has appeared in a known data breach, so it is one attackers try " +
                "first. Please choose a different one.");
    }

    private async Task IssueAndSendVerificationEmailAsync(User user, CancellationToken ct)
    {
        await _emailVerificationTokenRepository.InvalidateActiveForUserAsync(user.Id, ct);

        var (raw, hash, expiresAt) = _tokenService.GenerateEmailVerificationToken();
        await _emailVerificationTokenRepository.AddAsync(new EmailVerificationToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = hash,
            ExpiresAt = expiresAt,
            CreatedAt = DateTime.UtcNow
        }, ct);
        await _emailVerificationTokenRepository.SaveChangesAsync(ct);

        var link = $"{FrontendBaseUrl()}/confirm-email?token={Uri.EscapeDataString(raw)}";
        var (html, text) = EmailTemplates.Question(
            preheader: "One click to confirm your address.",
            question: $"{user.Username}, is this your email?",
            lead: "Answer correctly to finish setting up your account.",
            yesLabel: "Yes, confirm my email",
            url: link,
            noText: "I never signed up. Then just ignore this email.",
            footer: "You have 24 hours to answer. After that the link expires.");

        await _emailSender.SendAsync(
            user.Email, "Confirm your Oxygen Quiz email", html, text, ct);
    }

    // The confirmation link points at the frontend. Shared with the closure reminder, which sends
    // the same kind of link from a background job — see AppLinks for the fallback chain.
    private string FrontendBaseUrl() => AppLinks.FrontendBaseUrl(_configuration);
}
