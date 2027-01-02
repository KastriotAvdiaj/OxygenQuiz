using System.Security.Claims;
using System.Text;
using Hangfire;
using Hangfire.PostgreSql;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using QuizAPI.Controllers.Questions.Services;
using QuizAPI.Controllers.Questions.Services.AnswerOptions;
using QuizAPI.Controllers.Questions.TestQuestions.Services;
using QuizAPI.Controllers.Quizzes.Services.AnswerGradingServices;
using QuizAPI.Controllers.Quizzes.Services.QuizServices;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.AbandonmentService;
using QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.UserAnswerService;
using QuizAPI.Data;
using QuizAPI.Middleware;
using QuizAPI.Repositories;
using QuizAPI.Services.Ai.CategoryPalette;
using QuizAPI.Repositories.Interfaces;
using QuizAPI.Services;
using QuizAPI.Services.AuthenticationService;
using QuizAPI.Services.CurrentUserService;
using QuizAPI.Services.Interfaces;
using QuizAPI.Services.Permissions;
using QuizAPI.Services.QuizSessionServices;


var builder = WebApplication.CreateBuilder(args);
var configuration = builder.Configuration;
var environment = builder.Environment;

// --- Database Context ---
builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(configuration.GetConnectionString("PostgresConnection")));

// --- MongoDB ---
// Messages between friends, and nothing else (docs/data/mongodb.md). It connects on first use, so
// the app starts and plays without it.
builder.Services.AddSingleton<IMessageRepository, MessageRepository>();

var allowedOrigins = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();

// --- CORS Configuration ---
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp", builder =>
    {
        builder.WithOrigins(allowedOrigins)
            .AllowAnyMethod()
            .AllowAnyHeader()
            .AllowCredentials()
            .WithExposedHeaders("Pagination");
    });
});

// --- Seeder Registration ---
builder.Services.AddScoped<QuizAPI.Services.DbSeeder>();

// --- Hangfire ---
builder.Services.AddHangfire(config =>
{
    config.UsePostgreSqlStorage(options =>
        options.UseNpgsqlConnection(configuration.GetConnectionString("PostgresConnection")));
});
builder.Services.AddHangfireServer();

//IMemoryCache
builder.Services.AddMemoryCache();

// --- Data Protection ---
// Persist the Data Protection key ring to a mounted volume (/app/keys) instead of the container's
// ephemeral filesystem. Without this, keys are regenerated every time the container is rebuilt,
// which invalidates anything they encrypt (antiforgery tokens, protected cookies). The /app/keys
// directory is created (owned by the app user) in the Dockerfile and mapped to a Docker volume.
builder.Services.AddDataProtection()
    .PersistKeysToFileSystem(new DirectoryInfo("/app/keys"))
    .SetApplicationName("OxygenQuiz");

// --- Service Registrations ---

// User related services and repositories
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IRoleRepository, RoleRepository>();
builder.Services.AddScoped<IRefreshTokenRepository, RefreshTokenRepository>();
builder.Services.AddScoped<IEmailVerificationTokenRepository, EmailVerificationTokenRepository>();
builder.Services.AddScoped<IPasswordResetTokenRepository, PasswordResetTokenRepository>();
builder.Services.AddScoped<IEmailChangeTokenRepository, EmailChangeTokenRepository>();
builder.Services.AddScoped<QuizAPI.Services.AccountIdentity.IAccountIdentityService,
    QuizAPI.Services.AccountIdentity.AccountIdentityService>();

// Breached-password screening (docs/auth/password-policy.md). Enabled by default; the switch
// exists for environments with no outbound network, where every signup would otherwise wait out
// the timeout before failing open. The local NotACommonPassword list runs either way, so turning
// this off weakens the policy rather than removing it.
if (configuration.GetValue("Auth:BreachedPasswordCheck:Enabled", true))
{
    builder.Services.AddHttpClient<QuizAPI.Services.Password.IBreachedPasswordChecker,
                                   QuizAPI.Services.Password.PwnedPasswordsChecker>(client =>
    {
        client.BaseAddress = new Uri("https://api.pwnedpasswords.com/");
        // Short and deliberate: this sits in the middle of a signup, and the check failing open is
        // a far better outcome than a user watching a spinner because a third party is slow.
        client.Timeout = TimeSpan.FromSeconds(
            configuration.GetValue("Auth:BreachedPasswordCheck:TimeoutSeconds", 3));
        client.DefaultRequestHeaders.UserAgent.ParseAdd("OxygenQuiz-PasswordCheck");
    });
}
else
{
    builder.Services.AddSingleton<QuizAPI.Services.Password.IBreachedPasswordChecker,
                                  QuizAPI.Services.Password.NullBreachedPasswordChecker>();
}
builder.Services.AddScoped<IInviteCodeRepository, InviteCodeRepository>();
builder.Services.AddScoped<IExternalLoginRepository, ExternalLoginRepository>();
builder.Services.AddScoped<IFileRepository, FileRepository>();
builder.Services.AddScoped<IAuditLogRepository, AuditLogRepository>();
builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
builder.Services.AddScoped<ITeacherAccessRequestRepository, TeacherAccessRequestRepository>();
builder.Services.AddScoped<IMatchRepository, MatchRepository>();
builder.Services.AddScoped<IFriendRepository, FriendRepository>();
builder.Services.AddSingleton<QuizAPI.Services.Friends.OnlineUsers>();
builder.Services.AddScoped<QuizAPI.Services.Friends.IFriendService, QuizAPI.Services.Friends.FriendService>();
builder.Services.AddScoped<IMessageReportRepository, MessageReportRepository>();
builder.Services.AddScoped<QuizAPI.Services.Messages.IMessageService, QuizAPI.Services.Messages.MessageService>();
builder.Services.AddScoped<QuizAPI.Services.Messages.IMessageReportService, QuizAPI.Services.Messages.MessageReportService>();
builder.Services.AddScoped<IClassRepository, ClassRepository>();
builder.Services.AddScoped<QuizAPI.Services.Classroom.IClassService, QuizAPI.Services.Classroom.ClassService>();
builder.Services.AddScoped<IHostedGameRepository, HostedGameRepository>();
builder.Services.AddScoped<QuizAPI.Services.Classroom.IHostedGameService, QuizAPI.Services.Classroom.HostedGameService>();
builder.Services.AddSingleton<QuizAPI.Services.Classroom.IHostedDisplayRegistry, QuizAPI.Services.Classroom.HostedDisplayRegistry>();
builder.Services.AddSingleton<QuizAPI.Services.Classroom.IHostedGameNotifier, QuizAPI.Hubs.HostedGameNotifier>();
builder.Services.AddScoped<QuizAPI.Services.Classroom.ITeacherAccessService, QuizAPI.Services.Classroom.TeacherAccessService>();
builder.Services.AddScoped<IQuestionRepository, QuestionRepository>();
builder.Services.AddScoped<IQuizRepository, QuizRepository>();
builder.Services.AddScoped<IQuestionCategoryRepository, QuestionCategoryRepository>();
builder.Services.AddScoped<IQuestionDifficultyRepository, QuestionDifficultyRepository>();
builder.Services.AddScoped<IQuestionLanguageRepository, QuestionLanguageRepository>();
builder.Services.AddScoped<ICategoryPaletteService, CategoryPaletteService>();
builder.Services.AddScoped<QuizAPI.Services.Ai.ScreenshotImport.IScreenshotImportService, QuizAPI.Services.Ai.ScreenshotImport.ScreenshotImportService>();

