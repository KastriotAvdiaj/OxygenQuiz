import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Gamepad2, Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { BlobLoader } from "@/components/ui";
import { useUser } from "@/lib/Auth";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  QuizHistoryFilterButton,
  QuizHistoryResults,
  useQuizHistory,
} from "@/pages/UserRelated/Profile/components/QuizHistoryList";
import { HISTORY_SORT_LABELS, QuizHistoryFilterPanel } from "@/pages/UserRelated/Profile/components/quiz-history-filters";
import { QuizSortSelect } from "@/pages/Quiz/components/quiz-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HistoryEmpty, HistoryPanel, MultiplayerSummary, SinglePlayerSummary } from "./history-parts";
import { MultiplayerHistory } from "./multiplayer-history";
import { SinglePlayerSessions } from "./single-player-history";

/**
 * Two tabs, because the two kinds of play are different lists (decided 2026-10-11;
 * docs/quiz/user-stats-history.md § "Two tabs"). A single-player session is a row with a score, a
 * duration and a status, and is searched and filtered like one. A lobby is several matches against
 * the same people and has none of those as a single value — so it gets its own rows, one per
 * lobby, and its matches are left out of the first tab rather than listed twice.
 */
type HistoryTab = "single" | "multiplayer";
const HISTORY_TABS: { value: HistoryTab; label: string }[] = [
  { value: "single", label: "Single player" },
  { value: "multiplayer", label: "Multiplayer" },
];

/**
 * `/my-dashboard/history` — the signed-in user's full play history.
 *
 * This is the destination for the "View quiz history" button in the account overlay's Quiz
 * Stats panel. The split is deliberate: the overlay is something you glance at and dismiss,
 * so it holds the aggregate numbers only, while history is a list you scroll, paginate and
 * click into — a workspace task, and the dashboard is the workspace.
 *
 * Each tab opens with its own totals, then its plays in one panel under day headings — rows, not the
 * profile's table (docs/quiz/user-stats-history.md, "The dashboard's rows"). Filters, search
 * included, are in a sticky sidebar from `lg` up and in a sheet below it, as on My Quizzes. The
 * state is the profile's (`useQuizHistory` and friends in QuizHistoryList.tsx).
 * A row opens in a panel beside the list (play-review-panel.tsx).
 */
export const MyQuizHistory = () => {
  const { data: user } = useUser();

  return (
    <div className="container mx-auto py-8 px-4 md:px-0">
      {/* The route is behind `userAuthLoader`, so an absent user here means the profile
          request is still in flight rather than a signed-out visitor. */}
      {user?.id ? (
        <HistoryPage userId={user.id} />
      ) : (
        <div className="flex justify-center items-center py-16">
          <BlobLoader size="md" />
        </div>
      )}
    </div>
  );
};

/**
 * One header and one `Tabs` for both tabs, so switching only swaps what is under the tabs. Each
 * tab used to render its own header and its own tab control, and because the control was
 * remounted on every switch its pill had nothing to slide from. The single-player history state lives here too, so its filters and page survive
 * a trip to the other tab.
 */
const HistoryPage = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  // In the URL, so a refresh with a match open comes back to the matches it belongs to, and a
  // match's results page can link here.
  const [params, setParams] = useSearchParams();
  const tab: HistoryTab = params.get("tab") === "multiplayer" ? "multiplayer" : "single";
  const setTab = (next: HistoryTab) => setParams(next === "single" ? {} : { tab: next }, { replace: true });
  // Matches are the other tab's, listed by lobby — so this list leaves them out.
  const history = useQuizHistory(userId, { singlePlayerOnly: true });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const total = history.sessionsQuery.data?.totalItems;

  // Two surfaces: beside the list's panel the panel wears the card's own colour and border, so the
  // two read as one workspace (a dashboard card is `bg-card`, CLAUDE.md); in the drawer it sits on
  // the sheet's background.
  const filterPanel = (surface: "card" | "sheet") => (
    <QuizHistoryFilterPanel
      lookups={history.lookups}
      state={history.filters}
      showSearch
      className={surface === "card" ? "border-foreground/15 bg-card shadow-none dark:border-foreground/30" : "bg-background"}
    />
  );

  return (
    <>
      <div className="flex justify-between items-center gap-4 mb-6">
        <h1 className="text-3xl font-bold">Quiz History</h1>
        <AnimatePresence initial={false}>
          {tab === "single" && !history.hasNoPlays && (
            <motion.div
              key="filters"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="lg:hidden"
            >
              <QuizHistoryFilterButton
                count={history.filters.activeCount}
                onClick={() => setFiltersOpen(true)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Tabs variant="muted" value={tab} onValueChange={(value) => setTab(value as HistoryTab)}>
        <TabsList aria-label="Which plays to list" className="mb-6">
          {HISTORY_TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="single" className="mt-0">
          <SinglePlayerSummary userId={userId} />
          {history.hasNoPlays ? (
            <HistoryEmpty
              icon={Gamepad2}
              title="No quizzes played yet"
              text="Play one and it shows up here, with your score and every answer."
              action={
                <LiftedButton onClick={() => navigate("/choose-quiz")} className="flex items-center gap-2">
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Find a quiz
                </LiftedButton>
              }
            />
          ) : (
            <div className="flex gap-6 items-start">
              <div className="flex-1 min-w-0">
                <HistoryPanel
                  count={total === undefined ? undefined : `${total.toLocaleString()} ${total === 1 ? "play" : "plays"}`}
                  action={
                    <QuizSortSelect
                      label="Sort plays"
                      value={history.filters.sort}
                      onValueChange={history.filters.setSort}
                      options={HISTORY_SORT_LABELS}
                      className="w-[165px]"
                    />
                  }
                >
                  <QuizHistoryResults
                    history={history}
                    renderSessions={(sessions) => (
                      <SinglePlayerSessions
                        sessions={sessions}
                        byDay={history.filters.sort === "newest" || history.filters.sort === "oldest"}
                      />
                    )}
                  />
                </HistoryPanel>
              </div>

              {/* Same sticky sidebar as My Quizzes. */}
              <aside className="hidden lg:block w-80 xl:w-[350px] shrink-0 sticky top-6 self-start max-h-[calc(100vh-3rem)] overflow-y-auto pl-1">
                {filterPanel("card")}
              </aside>
            </div>
          )}
        </TabsContent>

        <TabsContent value="multiplayer" className="mt-0">
          <MultiplayerSummary />
          <MultiplayerHistory userId={userId} />
        </TabsContent>
      </Tabs>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" className="w-[350px] sm:max-w-md overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          {filterPanel("sheet")}
        </SheetContent>
      </Sheet>
    </>
  );
};
