import { lazy, useMemo } from "react";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { CanonicalLink } from "@/lib/canonical-link";
import {
  adminAuthLoader,
  permissionAuthLoader,
  userAuthLoader,
} from "../lib/Auth";
import {
  adminDashboardNavButtons,
  userDashboardNavButtons,
} from "@/pages/Dashboard/Components/dashboardNavConfig";
// import { AppRoot } from "../pages/AppRoot";
import { QueryClient, useQueryClient } from "@tanstack/react-query";

import { RedirectIfLoggedIn } from "../lib/Redirect";
import { FriendsPanel } from "@/features/friends/components/friends-panel";
import { ChatHeads } from "@/features/messages/components/chat-heads";
import { NotificationHubListener } from "@/features/notifications/components/use-notification-hub";
import { SettingsRedirect } from "@/pages/UserRelated/AccountOverlay/SettingsRedirect";
import { RouteErrorElement } from "@/pages/UtilityPages/Error/Route-Error-Element";
import "../global.css";
import { Navigate, Outlet } from "react-router-dom";
// import { HomeLayout } from "@/layouts/layout";
//import  {QuizSelection} from "@/pages/Quiz/Quiz-Selection";
// import { DashboardErrorElement } from "@/pages/UtilityPages/Error/Dashboard-Error-Element";
import { quizLoader } from "@/loaders/quiz.loader";
import { quizEditLoader } from "@/loaders/quiz-edit.loader";
import {
  dashboardListLoader,
  loadQuestionsPage,
  loadQuizzesPage,
  prefetchQuestionsPageData,
  prefetchQuizzesPageData,
} from "./dashboard-prefetch";
import { dashboardEntryLoader } from "@/loaders/dashboardEntryLoader";
import { quizSelectionLoader } from "@/loaders/quiz-selection.loader";
import {
  loadGuestQuizResults,
  loadHomeLayout,
  loadQuizResults,
  loadQuizSelection,
} from "./route-chunks";
import {
  guestQuizResultsLoader,
  quizResultsLoader,
} from "@/loaders/quiz-results.loader";
import { MultiplayerLobbyPage } from "@/pages/Quiz/Multiplayer/MultiplayerLobbyPage";
import { RequireAi } from "@/pages/Dashboard/Pages/Quiz/require-ai";
// Public routes with a loader share their chunk importer with it (route-chunks.ts), so the
// chunk downloads alongside the loader's data instead of after it.
const HomeLayout = lazy(() =>
  loadHomeLayout().then((module) => ({ default: module.HomeLayout })),
);
const AppRoot = lazy(() =>
  import("../pages/AppRoot").then((module) => ({ default: module.AppRoot })),
);
const QuizSelection = lazy(() =>
  loadQuizSelection().then((module) => ({
    default: module.QuizSelection,
  })),
);
const GameModeSelection = lazy(() =>
  import("@/pages/Quiz/Game-Mode-Selection").then((module) => ({
    default: module.GameModeSelection,
  })),
);
const MultiplayerMenu = lazy(() =>
  import("@/pages/Quiz/Multiplayer/Multiplayer-Menu").then((module) => ({
    default: module.MultiplayerMenu,
  })),
);
const QuizPageRouteWrapper = lazy(() =>
  import("@/pages/Quiz/Sessions/components/quiz-taking-process/quiz-page-route-wrapper").then(
    (module) => ({ default: module.QuizPageRouteWrapper }),
  ),
);
const QuizResultsRouteWrapper = lazy(() =>
  loadQuizResults().then((module) => ({ default: module.QuizResultsRouteWrapper })),
);
const QuizListingPage = lazy(() =>
  import("@/pages/Quiz/QuizListing/quiz-listing-page").then((module) => ({
    default: module.QuizListingPage,
  })),
);
const SharedQuizRouteWrapper = lazy(() =>
  import("@/pages/Quiz/Sessions/components/quiz-taking-process/shared-quiz-route-wrapper").then(
    (module) => ({ default: module.SharedQuizRouteWrapper }),
  ),
);