// Exception Handling services
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddProblemDetails();

// Permission service
builder.Services.AddScoped<IPermissionService, PermissionService>();

// Core Entity Services
builder.Services.AddScoped<IUserService, UserService>();
// Self-service account closure (docs/adr/0012-...). Scoped, and also resolved by the Hangfire
// sweeper below through its own scope.
builder.Services.Configure<QuizAPI.Services.AccountClosure.AccountClosureOptions>(
    configuration.GetSection(QuizAPI.Services.AccountClosure.AccountClosureOptions.SectionName));
builder.Services.AddScoped<QuizAPI.Services.AccountClosure.IAccountClosureService,
    QuizAPI.Services.AccountClosure.AccountClosureService>();
builder.Services.AddScoped<QuizAPI.Controllers.Users.Services.IAvatarService, QuizAPI.Controllers.Users.Services.AvatarService>();
// Associations rules: every tunable number of the format (scoring, Duel turn, endgame, board time),
// read from "Associations:Rules" — all optional, defaults in AssociationRules. Validated at startup
// so a bad value fails the boot, not the first game. See docs/quiz/associations.md.
builder.Services.AddOptions<QuizAPI.Services.Associations.AssociationRulesOptions>()
    .Bind(configuration.GetSection(QuizAPI.Services.Associations.AssociationRulesOptions.SectionName))
    .Validate(o => o.ToRules().Validate().Count == 0,
        "Associations:Rules is invalid — see AssociationRules.Validate for what each value must be.")
    .ValidateOnStart();
builder.Services.AddSingleton<QuizAPI.Services.Associations.IAssociationRulesProvider,
    QuizAPI.Services.Associations.ConfiguredAssociationRulesProvider>();
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.IAssociationBoardRepository,
    QuizAPI.Repositories.AssociationBoardRepository>();
builder.Services.AddScoped<QuizAPI.Services.Associations.IAssociationBoardService,
    QuizAPI.Services.Associations.AssociationBoardService>();
// Associations play (docs/quiz/associations.md, "Playing"). The clock is injected so the Solo
// deadline can be tested without waiting for it.
builder.Services.TryAddSingleton(TimeProvider.System);
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.IAssociationGameRepository,
    QuizAPI.Repositories.AssociationGameRepository>();
builder.Services.AddScoped<QuizAPI.Services.Associations.IAssociationPlayService,
    QuizAPI.Services.Associations.AssociationPlayService>();
// Profile play-stats (read-only aggregation — see docs/quiz/user-stats-history.md).
builder.Services.AddScoped<QuizAPI.Controllers.Users.Services.UserStatsService.IUserStatsService, QuizAPI.Controllers.Users.Services.UserStatsService.UserStatsService>();
builder.Services.AddScoped<IAuthenticationService, AuthenticationService>();
builder.Services.AddScoped<ITokenService, TokenService>();
// Invite-code signup gate (see docs/auth/invite-code-system-plan.md). Stateless CSPRNG helper → singleton.
builder.Services.AddSingleton<QuizAPI.Services.Invitations.IInviteCodeGenerator, QuizAPI.Services.Invitations.InviteCodeGenerator>();
builder.Services.AddScoped<QuizAPI.Services.Invitations.IInviteCodeService, QuizAPI.Services.Invitations.InviteCodeService>();
// External sign-in verifiers (Google/Microsoft — see docs/auth/social-login-plan.md).
// Singletons so each provider's OIDC metadata/JWKS cache is shared across requests.
builder.Services.AddSingleton<QuizAPI.Services.AuthenticationService.External.IExternalIdentityVerifier,
    QuizAPI.Services.AuthenticationService.External.GoogleIdentityVerifier>();
builder.Services.AddSingleton<QuizAPI.Services.AuthenticationService.External.IExternalIdentityVerifier,
    QuizAPI.Services.AuthenticationService.External.MicrosoftIdentityVerifier>();

