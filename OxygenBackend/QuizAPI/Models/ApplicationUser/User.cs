using QuizAPI.ManyToManyTables;
using QuizAPI.Models.Quiz;

namespace QuizAPI.Models
{
    public class User
    {
        public Guid Id { get; set; }

        // Two names, one namespace (docs/adr/0043-one-namespace-for-names.md):
        //   ImmutableName — the lower-cased name chosen at signup, never changed afterwards. The
        //                   stable handle: chat identity, /Users/username/{name}, old mentions.
        //   Username      — the display name. Changeable (PUT /Users/me/username), rate-limited.
        // A name is unavailable to anyone else if it matches, case-insensitively, EITHER column of
        // any other counted account — so nobody can display the name someone else is known by.
        public string ImmutableName { get; set; }
        public string Username { get; set; }

        // When the display name was last changed; null if it never has been. Drives the rename
        // cooldown (AccountIdentityService.UsernameChangeCooldown).
        public DateTime? UsernameChangedAt { get; set; }

        public string Email { get; set; }

        // True once the user has proven they control their email via the confirmation link.
        // New signups start false; pre-existing accounts are backfilled to true by the
        // AddEmailVerification migration so they aren't retroactively nagged.
        public bool EmailConfirmed { get; set; }

        // Null for accounts created via an external provider (Google/Microsoft) that never set a
        // password. LoginAsync treats a null/empty hash as "invalid credentials" — it must never
        // reach BCrypt.Verify, which throws on a malformed stored hash.
        // See docs/auth/social-login-plan.md §2.5.
        public string? PasswordHash { get; set; }

        public DateTime DateRegistered { get; set; }

        public virtual ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();

        // Navigation property to the collection of QuizSession
        public ICollection<QuizSession> QuizSessions { get; set; }

        public Guid ConcurrencyStamp { get; set; }

        public bool IsDeleted { get; set; }

        // A system row the application depends on and must never destroy: the seeded root admin
        // (the account every SuperAdmin grant descends from) and the shared guest-play placeholder
        // that every guest session's required UserId points at. A protected account cannot be
        // deleted, cannot have its roles changed, and cannot close its own account.
        //
        // Set by DbSeeder and by nothing else — there is no endpoint, DTO or admin action that can
        // turn it on or off, which is what makes it a guarantee rather than a default.
        // See docs/adr/0011-system-accounts-are-protected-rows.md.
        public bool IsProtected { get; set; }

        // Self-service account closure (docs/adr/0012-...). Three states, read together:
        //
        //   both null                          → active
        //   DeletionRequestedAt set, IsDeleted → closure requested, grace period running.
        //                                        Recoverable: signing in cancels it.
        //   AnonymisedAt set                   → scrubbed. The row survives so every foreign key
        //                                        still resolves, but nobody is in it any more.
        //
        // IsDeleted stays exactly what it was — the flag the global query filter reads — rather
        // than growing a third meaning. Which is also how an ADMIN deletion stays distinguishable
        // from a closure: IsDeleted with no DeletionRequestedAt is an admin removing an account,
        // and that one is a lockout with no way back in (see AuthenticationService.LoginAsync).
        public DateTime? DeletionRequestedAt { get; set; }

        public DateTime? AnonymisedAt { get; set; }

        // When the "your account is about to be deleted" mail went out, and the reason it is a
        // column rather than a computed window: the reminder must be sent exactly once, and the
        // sweep that sends it runs hourly, so anything derived from the clock alone would send
        // again on every run inside the window. Cleared when a closure is cancelled, so someone who
        // comes back, leaves again and stays away still gets warned the second time.
        public DateTime? ClosureReminderSentAt { get; set; }

        public DateTime LastLogin { get; set; }


        public string? ProfileImageUrl { get; set; }

        // Asked once, before someone's first private message, and never shown to anyone; null until
        // then. It decides who may use messages (docs/auth/messages.md, "16 and over").
        public int? BirthYear { get; set; }

        // 1:1 per-user preferences (music, sound, theme, etc.)
        public UserSettings? Settings { get; set; }

        public User()
        {
            ConcurrencyStamp = Guid.NewGuid();
        }

    }
}
