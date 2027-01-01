import type { Decorator, Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import { fn } from "@storybook/test";
import { LobbyPageView } from "./LobbyPageView";
import { QuizSelectionDialogView } from "./components/lobby/quiz-selection-dialog-view";
import { LobbyChatView, type LobbyChatViewProps } from "./components/lobby/lobby-chat-view";
import { LobbyChatMessenger } from "./components/lobby/lobby-chat-messenger";
import type { ChatShell } from "./components/lobby/lobby-chat";
import type { Participant } from "./hooks/use-lobby-connection";
import type { QuizSummaryDTO, SelectedQuiz } from "@/types/quiz-types";
import type { LobbyChatMessage } from "./hooks/use-lobby-chat";

/**
 * The whole pre-match lobby, end to end — every step from "enter a room code" through the
 * waiting room, without a backend. LobbyPageView is presentational (see its own docblock);
 * the real MultiplayerLobbyPage wires it to useLobbyConnection/useMatch/SignalR. The two
 * still-live pieces (quiz picker, chat) are swapped for their *View counterparts via the
 * quizSelectionDialogSlot/renderChat props, same idea as MultiplayerGame.stories.tsx faking `match`.
 */

const demoAvatar =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#f59e0b"/><circle cx="32" cy="24" r="12" fill="#fff"/><path d="M12 56c0-12 9-20 20-20s20 8 20 20" fill="#fff"/></svg>'
  );

const solo: Participant[] = [
  { username: "You", isHost: true, isReady: false, profileImageUrl: null },
];

const mixedReady: Participant[] = [
  { username: "You", isHost: true, isReady: true, profileImageUrl: null },
  { username: "Ada", isHost: false, isReady: true, profileImageUrl: demoAvatar },
  { username: "Linus", isHost: false, isReady: false, profileImageUrl: null },
];

const allReady: Participant[] = [
  { username: "You", isHost: true, isReady: true, profileImageUrl: null },
  { username: "Ada", isHost: false, isReady: true, profileImageUrl: demoAvatar },
];

const guestRoster: Participant[] = [
  { username: "Ada", isHost: true, isReady: true, profileImageUrl: demoAvatar },
  { username: "You", isHost: false, isReady: false, profileImageUrl: null },
];

// The host's pick as it arrives over SignalR. Category/difficulty are display labels the
// Game Settings panel renders as chips.
const chemistryQuiz: SelectedQuiz = {
  id: "1",
  title: "Chemistry Basics",
  category: "Science",
  difficulty: "Medium",
  questionCount: 12,
  timeLimitInSeconds: 250,
};

const quizzes: QuizSummaryDTO[] = [
  {
    id: 1,
    title: "Chemistry Basics",
    category: "Science",
    difficulty: "Medium",
    language: "English",
    gradient: true,
    colorPaletteJson: JSON.stringify(["#6366f1"]),
    timeLimitInSeconds: 20,
    status: "Public",
    format: "Classic",
    createdAt: new Date().toISOString(),
    questionCount: 12,
    user: "Ada",
  },
  {
    id: 2,
    title: "World Capitals",
    category: "Geography",
    difficulty: "Easy",
    language: "English",
    gradient: true,
    colorPaletteJson: JSON.stringify(["#10b981"]),
    timeLimitInSeconds: 20,
    status: "Public",
    format: "Classic",
    createdAt: new Date().toISOString(),
    questionCount: 20,
    user: "Linus",
  },
];

const closedQuizSelectionDialog = (
  <QuizSelectionDialogView
    isOpen={false}
    onClose={fn()}
    selectedQuiz={null}
    scope="public"
    onScopeChange={fn()}
    searchQuery=""
    onSearchChange={fn()}
    resultCount={quizzes.length}
    onClearFilters={fn()}
    facetCount={0}
    categories={[]}
    difficulties={[]}
    languages={[]}
    selections={{ categoryIds: [], difficultyIds: [], languageIds: [] }}
    onSetFacet={fn()}
    isLoading={false}
    quizzes={quizzes}
    onSelectQuiz={fn()}
    onPageChange={fn()}
  />
);

const openQuizSelectionDialog = (
  <QuizSelectionDialogView
    isOpen
    onClose={fn()}
    selectedQuiz={null}
    scope="public"
    onScopeChange={fn()}
    searchQuery=""
    onSearchChange={fn()}
    resultCount={quizzes.length}
    onClearFilters={fn()}
    facetCount={0}
    categories={[]}
    difficulties={[]}
    languages={[]}
    selections={{ categoryIds: [], difficultyIds: [], languageIds: [] }}
    onSetFacet={fn()}
    isLoading={false}
    quizzes={quizzes}
    onSelectQuiz={fn()}
    onPageChange={fn()}
  />
);

const chatStory = (props: LobbyChatViewProps) => (shell: ChatShell) =>
  shell === "window" ? <LobbyChatMessenger {...props} onLike={fn()} /> : <LobbyChatView {...props} />;

const emptyChat = chatStory({
  messages: [],
  username: "You",
  draft: "",
  sending: false,
  onDraftChange: fn(),
  onSubmit: fn(),
});

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

const conversation: LobbyChatMessage[] = [
  { username: "System", text: "Ada joined the lobby", sentUtc: minutesAgo(42), isSystem: true },
  { username: "Ada", text: "hey, ready when you are", sentUtc: minutesAgo(41), isSystem: false },
  { username: "You", text: "give me a sec, picking a quiz", sentUtc: minutesAgo(40), isSystem: false },
  { username: "Ada", text: "Suggested a quiz: Chemistry Basics", sentUtc: minutesAgo(3), isSystem: false, suggestedQuiz: chemistryQuiz },
  { username: "Linus", text: "Suggested a quiz: World Capitals", sentUtc: minutesAgo(2), isSystem: false, suggestedQuiz: { id: "2", title: "World Capitals", category: "Geography", difficulty: "Easy", questionCount: 20 } },
];