// Fail fast on a half-configured provider: enabled without a client id can only produce
// confusing runtime 401s, so refuse to start instead — same convention as the Jwt:Key check.
foreach (var provider in new[] { "Google", "Microsoft" })
{
    if (configuration.GetValue<bool>($"Authentication:{provider}:Enabled") &&
        string.IsNullOrWhiteSpace(configuration[$"Authentication:{provider}:ClientId"]))
        throw new InvalidOperationException(
            $"Authentication:{provider}:Enabled is true but Authentication:{provider}:ClientId is not configured.");
}
// Transactional email (verification + password reset). Brevo when a key is configured, the dev
// logger otherwise — the same degrade-rather-than-crash shape as the AI resolver
// (docs/adr/0004-ai-misconfiguration-disables-the-feature.md). A missing key must not stop the
// app: email is not what the API is for. It IS logged loudly below, because a silently
// non-delivering mail path is the exact failure that went unnoticed for months
// (docs/deployment/known-issues.md).
builder.Services.Configure<QuizAPI.Services.Email.EmailOptions>(
    configuration.GetSection(QuizAPI.Services.Email.EmailOptions.SectionName));

var emailApiKey = configuration["Email:Brevo:ApiKey"];
var emailProviderConfigured = !string.IsNullOrWhiteSpace(emailApiKey);

if (emailProviderConfigured)
{
    builder.Services.AddHttpClient<QuizAPI.Services.Email.IEmailSender,
                                   QuizAPI.Services.Email.BrevoEmailSender>(client =>
    {
        client.BaseAddress = new Uri("https://api.brevo.com/");
        client.DefaultRequestHeaders.Add("api-key", emailApiKey);
        client.Timeout = TimeSpan.FromSeconds(
            configuration.GetValue("Email:Brevo:TimeoutSeconds", 10));
    });
}
else
{
    builder.Services.AddScoped<QuizAPI.Services.Email.IEmailSender,
                               QuizAPI.Services.Email.LoggingEmailSender>();
}
// The admin's email check, from whichever sender is configured — the same instance, so it tests
// the key, the client and the From address real email uses.
builder.Services.AddScoped<QuizAPI.Services.Email.IEmailDiagnostics>(sp =>
    (QuizAPI.Services.Email.IEmailDiagnostics)sp.GetRequiredService<QuizAPI.Services.Email.IEmailSender>());
builder.Services.AddScoped<IQuizService, QuizService>();
builder.Services.AddScoped<IQuestionService, QuestionService>();
builder.Services.AddScoped<ITestQuestionService, TestQuestionService>();
builder.Services.AddScoped<IAnswerOptionService, AnswerOptionService>();

// Session & Answer Services
builder.Services.AddScoped<IQuizSessionService, QuizSessionService>();
builder.Services.AddScoped<
    QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.SubmitAnswerService.ISubmitAnswerService,
    QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.SubmitAnswerService.SubmitAnswerService>();
builder.Services.AddScoped<IUserAnswerService, UserAnswerService>();
builder.Services.AddSingleton<IQuizSessionManager, InMemoryQuizSessionManager>();
// Drives the live multiplayer match loop (singleton: it owns running matches). See docs/plans/multiplayer-phase1.md.
builder.Services.AddSingleton<IMatchOrchestrator, MatchOrchestrator>();
// The Associations Duel: its own loop, the same lobby reset (docs/quiz/associations.md §10).
builder.Services.AddSingleton<IAssociationMatchOrchestrator, AssociationMatchOrchestrator>();

// Business Logic Services
builder.Services.AddScoped<IAnswerGradingService, AnswerGradingService>();
builder.Services.AddScoped<ISessionAbandonmentService, SessionAbandonmentService>();
// The schedule that runs it lives with every other recurring job, at the bottom of this file
// (`abandoned-session-sweep`). There was a second scheduler here — a SessionAbandonmentSweep
// BackgroundService, registered, doing the same sweep on its own timer — so every stale session
// was examined twice by two mechanisms with two different intervals. Harmless, because the sweep
// is idempotent, and exactly the kind of duplication that stops being harmless the moment one of
// them grows a rule the other doesn't have.
builder.Services.AddScoped<DashboardService>();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
builder.Services.AddScoped<QuizAPI.Services.SettingsService.ISettingsService, QuizAPI.Services.SettingsService.SettingsService>();

// Question and quiz media (docs/media/media-pipeline.md). Storage is chosen once at startup:
// Disk unless Media:Storage is R2. An incomplete R2 section fails here, at boot, not on the first
// upload.
builder.Services.Configure<QuizAPI.Services.Media.MediaOptions>(
    builder.Configuration.GetSection(QuizAPI.Services.Media.MediaOptions.Section));
if (string.Equals(builder.Configuration[$"{QuizAPI.Services.Media.MediaOptions.Section}:Storage"], "R2", StringComparison.OrdinalIgnoreCase))
    builder.Services.AddSingleton<QuizAPI.Services.Media.IMediaStorage, QuizAPI.Services.Media.R2MediaStorage>();
else
    builder.Services.AddSingleton<QuizAPI.Services.Media.IMediaStorage, QuizAPI.Services.Media.DiskMediaStorage>();
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.IMediaRepository, QuizAPI.Repositories.MediaRepository>();
builder.Services.AddScoped<QuizAPI.Services.Media.IMediaQuotaPolicy, QuizAPI.Services.Media.RoleMediaQuotaPolicy>();
builder.Services.AddScoped<QuizAPI.Services.Media.IMediaService, QuizAPI.Services.Media.MediaService>();
builder.Services.AddScoped<QuizAPI.Services.Media.IMediaAttachmentService, QuizAPI.Services.Media.MediaAttachmentService>();
builder.Services.AddScoped<QuizAPI.Services.Media.MediaSweeper>();

// Video questions' videos (docs/media/video-cuts.md): ffmpeg behind IVideoTools, cut by an
// in-process worker so a cut starts the moment the editor asks for it.
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.IVideoCutRepository, QuizAPI.Repositories.VideoCutRepository>();
builder.Services.AddSingleton<QuizAPI.Services.Media.IVideoTools, QuizAPI.Services.Media.FfmpegVideoTools>();
builder.Services.AddSingleton<QuizAPI.Services.Media.IVideoCutQueue, QuizAPI.Services.Media.VideoCutQueue>();
builder.Services.AddSingleton<QuizAPI.Services.Media.VideoCutRunner>();
builder.Services.AddScoped<QuizAPI.Services.Media.IVideoCutService, QuizAPI.Services.Media.VideoCutService>();
builder.Services.AddHostedService<QuizAPI.Services.Media.VideoCutWorker>();