// Associations Solo play (docs/quiz/associations.md, "Playing").
const AssociationStartRoute = lazy(() =>
  import("@/pages/Quiz/Associations/solo/association-start-route").then(
    (module) => ({ default: module.AssociationStartRoute }),
  ),
);
const AssociationGamePage = lazy(() =>
  import("@/pages/Quiz/Associations/solo/association-game-page").then(
    (module) => ({ default: module.AssociationGamePage }),
  ),
);
const HostController = lazy(() =>
  import("../pages/Classroom/host/ControllerPage").then((module) => ({ default: module.ControllerPage })),
);
const HostDisplay = lazy(() =>
  import("../pages/Classroom/host/DisplayPage").then((module) => ({ default: module.DisplayPage })),
);
const AssociationResultsPage = lazy(() =>
  import("@/pages/Quiz/Associations/results/association-results-page").then(
    (module) => ({ default: module.AssociationResultsPage }),
  ),
);

const GuestQuizResultsRouteWrapper = lazy(() =>
  loadGuestQuizResults().then((module) => ({ default: module.GuestQuizResultsRouteWrapper })),
);
const CreateQuizRoute = lazy(() =>
  import(
    "@/pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/create-quiz-route"
  ).then((module) => ({ default: module.CreateQuizRoute })),
);
const AiQuizWizard = lazy(() =>
  import("@/pages/Dashboard/Pages/Quiz/components/AI-Quiz/ai-quiz-wizard").then(
    (module) => ({ default: module.AiQuizWizard }),
  ),
);
const OwnAiQuiz = lazy(() =>
  import("@/pages/Dashboard/Pages/Quiz/components/AI-Quiz/own-ai-quiz").then(
    (module) => ({ default: module.OwnAiQuiz }),
  ),
);
const FactQuiz = lazy(() =>
  import("@/pages/Dashboard/Pages/Quiz/components/AI-Quiz/fact-quiz").then(
    (module) => ({ default: module.FactQuiz }),
  ),
);
const DashboardErrorElement = lazy(() =>
  import("@/pages/UtilityPages/Error/Dashboard-Error-Element").then(
    (module) => ({ default: module.DashboardErrorElement }),
  ),
);
enum HeaderBehavior {
  DEFAULT = "default",
  OVERLAY_TRANSPARENT = "overlay-transparent",
  OVERLAY_SOLID = "overlay-solid",
  /** No header at all — immersive routes like active quiz play (docs/RESPONSIVE.md). */
  HIDDEN = "hidden",
}
// Lazy load components
const Home = lazy(() =>
  import("../pages/Home/Home").then((module) => ({ default: module.Home })),
);
const Login = lazy(() => import("../pages/UserRelated/Login/Login"));
const Signup = lazy(() => import("../pages/UserRelated/Signup/Signup"));
const ConfirmEmail = lazy(
  () => import("@/pages/UserRelated/ConfirmEmail/ConfirmEmail"),
);
const ConfirmEmailChange = lazy(
  () => import("@/pages/UserRelated/ConfirmEmailChange/ConfirmEmailChange"),
);
const CopyrightPage = lazy(() => import("@/pages/Legal/CopyrightPage"));
const TermsPage = lazy(() => import("@/pages/Legal/TermsPage"));
const ForgotPassword = lazy(
  () => import("@/pages/UserRelated/PasswordReset/ForgotPassword"),
);
const ResetPassword = lazy(
  () => import("@/pages/UserRelated/PasswordReset/ResetPassword"),
);
const AccessDeniedPage = lazy(() =>
  import("../pages/UtilityPages/AccessDenied").then((module) => ({
    default: module.AccessDeniedPage,
  })),
);
// Public profile of another user. Route is scaffolded but not yet linked from
// the UI (see UsersController.GetPublicProfile, also marked not-yet-used).
const UserProfile = lazy(() =>
  import("../pages/UserRelated/Profile/UserProfile").then((module) => ({
    default: module.UserProfile,
  })),
);
const createAppRouter = (queryClient: QueryClient) =>
  createBrowserRouter([
    {
      // Pathless root that owns `errorElement` and the page's canonical link (CanonicalLink). Every route below
      // inherits it, so no route can ship without error handling and React Router's raw
      // "Unexpected Application Error!" default can never reach a user. Routes with
      // their own errorElement still win — this is the floor.
      // See src/pages/UtilityPages/Error/Route-Error-Element.tsx.
      element: (
        <>
          <CanonicalLink />
          <NotificationHubListener />
          <FriendsPanel />
          <ChatHeads />
          <Outlet />
        </>
      ),
      errorElement: <RouteErrorElement />,
      children: [
    {
      path: "/",
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.OVERLAY_SOLID}
            // effect="prism"
            children={<Home />}
          />
        </>
      ),
    },

    {
      path: "/choose-mode",
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.DEFAULT}
            children={<GameModeSelection />}
          />
        </>
      ),
    },
    {
      path: "/multiplayer-menu",
      errorElement: <DashboardErrorElement />,
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.DEFAULT}
            children={<MultiplayerMenu />}
          />
        </>
      ),
    },
    {
      path: "/choose-quiz",
      loader: quizSelectionLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.DEFAULT}
            children={<QuizSelection />}
          />
        </>
      ),
    },
    // /multiplayer/create was removed 2026-07-14: the create-lobby dialog on the
    // multiplayer menu replaced the full-page form (docs/quiz/multiplayer.md).
    {
      path: "/multiplayer/join",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.DEFAULT}
            effect="none"
            children={<MultiplayerLobbyPage />}
          />
        </>
      ),
    },
    {
      path: "/multiplayer/lobby/:sessionId",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <>
          <HomeLayout
            headerBehavior={HeaderBehavior.DEFAULT}
            effect="none"
            children={<MultiplayerLobbyPage />}
          />
        </>
      ),
    },
    {
      // No auth loader: signed-out visitors get one free guest attempt (see docs/auth/guest-play.md)
      // — QuizPageRouteWrapper itself decides real vs. guest vs. redirect-to-login.
      path: "/quiz/:quizId/play",
      errorElement: <DashboardErrorElement />,
      element: (
        <>
          {/* Header hidden during play: on phones it ate a full row of viewport
              and pushed the submit button below the fold. Players leave via the
              quiz's own back/finish actions. */}
          <HomeLayout
            headerBehavior={HeaderBehavior.HIDDEN}
            children={<QuizPageRouteWrapper />}
          />
        </>
      ),
    },
    {
      // The quiz listing: the public, indexable page for one Public quiz (docs/quiz/quiz-listing.md).
      // In production the Worker answers this path first — head tags, a body for crawlers, a 404 or
      // a 301 — and this route replaces its markup when the app boots (ADR 0028). No auth loader:
      // the page is the same for everyone; only Play differs, and the play route decides that.
      path: "/q/:quizId/:slug?",
      errorElement: <DashboardErrorElement />,
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT} children={<QuizListingPage />} />
      ),
    },
    {
      // The destination of `buildShareUrl`. No auth loader, but not for the reason
      // /quiz/:quizId/play has none: that route falls back to a guest attempt, this one sends
      // signed-out visitors to log in. The wrapper decides, because it must resolve the token
      // before it knows whether there is anything to send them to.
      path: "/play/shared/:token",
      errorElement: <DashboardErrorElement />,
      element: (
        <HomeLayout
          headerBehavior={HeaderBehavior.HIDDEN}
          children={<SharedQuizRouteWrapper />}
        />
      ),
    },
    {
      path: "/quiz/results/:sessionId",
      errorElement: <DashboardErrorElement />,
      // Auth *and* a head start on the results request — see the loader. Without it,
      // finishing a quiz ran two loading screens in a row.
      loader: quizResultsLoader(queryClient),
      element: (
        <>
          <HomeLayout
            children={<QuizResultsRouteWrapper />}
            headerBehavior={HeaderBehavior.OVERLAY_SOLID}
          />
        </>
      ),
    },
    {
      // Guest results — public on purpose, see docs/auth/guest-play.md. Viewing this page is what
      // spends the browser's one free guest quiz (GuestQuizResultsRouteWrapper calls /finish).
      path: "/quiz/results-guest/:sessionId",
      errorElement: <DashboardErrorElement />,
      loader: guestQuizResultsLoader(queryClient),
      element: (
        <>
          <HomeLayout
            children={<GuestQuizResultsRouteWrapper />}
            headerBehavior={HeaderBehavior.OVERLAY_SOLID}
          />
        </>
      ),
    },
    // ── Associations Solo ──
    // Signed-in only (userAuthLoader): guest play of a Board comes with the format's release, and
    // while it is in preview the API answers 404 to anyone but an admin anyway.
    {
      path: "/associations/:quizId/play",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.HIDDEN} children={<AssociationStartRoute />} />
      ),
    },
    {
      // Host mode's Controller (docs/quiz/classroom.md): no header, every pixel for the board.
      path: "/host/:gameId",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: <HomeLayout headerBehavior={HeaderBehavior.HIDDEN} children={<HostController />} />,
    },
    {
      // A Display (ADR 0024): no sign-in, no header — a projector shows only the game.
      path: "/screen",
      element: <HomeLayout headerBehavior={HeaderBehavior.HIDDEN} children={<HostDisplay />} />,
    },
    {
      path: "/associations/play/:sessionId",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.HIDDEN} children={<AssociationGamePage />} />
      ),
    },
    {
      path: "/associations/results/:sessionId",
      loader: userAuthLoader(queryClient),
      errorElement: <DashboardErrorElement />,
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.OVERLAY_SOLID} children={<AssociationResultsPage />} />
      ),
    },
    {
      path: "/quiz/results/:sessionId/review",
      errorElement: <DashboardErrorElement />,
      loader: quizResultsLoader(queryClient),
      element: (
        <>
          <HomeLayout
            children={<QuizResultsRouteWrapper />}
            headerBehavior={HeaderBehavior.OVERLAY_SOLID}
          />
        </>
      ),
    },
    {
      path: "/signup",
      element: <RedirectIfLoggedIn component={<Signup />} />,
    },
    {
      // Public: opened from the inbox by someone who cannot sign in. Both password-reset routes
      // are anonymous for the same reason the confirm-email one is — requiring a session would
      // defeat the entire feature.
      path: "/forgot-password",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <ForgotPassword />
        </HomeLayout>
      ),
    },
    {
      path: "/reset-password",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <ResetPassword />
        </HomeLayout>
      ),
    },
    {
      // Public: the email-confirmation link is opened from the inbox, possibly while logged out.
      path: "/confirm-email",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <ConfirmEmail />
        </HomeLayout>
      ),
    },
    {
      // Public for the same reason: the link is opened from the NEW inbox, maybe on a device that
      // isn't signed in. See docs/auth/account-identity-changes.md.
      path: "/confirm-email-change",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <ConfirmEmailChange />
        </HomeLayout>
      ),
    },
    {
      // Public: the copyright policy and the takedown form — a rights holder has no account
      // (docs/media/copyright.md). The terms are linked from sign-up.
      path: "/copyright",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <CopyrightPage />
        </HomeLayout>
      ),
    },
    {
      path: "/terms",
      element: (
        <HomeLayout headerBehavior={HeaderBehavior.DEFAULT}>
          <TermsPage />
        </HomeLayout>
      ),
    },
    {
      path: "/login",
      element: <RedirectIfLoggedIn component={<Login />} />,
    },
    {
      path: "/access-denied",
      element: <AccessDeniedPage />,
    },
    {
      path: "/go/dashboard",
      loader: dashboardEntryLoader(queryClient),
      errorElement: <DashboardErrorElement />,
    },
    {
      path: "/dashboard/*",
      element: (
        <AppRoot
          basePath="/dashboard"
          navItems={adminDashboardNavButtons}
          fullWidthPaths={[
            // Prefix-matched by DashboardLayout, so this also covers .../create-quiz/ai.
            "/dashboard/quizzes/create-quiz",
            "/dashboard/quizzes/edit-quiz",
          ]}
          // No header at all — the AI wizard needs those 77px for its Generate button
          // (ADR 0002). Only the AI routes qualify: focus mode removes Back/Home/account,
          // so a route needs its own in-page Back, and the manual creator and the edit
          // form don't have one.
          focusPaths={["/dashboard/quizzes/create-quiz/ai"]}
        />
      ),
      id: "dashboardRoot",
      loader: adminAuthLoader(queryClient), // was userAuthLoader — admins only
      errorElement: <DashboardErrorElement />,
      children: [
        {
          index: true,
          element: <Navigate to="/dashboard/questions" replace />,
        },
        {
          path: "application",
          lazy: async () => {
            const { Application } =
              await import("../pages/Dashboard/Pages/Application/Application");
            return { Component: Application };
          },
        },
        {
          path: "questions",
          lazy: async () => {
            const { Questions } = await loadQuestionsPage();
            return { Component: Questions };
          },
          // Starts the lookups and page 1 next to the chunk; doesn't wait (dashboard-prefetch.ts).
          loader: dashboardListLoader(queryClient, prefetchQuestionsPageData),
        },
        {
          // The moderators' queue of viewer reports (docs/media/moderation.md). The API checks
          // moderation:manage; the nav offers it to Admin and SuperAdmin.
          path: "reports",
          lazy: async () => {
            const { ModerationReports } = await import("../pages/Dashboard/Pages/Reports/ModerationReports");
            return { Component: ModerationReports };
          },
        },
        {
          path: "categories",
          lazy: async () => {
            const { CategoryView } =
              await import("../pages/Dashboard/Pages/Question/Entities/Categories/Components/category-view");
            return { Component: CategoryView };
          },
        },
        {
          path: "difficulties",
          lazy: async () => {
            const { DifficultyView } =
              await import("../pages/Dashboard/Pages/Question/Entities/Difficulty/Components/difficulty-view");
            return { Component: DifficultyView };
          },
        },
        {
          path: "languages",
          lazy: async () => {
            const { LanguagesView } =
              await import("../pages/Dashboard/Pages/Question/Entities/Language/components/language-view");
            return { Component: LanguagesView };
          },
        },
        // {
        //   path: "questions/:questionId",
        //   lazy: async () => {
        //     const { QuestionRoute } = await import(
        //       "../pages/Dashboard/Pages/Question/Question"
        //     );
        //     return { Component: QuestionRoute };
        //   },
        //   loader: async (args: LoaderFunctionArgs) => {
        //     const { questionLoader } = await import(
        //       "../pages/Dashboard/Pages/Question/Question"
        //     );
        //     return questionLoader(queryClient)(args);
        //   },
        // },
        {
          path: "quizzes",
          lazy: async () => {
            const { Quizzes } = await loadQuizzesPage();
            return { Component: Quizzes };
          },
          loader: dashboardListLoader(queryClient, prefetchQuizzesPageData),
        },
        {
          // The route component mounts QuizQuestionProvider itself, after reading any stored
          // draft — so the builder's first render already has the user's unfinished work in
          // it, rather than an Effect copying it in afterwards.
          // See docs/quiz/quiz-draft-persistence.md.
          path: "quizzes/create-quiz",
          element: <CreateQuizRoute />,
        },
        {
          // Bare `/ai` is no longer a screen — the generation mode lives in the URL now, so
          // the wizard never has to render a tab strip to ask for it. Kept as a redirect
          // because it is the path every existing link, bookmark and story used.
          path: "quizzes/create-quiz/ai",
          element: (
            <Navigate to="/dashboard/quizzes/create-quiz/ai/topic" replace />
          ),
        },
        {
          // AI-assisted creation, topic mode. The wizard mounts QuizQuestionProvider itself
          // once the generated questions are parsed, so it can seed them as initialQuestions.
          path: "quizzes/create-quiz/ai/topic",
          element: <RequireAi><AiQuizWizard /></RequireAi>,
        },
        {
          // The same wizard in Source mode — `useAiQuizDraft` reads the mode off this segment.
          // Registered whether or not the server allows the mode: when it doesn't, the page
          // says so and offers the topic wizard, which beats a 404 for an old bookmark. The
          // method dialog only offers it when it's open (`sourceModeEnabled` on ai-quota).
          path: "quizzes/create-quiz/ai/material",
          element: <RequireAi><AiQuizWizard /></RequireAi>,
        },
        {
          // The same feature with the model swapped for the user's own: copy a prompt out,
          // paste the reply back. A sibling route rather than a panel inside the wizard —
          // docs/quiz/ai-quiz-two-paths.md. Mounts its own provider the same way.
          path: "quizzes/create-quiz/ai/own",
          element: <RequireAi><OwnAiQuiz /></RequireAi>,
        },
        {
          // A quiz built from a Wikidata fact pack — no model (docs/quiz/fact-quizzes.md). Under
          // ai/ for the same review handoff and draft hook as its siblings.
          path: "quizzes/create-quiz/ai/facts",
          element: <RequireAi><FactQuiz /></RequireAi>,
        },
        {
          // The Associations board builder (docs/quiz/associations.md, "Authoring"). Under
          // create-quiz/ so the layout's full-width prefix match covers it with no new entry.
          path: "quizzes/create-quiz/associations",
          lazy: async () => {
            const { CreateAssociationQuizRoute } = await import(
              "../pages/Dashboard/Pages/Quiz/components/Association-Board-Form/association-board-routes"
            );
            return { Component: CreateAssociationQuizRoute };
          },
        },
        {
          // Editing a board. Under edit-quiz/ for the same full-width reason; `quizEditPath`
          // (quiz-paths.ts) is how every Edit link picks this over the Classic editor.
          path: "quizzes/edit-quiz/:quizId/board",
          lazy: async () => {
            const { EditAssociationQuizRoute } = await import(
              "../pages/Dashboard/Pages/Quiz/components/Association-Board-Form/association-board-routes"
            );
            return { Component: EditAssociationQuizRoute };
          },
        },
        {
          // Edit mode of the same form — the wrapper loads the quiz + its questions
          // and mounts QuizQuestionProvider itself (seeded with the existing questions).
          path: "quizzes/edit-quiz/:quizId",
          lazy: async () => {
            const { EditQuizRoute } =
              await import("../pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/edit-quiz");
            return { Component: EditQuizRoute };
          },
          // Fetches the quiz + questions alongside the chunk, so the editor opens filled in.
          loader: quizEditLoader(queryClient),
        },
        {
          path: "quiz/:quizId",
          lazy: async () => {
            const { QuizRoute } =
              await import("../pages/Dashboard/Pages/Quiz/Quiz");
            return { Component: QuizRoute };
          },
          loader: quizLoader(queryClient),
        },
        {
          path: "permissions",
          lazy: async () => {
            const { Permissions } =
              await import("../pages/Dashboard/Pages/Permissions/Permissions");
            return { Component: Permissions };
          },
        },
        {
          path: "invite-codes",
          lazy: async () => {
            const { InviteCodes } =
              await import("../pages/Dashboard/Pages/InviteCodes/InviteCodes");
            return { Component: InviteCodes };
          },
        },
        {
          path: "teacher-requests",
          lazy: async () => {
            const { TeacherRequests } =
              await import("../pages/Dashboard/Pages/TeacherRequests/TeacherRequests");
            return { Component: TeacherRequests };
          },
        },
        {
          path: "audit-logs",
          lazy: async () => {
            const { AuditLog } =
              await import("../pages/Dashboard/Pages/AuditLog/AuditLog");
            return { Component: AuditLog };
          },
        },
        {
          path: "users",
          lazy: async () => {
            const { Users } =
              await import("../pages/Dashboard/Pages/User/Users");
            return { Component: Users };
          },
          loader: async (args) => {
            const auth = await permissionAuthLoader(queryClient, ["user:view"])(
              args,
            );
            if (auth instanceof Response) return auth; // redirect — stop here
            const { usersLoader } = await import("../loaders/users.loader");
            return usersLoader(queryClient)(); // ← note the extra ()
          },
        },
        {
          path: "*",
          lazy: async () => {
            const { NotFoundRoute } =
              await import("../pages/UtilityPages/NotFound/Not-Found");
            return { Component: NotFoundRoute };
          },
        },
      ],
    },
    {
      path: "/my-dashboard",
      id: "myDashboardRoot",
      errorElement: <DashboardErrorElement />,
      loader: userAuthLoader(queryClient),
      element: (
        <AppRoot
          basePath="/my-dashboard"
          navItems={userDashboardNavButtons}
          fullWidthPaths={["/my-dashboard/quizzes/create", "/my-dashboard/quizzes/edit"]}
          // See the admin tree above — same rule, same reason (ADR 0002).
          focusPaths={["/my-dashboard/quizzes/create/ai"]}
        />
      ),
      children: [
        {
          // Was /my-dashboard/profile — that path now redirects into the overlay, so
          // pointing the index at it would bounce between the two forever.
          index: true,
          element: <Navigate to="/my-dashboard/quizzes" replace />,
        },
        {
          // Retired: account details moved into the overlay (docs/development/account-overlay.md).
          // Kept as a redirect so old links and bookmarks still land somewhere sensible.
          // Targets /quizzes, not /my-dashboard: the index route redirects and would
          // drop the ?settings= query, closing the overlay the instant it opened.
          path: "profile",
          element: <SettingsRedirect section="account" to="/my-dashboard/quizzes" />,
        },
        {
          path: "questions",
          lazy: async () => {
            const { MyQuestions } =
              await import("../pages/UserDashboard/MyQuestions");
            return { Component: MyQuestions };
          },
        },
        {
          path: "quizzes",
          lazy: async () => {
            const { MyQuizzes } =
              await import("../pages/UserDashboard/MyQuizzes");
            return { Component: MyQuizzes };
          },
        },
        {
          // The owner's quiz page — the same component as the admin dashboard's `quiz/:quizId`,
          // which links within whichever dashboard it is in (quiz-paths.ts, `quizViewPath`).
          path: "quiz/:quizId",
          lazy: async () => {
            const { QuizRoute } =
              await import("../pages/Dashboard/Pages/Quiz/Quiz");
            return { Component: QuizRoute };
          },
          loader: quizLoader(queryClient),
        },
        {
          path: "history",
          lazy: async () => {
            const { MyQuizHistory } =
              await import("../pages/UserDashboard/MyQuizHistory");
            return { Component: MyQuizHistory };
          },
        },
        {
          path: "friends",
          lazy: async () => {
            const { FriendsPage } = await import("../pages/UserDashboard/FriendsPage");
            return { Component: FriendsPage };
          },
        },
        {
          path: "host",
          lazy: async () => {
            const { HostSetupPage } = await import("../pages/Classroom/host/HostSetupPage");
            return { Component: HostSetupPage };
          },
        },
        {
          path: "hosted-games",
          lazy: async () => {
            const { HostedGamesPage } = await import("../pages/Classroom/HostedGamesPage");
            return { Component: HostedGamesPage };
          },
        },
        {
          // Classroom (docs/quiz/classroom.md). Teacher or SuperAdmin (HOST_ROLES): the API refuses
          // everyone else, and the nav only offers these to them.
          path: "classes",
          lazy: async () => {
            const { ClassesPage } = await import("../pages/Classroom/ClassesPage");
            return { Component: ClassesPage };
          },
        },
        {
          // Wrong-answer reports on the author's own content (docs/media/moderation.md).
          path: "reports",
          lazy: async () => {
            const { ReceivedReports } = await import("../pages/UserDashboard/ReceivedReports");
            return { Component: ReceivedReports };
          },
        },
        {
          // Same as the admin dashboard's create route — see the note there.
          path: "quizzes/create",
          element: <CreateQuizRoute />,
        },
        {
          // Same redirect as the admin dashboard — see the note there.
          path: "quizzes/create/ai",
          element: <Navigate to="/my-dashboard/quizzes/create/ai/topic" replace />,
        },
        {
          path: "quizzes/create/ai/topic",
          element: <RequireAi><AiQuizWizard /></RequireAi>,
        },
        {
          // Source mode — see the note on the admin dashboard's twin.
          path: "quizzes/create/ai/material",
          element: <RequireAi><AiQuizWizard /></RequireAi>,
        },
        {
          path: "quizzes/create/ai/own",
          element: <RequireAi><OwnAiQuiz /></RequireAi>,
        },
        {
          path: "quizzes/create/ai/facts",
          element: <RequireAi><FactQuiz /></RequireAi>,
        },
        {
          // Owners edit their own quizzes here. The admin dashboard's edit routes are admin-only
          // (its loader 404s everyone else), so until 2026-09-23 a player could create a quiz
          // but never change it. Same components as the admin routes; the API lets the owner
          // (or an admin) save. `quizEditPath(quiz, "/my-dashboard")` builds these links.
          path: "quizzes/edit/:quizId",
          lazy: async () => {
            const { EditQuizRoute } = await import(
              "../pages/Dashboard/Pages/Quiz/components/Create-Quiz-Form/edit-quiz"
            );
            return { Component: EditQuizRoute };
          },
          loader: quizEditLoader(queryClient),
        },
        {
          path: "quizzes/edit/:quizId/board",
          lazy: async () => {
            const { EditAssociationQuizRoute } = await import(
              "../pages/Dashboard/Pages/Quiz/components/Association-Board-Form/association-board-routes"
            );
            return { Component: EditAssociationQuizRoute };
          },
        },
        {
          // Same board builder as the admin dashboard — see the note there.
          path: "quizzes/create/associations",
          lazy: async () => {
            const { CreateAssociationQuizRoute } = await import(
              "../pages/Dashboard/Pages/Quiz/components/Association-Board-Form/association-board-routes"
            );
            return { Component: CreateAssociationQuizRoute };
          },
        },
        {
          // Retired alongside `profile` above — settings are overlay sections now.
          path: "settings",
          element: <SettingsRedirect section="appearance" to="/my-dashboard/quizzes" />,
        },
        {
          path: "*",
          lazy: async () => {
            const { NotFoundRoute } =
              await import("../pages/UtilityPages/NotFound/Not-Found");
            return { Component: NotFoundRoute };
          },
        },
      ],
    },
    {
      // Legacy standalone profile page — now the overlay's account section.
      path: "my-profile",
      element: <SettingsRedirect section="account" />,
    },
    {
      // Pretty entry points: /settings and /settings/:section open the overlay over the
      // home page. The overlay itself is query-driven (see use-account-overlay.ts).
      path: "settings",
      element: <SettingsRedirect />,
    },
    {
      path: "settings/:section",
      element: <SettingsRedirect />,
    },
    {
      // Scaffolded public profile — not linked from anywhere in the UI yet.
      path: "/users/:userId",
      element: (
        <HomeLayout
          headerBehavior={HeaderBehavior.DEFAULT}
          children={<UserProfile />}
        />
      ),
    },
    {
      path: "*",
      lazy: async () => {
        const { NotFoundRoute } =
          await import("../pages/UtilityPages/NotFound/Not-Found");
        return { Component: NotFoundRoute };
      },
    },
      ],
    },
  ]);

export function AppRouter() {
  const queryClient = useQueryClient();

  const router = useMemo(() => createAppRouter(queryClient), [queryClient]);

  return <RouterProvider router={router} />;
}