const populatedChat = chatStory({
  messages: conversation,
  username: "You",
  participants: mixedReady,
  typing: ["Linus"],
  draft: "",
  sending: false,
  onDraftChange: fn(),
  onSubmit: fn(),
  selectedQuizId: "1",
  onPickQuiz: fn(),
});

const noopLeaveDialog = { isOpen: false, onConfirm: fn(), onCancel: fn() };

const meta = {
  // Every story needs this, not just the ones that navigate: the `JoinFailed` state renders a
  // router-dependent node and threw `Cannot destructure property 'basename'` the moment these
  // stories first actually ran — which was when `.storybook/vitest.setup.ts` was created and the
  // `storybook` vitest project could collect for the first time.
  decorators: [((Story) => (
    <MemoryRouter>
      <Story />
    </MemoryRouter>
  )) as Decorator],
  title: "Quiz/Multiplayer/LobbyPageView",
  component: LobbyPageView,
  parameters: { layout: "fullscreen" },
  args: {
    mode: "join",
    username: "You",
    maxPlayers: 6,
    copied: false,
    isJoining: false,
    joinError: null,
    isConnected: true,
    isHost: true,
    isReady: false,
    canStartQuiz: false,
    hasSelectedQuiz: false,
    selectedQuiz: null,
    onSessionIdChange: fn(),
    onJoin: fn(),
    onCopyInvite: fn(),
    onLeave: fn(),
    onToggleReady: fn(),
    onStartQuiz: fn(),
    onOpenQuizSelect: fn(),
    quizSelectionDialogSlot: closedQuizSelectionDialog,
    renderChat: emptyChat,
    chatUnreadCount: 0,
    isChatOpen: false,
    onChatOpenChange: fn(),
    navGuardLeaveDialog: noopLeaveDialog,
    manualLeaveDialog: noopLeaveDialog,
  },
} satisfies Meta<typeof LobbyPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Step 1: not joined yet ─────────────────────────────────────────────────────
export const NotJoinedCreating: Story = {
  args: { mode: "create", hasJoined: false, sessionId: "AB12CD", participants: [] },
};

export const NotJoinedEnteringCode: Story = {
  args: { mode: "join", hasJoined: false, sessionId: "", participants: [] },
};

export const JoinFailed: Story = {
  args: {
    mode: "join",
    hasJoined: false,
    sessionId: "BADCOD",
    participants: [],
    joinError: "Room not found. Check the code and try again.",
  },
};

// ── Step 2: waiting room, as the host ──────────────────────────────────────────
export const HostAloneNoQuiz: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: solo,
    hasSelectedQuiz: false,
  },
};

export const HostQuizSelectedWaitingForReady: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: mixedReady,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    isReady: true,
  },
};

export const HostCanStart: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: allReady,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    isReady: true,
    canStartQuiz: true,
  },
};

// ── Step 2: waiting room, as a guest ───────────────────────────────────────────
export const GuestWaitingForHostToPickQuiz: Story = {
  args: {
    isHost: false,
    hasJoined: true,
    sessionId: "AB12CD",
    participants: guestRoster,
    hasSelectedQuiz: false,
  },
};

export const GuestReadyWaitingForHost: Story = {
  args: {
    isHost: false,
    hasJoined: true,
    sessionId: "AB12CD",
    participants: guestRoster,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    isReady: true,
  },
};

// ── Overlays on top of the lobby ───────────────────────────────────────────────
export const QuizPickerOpen: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: solo,
    hasSelectedQuiz: false,
    quizSelectionDialogSlot: openQuizSelectionDialog,
  },
};

export const LeaveConfirmationOpen: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: mixedReady,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    manualLeaveDialog: { isOpen: true, onConfirm: fn(), onCancel: fn() },
  },
};

// ── A lobby with an active conversation ────────────────────────────────────────
export const WithChatConversation: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: mixedReady,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    renderChat: populatedChat,
  },
};

// ── Mobile: chat lives behind a floating button ────────────────────────────────
// Under `lg` the chat panel drops out of the stacked column entirely. Use the viewport toolbar
// (or Chromatic's mobile viewport) to see the button; at desktop widths it's hidden and the panel
// is back.
export const MobileChatUnread: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    participants: mixedReady,
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
    renderChat: populatedChat,
    chatUnreadCount: 3,
  },
};

/** The badge caps its label rather than growing the button out of round. */
export const MobileChatManyUnread: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: {
    ...MobileChatUnread.args,
    chatUnreadCount: 27,
  },
};

export const MobileChatOpen: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: {
    ...MobileChatUnread.args,
    chatUnreadCount: 0,
    isChatOpen: true,
  },
};

// ── A larger lobby (maxPlayers scaled up from the default 6 to 10) ─────────────
export const ScaledUpToTenPlayers: Story = {
  args: {
    hasJoined: true,
    sessionId: "AB12CD",
    maxPlayers: 10,
    participants: [
      ...mixedReady,
      { username: "Grace", isHost: false, isReady: true, profileImageUrl: null },
      { username: "Turing", isHost: false, isReady: false, profileImageUrl: null },
    ],
    hasSelectedQuiz: true,
    selectedQuiz: chemistryQuiz,
  },
};