// Outside image sources for the picker (docs/media/media-pipeline.md, "Outside sources"). Pexels is
// off until Media:Stock:PexelsApiKey is set, Pixabay until PixabayApiKey is; Wikimedia and NASA need no
// key. The order here is the order results are blended in. The download client follows no
// redirects: the import only ever fetches from the provider's own image host.
builder.Services.Configure<QuizAPI.Services.Media.Stock.StockImageOptions>(
    builder.Configuration.GetSection(QuizAPI.Services.Media.Stock.StockImageOptions.Section));
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.PexelsProvider>(QuizAPI.Services.Media.Stock.PexelsProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.PixabayProvider>(QuizAPI.Services.Media.Stock.Video.PixabayVideoProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.NasaProvider>(QuizAPI.Services.Media.Stock.Video.NasaVideoProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.WikimediaProvider>((sp, client) =>
    QuizAPI.Services.Media.Stock.WikimediaProvider.Configure(client,
        sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<QuizAPI.Services.Media.Stock.StockImageOptions>>().Value));
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.IStockImageProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.WikimediaProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.IStockImageProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.PixabayProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.IStockImageProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.PexelsProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.IStockImageProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.NasaProvider>());
builder.Services.AddHttpClient(QuizAPI.Services.Media.Stock.StockImageService.DownloadClient, (sp, client) =>
    {
        client.Timeout = TimeSpan.FromSeconds(20);
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent",
            $"OxygenQuiz/1.0 ({sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<QuizAPI.Services.Media.Stock.StockImageOptions>>().Value.WikimediaContact})");
    })
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddScoped<QuizAPI.Services.Media.Stock.IStockImageService, QuizAPI.Services.Media.Stock.StockImageService>();
// Free videos for Video questions (docs/media/free-video-sources.md).
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.Video.PexelsVideoProvider>(QuizAPI.Services.Media.Stock.PexelsProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.Video.PixabayVideoProvider>(QuizAPI.Services.Media.Stock.Video.PixabayVideoProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.Video.NasaVideoProvider>(QuizAPI.Services.Media.Stock.Video.NasaVideoProvider.Configure);
builder.Services.AddHttpClient<QuizAPI.Services.Media.Stock.Video.WikimediaVideoProvider>((sp, client) =>
    QuizAPI.Services.Media.Stock.WikimediaProvider.Configure(client,
        sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<QuizAPI.Services.Media.Stock.StockImageOptions>>().Value));
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.Video.IStockVideoProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.Video.PexelsVideoProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.Video.IStockVideoProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.Video.PixabayVideoProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.Video.IStockVideoProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.Video.NasaVideoProvider>());
builder.Services.AddTransient<QuizAPI.Services.Media.Stock.Video.IStockVideoProvider>(sp => sp.GetRequiredService<QuizAPI.Services.Media.Stock.Video.WikimediaVideoProvider>());
builder.Services.AddHttpClient(QuizAPI.Services.Media.Stock.Video.StockVideoService.DownloadClient, (sp, client) =>
    {
        var o = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<QuizAPI.Services.Media.Stock.StockImageOptions>>().Value;
        client.Timeout = TimeSpan.FromSeconds(o.VideoDownloadTimeoutSeconds);
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", $"OxygenQuiz/1.0 ({o.WikimediaContact})");
    })
    // Redirects are followed by hand, and only onto the library's own hosts (StockVideoService).
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddScoped<QuizAPI.Services.Media.Stock.Video.IStockVideoService, QuizAPI.Services.Media.Stock.Video.StockVideoService>();

// Reports and moderation (docs/media/moderation.md).
builder.Services.Configure<QuizAPI.Services.Moderation.ModerationOptions>(
    builder.Configuration.GetSection(QuizAPI.Services.Moderation.ModerationOptions.Section));
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.IModerationRepository, QuizAPI.Repositories.ModerationRepository>();
builder.Services.AddScoped<QuizAPI.Services.Moderation.IContentReportService, QuizAPI.Services.Moderation.ContentReportService>();
builder.Services.AddScoped<QuizAPI.Services.Moderation.IReportFixService, QuizAPI.Services.Moderation.ReportFixService>();
builder.Services.AddScoped<QuizAPI.Services.Moderation.IModerationService, QuizAPI.Services.Moderation.ModerationService>();
builder.Services.AddScoped<QuizAPI.Repositories.Interfaces.ICopyrightNoticeRepository, QuizAPI.Repositories.CopyrightNoticeRepository>();
builder.Services.AddScoped<QuizAPI.Services.Moderation.ICopyrightNoticeService, QuizAPI.Services.Moderation.CopyrightNoticeService>();

// Generic file upload service
builder.Services.AddScoped<QuizAPI.Controllers.Files.Services.IFileService, QuizAPI.Controllers.Files.Services.FileService>();

// Audit trail + in-app notifications
builder.Services.AddScoped<QuizAPI.Services.Audit.IAuditService, QuizAPI.Services.Audit.AuditService>();
builder.Services.AddScoped<QuizAPI.Controllers.Notifications.Services.INotificationService, QuizAPI.Controllers.Notifications.Services.NotificationService>();

// Data export / import (CSV / Excel / JSON) — stateless, so singletons are fine.
builder.Services.AddSingleton<QuizAPI.Services.DataTransfer.IDataExportService, QuizAPI.Services.DataTransfer.DataExportService>();
builder.Services.AddSingleton<QuizAPI.Services.DataTransfer.IDataImportService, QuizAPI.Services.DataTransfer.DataImportService>();

// Dynamic reports (quiz performance, question analytics) — scoped, reads the DbContext.
builder.Services.AddScoped<QuizAPI.Services.StatisticsExport.IStatisticsService, QuizAPI.Services.StatisticsExport.StatisticsService>();

// --- In-app AI quiz generation (docs/quiz/ai-quiz-generation-plan.md) ---
// Bind the section, resolve the vendor, and decide whether AI can work at all — once, eagerly,
// so the answer is a value the rest of startup can branch on and log.
//
// A broken AI configuration switches the feature OFF; it does not stop the application. AI
// generation is one optional feature and nothing else in OxygenQuiz depends on it, so refusing to
// boot would trade a small outage for a total one — at the worst moment, since a bad AI value is
// most likely introduced during a production config edit. The resolver forces Ai:Enabled to false,
// which is the flag the generation service, the palette service and GET /ai-quota already gate on,
// so the whole app degrades through machinery that already exists. Reasoning in
// AiConfigurationResolver; decision in docs/adr/0004-ai-misconfiguration-disables-the-feature.md.
var aiOptions =
    configuration.GetSection(QuizAPI.Services.Ai.AiOptions.SectionName).Get<QuizAPI.Services.Ai.AiOptions>()
    ?? new QuizAPI.Services.Ai.AiOptions();

var aiConfig = QuizAPI.Services.Ai.AiConfigurationResolver.Apply(
    aiOptions, environment.IsProduction(), environment.IsDevelopment());

// The resolved instance IS the registration — deliberately not Configure(section), which would
// re-bind raw values behind the resolver's back and hand consumers an Ai:Enabled that had not been
// checked. Nothing reloads AI config at runtime, so one snapshot is the whole truth.
builder.Services.AddSingleton<IOptions<QuizAPI.Services.Ai.AiOptions>>(Options.Create(aiOptions));

// The reason a bare `Enabled == false` cannot carry, for the UI to show.
builder.Services.AddSingleton(aiConfig.Availability);

// Stateless prompt construction -> singleton.
builder.Services.AddSingleton<QuizAPI.Services.Ai.AiPromptBuilder>();

if (aiConfig.UseFakeProvider)
{
    // Everything downstream of the provider still runs for real — quota, budget, audit, error
    // mapping — so this exercises the feature rather than mocking it. See the trigger words in
    // FakeQuizAiProvider for reaching each failure path on demand.
    builder.Services.AddScoped<QuizAPI.Services.Ai.IQuizAiProvider, QuizAPI.Services.Ai.FakeQuizAiProvider>();
}
else if (aiConfig.IsAvailable)
{
    // Typed client so the handler (and its connection pool) is reused; the per-call deadline is
    // enforced inside the provider with a linked token, so the client's own timeout is left generous.
    builder.Services.AddHttpClient<QuizAPI.Services.Ai.IQuizAiProvider, QuizAPI.Services.Ai.OpenAiCompatibleQuizAiProvider>((sp, client) =>
    {
        var resolved = sp.GetRequiredService<IOptions<QuizAPI.Services.Ai.AiOptions>>().Value;
        // Trailing slash matters: without it the relative "chat/completions" would replace the
        // last path segment of BaseAddress rather than append to it.
        client.BaseAddress = new Uri(resolved.BaseUrl.TrimEnd('/') + "/");
        client.Timeout = Timeout.InfiniteTimeSpan;
    });
}
else
{
    // Unreachable while the gates hold, and registered precisely so that if one ever doesn't, the
    // failure is an AiProviderException the pipeline understands rather than a UriFormatException
    // from inside the HTTP client factory.
    builder.Services.AddScoped<QuizAPI.Services.Ai.IQuizAiProvider, QuizAPI.Services.Ai.UnavailableQuizAiProvider>();
}
builder.Services.AddScoped<IAiGenerationUsageRepository, AiGenerationUsageRepository>();
builder.Services.AddScoped<QuizAPI.Services.Ai.IAiQuotaPolicy, QuizAPI.Services.Ai.ConfigAiQuotaPolicy>();
builder.Services.AddScoped<QuizAPI.Services.Ai.IAiQuotaService, QuizAPI.Services.Ai.AiQuotaService>();
builder.Services.AddScoped<QuizAPI.Services.Ai.IAiGenerationService, QuizAPI.Services.Ai.AiGenerationService>();
// Generation as a background job (docs/quiz/ai-quiz-generation-flow.md §3c, ADR 0046): the queue
// and the runner live for the process, the worker drains the queue, and each job gets its own scope.
builder.Services.AddScoped<IAiGenerationJobRepository, AiGenerationJobRepository>();
builder.Services.AddSingleton<QuizAPI.Services.Ai.Jobs.IAiGenerationJobQueue, QuizAPI.Services.Ai.Jobs.AiGenerationJobQueue>();
builder.Services.AddSingleton<QuizAPI.Services.Ai.Jobs.AiGenerationJobRunner>();
builder.Services.AddScoped<QuizAPI.Services.Ai.Jobs.IAiGenerationJobService, QuizAPI.Services.Ai.Jobs.AiGenerationJobService>();
builder.Services.AddHostedService<QuizAPI.Services.Ai.Jobs.AiGenerationJobWorker>();
builder.Services.AddScoped<QuizAPI.Services.Ai.ISourceFileReader, QuizAPI.Services.Ai.SourceFileReader>();
// Grounding (docs/quiz/ai-quiz-generation-flow.md §2e). Off unless Ai:Source:Enabled; when off,
// QuizGrounding answers "Off" without a request and generation is unchanged. Source tiers are
// IQuizSourceProviders. ORDER MATTERS: the first one serving a language is always asked, the rest
// only when it isn't sure (ADR 0039) — Wikipedia first, Microsoft Learn after.
builder.Services.Configure<QuizAPI.Services.Ai.Sources.SourceOptions>(
    builder.Configuration.GetSection(QuizAPI.Services.Ai.Sources.SourceOptions.SectionName));
builder.Services.AddHttpClient<QuizAPI.Services.Ai.Sources.WikipediaSourceProvider>();
builder.Services.AddScoped<QuizAPI.Services.Ai.Sources.IQuizSourceProvider>(
    sp => sp.GetRequiredService<QuizAPI.Services.Ai.Sources.WikipediaSourceProvider>());
builder.Services.AddHttpClient<QuizAPI.Services.Ai.Sources.MicrosoftLearnSourceProvider>();
// The facts under a grounded Wikipedia article (§2e, "Facts from Wikidata").
builder.Services.AddHttpClient<QuizAPI.Services.Ai.Sources.IWikidataFacts, QuizAPI.Services.Ai.Sources.WikidataFacts>();
builder.Services.AddScoped<QuizAPI.Services.Ai.Sources.IQuizSourceProvider>(
    sp => sp.GetRequiredService<QuizAPI.Services.Ai.Sources.MicrosoftLearnSourceProvider>());
// Broad topics (§2f, ADR 0045): one small model call says whether a topic is one subject or a
// selection across many. Off with Ai:Source:Broad:Enabled=false; QuizGrounding takes it optionally.
builder.Services.AddScoped<QuizAPI.Services.Ai.Sources.ITopicPlanner, QuizAPI.Services.Ai.Sources.TopicPlanner>();
builder.Services.AddScoped<QuizAPI.Services.Ai.Sources.IQuizGrounding, QuizAPI.Services.Ai.Sources.QuizGrounding>();
// Fact packs (docs/quiz/fact-quizzes.md): read once from FactPacks/*.json beside the app.
builder.Services.AddSingleton<QuizAPI.Services.Facts.IFactPackCatalog, QuizAPI.Services.Facts.FactPackCatalog>();
// A topic's facts from its Wikipedia list article's tables, read at generation time
// (docs/quiz/table-facts.md, ADR 0051). Off with Ai:Source:TableFacts:Enabled=false; QuizGrounding
// takes it optionally.
builder.Services.AddHttpClient<QuizAPI.Services.Ai.Sources.ITopicFacts, QuizAPI.Services.Ai.Sources.WikipediaTableFacts>();
builder.Services.AddScoped<QuizAPI.Services.Ai.AiReservationSweeper>();
builder.Services.AddScoped<QuizAPI.Services.AbandonedSessionSweeper>();
builder.Services.AddScoped<QuizAPI.Services.AccountAnonymisationSweeper>();
builder.Services.AddScoped<QuizAPI.Services.ClosureReminderSweeper>();

builder.Services.AddHttpContextAccessor();

// --- JWT Authentication ---
// `??` caught null and nothing else, so `Jwt__Key=` (empty) or `Jwt__Key=" "` sailed straight
// past this guard — an env var set to an empty string is a PRESENT value. Empty happens to fail
// later inside SymmetricSecurityKey as an opaque IDX10703; whitespace does not fail at all, and
// booted the API signing every token with a one-byte secret. The length floor is the half that
// actually buys something: HMAC-SHA256 keys shorter than the 256-bit hash are weaker for no
// gain, and a short key is the realistic mistake, not a missing one.
var jwtKey = configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || Encoding.UTF8.GetByteCount(jwtKey) < 32)
    throw new InvalidOperationException(
        "Jwt:Key is not configured, or is shorter than the 32 bytes HMAC-SHA256 requires. " +
        "Generate one with: openssl rand -base64 48");
var key = Encoding.UTF8.GetBytes(jwtKey);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = !environment.IsDevelopment();
    options.SaveToken = true;
    options.MapInboundClaims = false;   // keep 'sub'/'email' literal — see /me
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = configuration["Jwt:Issuer"],
        ValidAudience = configuration["Jwt:Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(key)
    };

    // WebSockets can't send an Authorization header, so SignalR passes the JWT in the
    // access_token query string. Read it for the SignalR hub handshakes (notifications + quiz).
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) &&
                (path.StartsWithSegments("/notificationHub") || path.StartsWithSegments("/quizHub")
                 || path.StartsWithSegments("/hostedGameHub")))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        }
    };
});

// --- Rate limiting (app-level, behind Cloudflare) — see docs/development/rate-limiting.md ---
builder.Services.AddOxygenRateLimiting(builder.Configuration);

// --- Controllers & Swagger ---
builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Everything the AI configuration has to say, said once, at the only moment anyone reads startup
// logs. Warnings are things that work but should not stay; the error is the reason the feature is
// off. Info on the happy path names the vendor actually in use, so "which model is production on"
// is answerable from the logs rather than by reading three config files.
// Said once, at the only moment anyone reads startup logs. An unconfigured mail path is an Error
// in Production and merely informational elsewhere: locally the logger IS the intended sender.
if (emailProviderConfigured)
    app.Logger.LogInformation(
        "[Email] Brevo sender active, from {From}.", configuration["Email:FromAddress"]);
else if (app.Environment.IsProduction())
    app.Logger.LogError(
        "[Email] No Email:Brevo:ApiKey is configured, so verification and password-reset messages " +
        "are being written to this log INSTEAD OF BEING SENT. Users cannot confirm an address or " +
        "recover an account until this is set.");
else
    app.Logger.LogInformation(
        "[Email] No provider configured — messages are logged, not sent. This is the expected " +
        "development setup; the confirmation and reset links appear in this log.");

// Password screening off is a development convenience (appsettings.Development.json); in
// Production it would quietly accept "password", so it is said loudly, once.
if (app.Environment.IsProduction())
{
    if (!QuizAPI.DTOs.Authentication.NotACommonPasswordAttribute.IsEnabled(configuration))
        app.Logger.LogError(
            "[Auth] Auth:CommonPasswordCheck:Enabled is false — common passwords are being accepted.");
    if (!configuration.GetValue("Auth:BreachedPasswordCheck:Enabled", true))
        app.Logger.LogError(
            "[Auth] Auth:BreachedPasswordCheck:Enabled is false — breached passwords are being accepted.");
}

foreach (var aiWarning in aiConfig.Warnings)
    app.Logger.LogWarning("[AI] {Warning}", aiWarning);

if (aiConfig.Error is not null)
    app.Logger.LogError(
        "[AI] The AI features are switched off because the configuration is not usable: {Reason}",
        aiConfig.Error);
else if (aiConfig.Availability.Status == QuizAPI.Services.Ai.AiConfigStatus.Ready)
    app.Logger.LogInformation(
        "[AI] Ready — vendor \"{Vendor}\", model {Model} at {BaseUrl}.",
        string.IsNullOrWhiteSpace(aiOptions.Vendor) ? "(flat keys)" : aiOptions.Vendor,
        aiOptions.Model,
        aiOptions.BaseUrl);
else if (aiConfig.Availability.Status == QuizAPI.Services.Ai.AiConfigStatus.FakeStub)
    app.Logger.LogWarning("[AI] Running the Fake provider. Generated questions are canned stubs.");

// --- Forwarded headers (behind Nginx + Cloudflare) ---
// The app sits behind a reverse proxy (Nginx) and Cloudflare, so the original request scheme/IP
// arrive in X-Forwarded-Proto / X-Forwarded-For. Without this the app thinks requests are http://
// and builds http:// image/asset URLs that browsers block on the https:// site. See docs/deployment/production-runbook.md §0.
var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor
                     | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto
};
// Trust X-Forwarded-For from any peer, because only Nginx can be a peer: the container publishes
// 5000 on 127.0.0.1 alone (docker-compose.prod.yml), and Docker's NAT presents Nginx's connections
// from the bridge gateway rather than loopback, so the default loopback-only KnownProxies would
// ignore them. Nginx writes X-Forwarded-For as exactly one value — the visitor's address, already
// resolved from CF-Connecting-IP for Cloudflare's ranges only (deploy/nginx/cloudflare-real-ip.conf)
// — so RemoteIpAddress below this line is the visitor. The rate limiter and the audit log both read
// it. docs/adr/0027-the-client-ip-is-resolved-at-nginx.md.
forwardedOptions.KnownNetworks.Clear();
forwardedOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedOptions);

// --- Database Migration & Seeding ---
// Apply pending migrations (this also applies HasData reference seeding: roles, permissions),
// then run the runtime seeder (admin account + dev-only sample data).
using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    try
    {
        var context = services.GetRequiredService<ApplicationDbContext>();
        await context.Database.MigrateAsync();

        var seeder = services.GetRequiredService<QuizAPI.Services.DbSeeder>();
        await seeder.SeedAsync();
    }
    catch (Exception ex)
    {
        var logger = services.GetRequiredService<ILogger<Program>>();
        logger.LogError(ex, "Database migration/seeding failed.");
        throw; // fail fast: a broken schema/seed shouldn't serve traffic
    }
}

// --- Production configuration safety-guard ---
// AllowedHosts / CORS / JWT issuer+audience can only be finalised once a real domain exists
// (see docs/deployment/deployment.md §3–§4). Until then, make it impossible to *silently* ship Production
// with launch-blocking defaults: collect any problems and log a loud warning for each. By default
// this only warns (so an in-progress staging box still boots); set Security:EnforceProductionConfig
// to make the same checks fatal once your domain is live, turning this into a hard launch gate.
if (environment.IsProduction())
{
    var problems = new List<string>();

    var allowedHosts = configuration["AllowedHosts"];
    if (string.IsNullOrWhiteSpace(allowedHosts) || allowedHosts.Trim() == "*")
        problems.Add("AllowedHosts is '*' (or unset) — set it to your real API host(s) to blunt host-header attacks.");

    var prodCorsOrigins = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
    if (prodCorsOrigins.Length == 0)
        problems.Add("Cors:AllowedOrigins is empty — the frontend won't be allowed to call the API.");
    foreach (var origin in prodCorsOrigins)
    {
        if (origin.Contains("localhost", StringComparison.OrdinalIgnoreCase))
            problems.Add($"Cors:AllowedOrigins contains a localhost origin ('{origin}') — remove it from Production.");
        else if (origin.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
            problems.Add($"Cors:AllowedOrigins contains a non-HTTPS origin ('{origin}') — use https in Production.");
    }

    foreach (var settingKey in new[] { "Jwt:Issuer", "Jwt:Audience" })
    {
        var value = configuration[settingKey];
        if (!string.IsNullOrWhiteSpace(value) && value.Contains("localhost", StringComparison.OrdinalIgnoreCase))
            problems.Add($"{settingKey} still points at localhost ('{value}') — set it to your real domain.");
    }

    if (problems.Count > 0)
    {
        var header = $"Production configuration check found {problems.Count} issue(s) to fix before public launch (see docs/deployment/deployment.md §3):";
        var body = string.Join(Environment.NewLine, problems.Select(p => "  • " + p));

        if (configuration.GetValue<bool>("Security:EnforceProductionConfig"))
            throw new InvalidOperationException(
                header + Environment.NewLine + body + Environment.NewLine +
                "Set Security:EnforceProductionConfig=false to downgrade this to a warning.");

        app.Logger.LogWarning(
            "{Header}{NewLine}{Body}{NewLine}(Set Security:EnforceProductionConfig=true to make these fatal once your domain is live.)",
            header, Environment.NewLine, body, Environment.NewLine);
    }
}

// --- Middleware Configuration ---

// Security headers (first, so every response — controllers, static files, exports — gets them).
// X-Content-Type-Options: nosniff stops browsers MIME-sniffing a response into something
// executable. File exports already force Content-Disposition: attachment via the File(...,
// fileDownloadName) overload; nosniff is the defense-in-depth complement against content-sniffing
// of user-supplied data in those downloads (see docs/deployment/known-issues.md).
// X-Robots-Tag: noindex keeps the API out of search. The Domain property in Search Console covers
// api.oxygenquiz.com too, and Google was indexing JSON endpoints and uploads it found in the SPA's
// bundle — duplicates, soft 404s, and 5xx during restarts (2026-11-09). A header rather than a
// robots.txt Disallow: blocked URLs can still be listed, and link-preview crawlers that obey
// robots.txt would stop fetching quiz images. See docs/deployment/search-visibility.md.
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Robots-Tag"] = "noindex";
    await next();
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}


if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

// Serve uploaded files (avatars, quiz/question images) from wwwroot as static files.
// Without this, URLs like /uploads/files/<guid>.png 404 even though the file exists on disk.
app.UseStaticFiles();

app.UseExceptionHandler();

app.UseCors("AllowReactApp");
app.UseAuthentication();
app.UseAuthorization();

// After auth so rejection logging/limits can use identity later if needed; before endpoints so
// limits apply to controller actions. SignalR hubs are exempted inside the limiter config.
app.UseRateLimiter();

// Dashboard has no login of its own — JWT bearer auth (this API's only auth scheme) can't
// protect a page you open directly in a browser, since there's no header to attach. Until
// there's a cookie-based admin login, the safest fix is to not expose it outside development.
if (!environment.IsProduction())
{
    app.UseHangfireDashboard("/hangfire");
}

app.MapControllers();
app.MapHub<QuizAPI.Hubs.QuizHub>("/quizHub");
app.MapHub<QuizAPI.Hubs.NotificationHub>("/notificationHub");
// Host mode's screens (docs/quiz/classroom.md). Anonymous for Displays; the Controller sends its JWT.
app.MapHub<QuizAPI.Hubs.HostedGameHub>("/hostedGameHub");

// Cron has no "every N minutes" that spans an hour boundary: "*/90 * * * *" is not 90 minutes, it
// is nothing. So anything an hour or longer becomes hourly — the only interval in that range this
// app can express, and close enough for a sweep whose deadlines are measured in minutes.
static string EveryNMinutes(int minutes) =>
    minutes >= 60 ? Cron.Hourly() : $"*/{minutes} * * * *";

// Schedule recurring jobs through the DI-registered IRecurringJobManager rather than the static
// RecurringJob API. The static API depends on Hangfire's global JobStorage.Current, which only gets
// initialized as a side effect of mapping the Hangfire dashboard — and the dashboard is intentionally
// NOT mapped in Production (see above). Resolving the manager from DI is wired to the configured
// Postgres storage directly, so recurring jobs register correctly in every environment.
using (var scope = app.Services.CreateScope())
{
    var recurringJobs = scope.ServiceProvider.GetRequiredService<IRecurringJobManager>();
    // The old image pipeline's nightly cleanup. Its job class is gone; recurring jobs live in the
    // database, so without this a production box would keep trying to run it.
    recurringJobs.RemoveIfExists("image-cleanup-daily");

    // Deletes media nothing points at: never-saved uploads after 24 hours, once-used files 7 days
    // after the last reference went (docs/media/media-pipeline.md). Hourly, so the 24 hours is
    // really 24–25.
    recurringJobs.AddOrUpdate<QuizAPI.Services.Media.MediaSweeper>(
        "media-sweep",
        service => service.RunJobAsync(),
        Cron.Hourly()
    );

    // Frees quota slots held by generations that never finished (crash, dropped connection).
    // Runs often because the cost of a stuck reservation is a user who can't generate.
    recurringJobs.AddOrUpdate<QuizAPI.Services.Ai.AiReservationSweeper>(
        "ai-reservation-sweep",
        service => service.RunAsync(),
        "*/5 * * * *" // every 5 minutes
    );

    // Ends quiz sessions nobody came back to. Before it existed, abandonment happened only when a
    // player happened to reopen the quiz — and abandoned guest sessions, which guest-play.md
    // promises are deleted, never were. The cost of a stale session is a player who cannot start
    // that quiz again, because MaxConcurrentSessionsPerUser is 1.
    //
    // THE ONLY SCHEDULE for this sweep: a BackgroundService used to run it in parallel on its own
    // timer (see the note next to ISessionAbandonmentService above). Because that one owned the
    // QuizSession:AbandonmentSweepMinutes setting, the interval is read here rather than hardcoded
    // — otherwise removing it would have silently turned a configured knob, including its
    // documented "0 disables the sweep", into a no-op.
    var quizSessionOptions = scope.ServiceProvider
        .GetRequiredService<Microsoft.Extensions.Options.IOptions<
            QuizAPI.Controllers.Quizzes.Services.QuizSessionServices.QuizSessionOptions>>().Value;

    if (quizSessionOptions.AbandonmentSweepMinutes <= 0)
    {
        // Disabled on purpose. RemoveIfExists rather than "just don't add": Hangfire's recurring
        // jobs live in the database, so a job registered by a previous boot keeps running until
        // something removes it — turning the setting off would otherwise appear to do nothing.
        recurringJobs.RemoveIfExists("abandoned-session-sweep");
    }
    else
    {
        recurringJobs.AddOrUpdate<QuizAPI.Services.AbandonedSessionSweeper>(
            "abandoned-session-sweep",
            service => service.RunAsync(),
            EveryNMinutes(quizSessionOptions.AbandonmentSweepMinutes)
        );
    }

    // Scrubs accounts whose 30-day closure grace period has elapsed. THIS JOB IS THE PROMISE: a
    // closure that never gets swept is an account that told its owner their data was going and
    // then kept it. Hourly is plenty against a thirty-day deadline, and lighter than the
    // five-minute sweeps above, whose deadlines are measured in minutes.
    recurringJobs.AddOrUpdate<QuizAPI.Services.AccountAnonymisationSweeper>(
        "account-anonymisation-sweep",
        service => service.RunAsync(),
        Cron.Hourly()
    );

    // Warns people three days before that scrub — the last moment recovery is possible, and the
    // only mail in this flow nobody asked for. Kept out of the sweep above so an email outage
    // can't take the scrub down with it; hourly, because the row is stamped once the mail is away
    // and being an hour late against a three-day window changes nothing.
    recurringJobs.AddOrUpdate<QuizAPI.Services.ClosureReminderSweeper>(
        "account-closure-reminder-sweep",
        service => service.RunAsync(),
        Cron.Hourly()
    );
}

app.Run();
