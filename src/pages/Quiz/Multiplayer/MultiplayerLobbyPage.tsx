import { useCallback } from "react";
import { useParams } from "react-router-dom";
import { useLobbyConnection } from "./hooks/use-lobby-connection";
import { useLobbyChat } from "./hooks/use-lobby-chat";
import { useChatUnread } from "./hooks/use-chat-unread";
import { useDisclosure } from "@/hooks/use-disclosure";
import { useMatch } from "./hooks/use-match";
import { MultiplayerGame } from "./components/game/MultiplayerGame";
import { QuizSelectionDialog } from "./components/lobby/quiz-selection-dialog";
import { LobbyChat } from "./components/lobby/lobby-chat";
import { LeaveLobbyDialog } from "./components/lobby/leave-lobby-dialog";
import { LobbyPageView } from "./LobbyPageView";
import { useAssociationMatch } from "../Associations/duel/use-association-match";
import { DuelGame } from "../Associations/duel/duel-game";
import { mySeatIn } from "../Associations/duel/duel-model";
import { useUser } from "@/lib/Auth";
import { useLobbyMatches } from "./api/matches";
import { MatchReviewDialog } from "./components/review/match-review-dialog";

interface MultiplayerLobbyPageProps {
  mode?: "create" | "join";
}

/**
 * One mount per room. React Router keeps this component when a player in one lobby accepts an
 * invite to another, and the join runs once per mount, so without the key they would stay put.
 */
export const MultiplayerLobbyPage = (props: MultiplayerLobbyPageProps) => {
  const { sessionId } = useParams();
  return <LobbyRoom key={sessionId} {...props} />;
};

const LobbyRoom = ({
  mode = "join",
}: MultiplayerLobbyPageProps) => {
  const {
    username,
    sessionId,
    setSessionId,
    hasJoined,
    participants,
    maxPlayers,
    copied,
    isJoining,
    joinError,
    isConnected,
    isHost,
    isReady,
    canStartQuiz,
    hasSelectedQuiz,
    selectedQuiz,
    showLeaveDialog,
    confirmNavigation,
    cancelNavigation,
    handleJoinSession,
    handleLeaveSession,
    handleCopyInvite,
    handleToggleReady,
    handleStartQuiz,
    handleSelectQuiz,
    handleSuggestQuiz,
  } = useLobbyConnection({ mode });

  const {
    isOpen: isQuizSelectOpen,
    open: openQuizSelect,
    close: closeQuizSelect,
  } = useDisclosure();

  // Manual leave confirmation (for the Leave button in the info bar)
  const {
    isOpen: isManualLeaveOpen,
    open: openManualLeave,
    close: closeManualLeave,
  } = useDisclosure();

  // The review of this lobby's matches (docs/quiz/multiplayer.md §7.6). One dialog, two ways in:
  // the match's end screen and the Room panel. The count is the same query the dialog reads.
  const {
    isOpen: isReviewOpen,
    open: openReview,
    close: closeReview,
  } = useDisclosure();
  const userId = useUser().data?.id;
  const { data: lobbyMatches } = useLobbyMatches({ roomCode: sessionId, enabled: hasJoined });
  const reviewDialog = (
    <MatchReviewDialog
      isOpen={isReviewOpen}
      onClose={closeReview}
      roomCode={sessionId}
      userId={userId}
    />
  );

  // The chat window under `lg`. Chat is an always-open panel on desktop, so this only drives the phone
  // layout — but the unread count has to know about it either way.
  const {
    isOpen: isChatOpen,
    open: openChat,
    close: closeChat,
  } = useDisclosure();

  // The chat subscription lives HERE, not in the chat component. LobbyPageView renders the
  // composer twice (desktop panel + window under `lg`) and useLobbyChat registers handlers on the
  // shared SignalR connection whose cleanup removes them globally — two subscribed copies would
  // mean unmounting either one silently killed the other. Hoisting it makes the duplicate render
  // harmless. See docs/RESPONSIVE.md.
  const {
    messages: chatMessages,
    send: sendChatMessage,
    typing,
    notifyTyping,
  } = useLobbyChat(sessionId);

  // Visibility here means "the window is open" and nothing more. On desktop chat is always on
  // screen so the count is meaningless — but the button carrying the badge is `lg:hidden`, so a
  // count nobody can see costs nothing. Deliberately no breakpoint check: the lobby used to carry
  // a `useIsCompactLayout` hook for exactly this kind of question and it was deleted in the
  // panel-board redesign (docs/RESPONSIVE.md). Not worth reintroducing to hide a hidden number.
  const chatUnreadCount = useChatUnread({
    messages: chatMessages,
    username,
    isVisible: isChatOpen,
  });

  const handleChatOpenChange = useCallback(
    (open: boolean) => (open ? openChat() : closeChat()),
    [openChat, closeChat],
  );

  const handleConfirmManualLeave = useCallback(() => {
    closeManualLeave();
    handleLeaveSession();
  }, [closeManualLeave, handleLeaveSession]);

  // Live match state (driven by server events). When a match is running we replace the lobby
  // UI with the game view; exiting returns to the lobby so players can play again.
  const match = useMatch({ sessionId, username });
  // The Associations Duel, when the pick is a Board (docs/quiz/associations.md §10). Its own hook
  // and its own events — the two never both run, and never share an event name.
  const duel = useAssociationMatch(sessionId);
  if (duel.isActive) {
    return (
      <>
        <DuelGame
          phase={duel.phase}
          countdownSeconds={duel.countdownSeconds}
          view={duel.view}
          receivedAtMs={duel.receivedAtMs}
          lastUpdate={duel.lastUpdate}
          mySeat={duel.view ? mySeatIn(duel.view, username) : null}
          onOpenTile={duel.openTile}
          onGuess={duel.guess}
          onPass={duel.pass}
          onExit={duel.reset}
        />
        {/* Every render branch needs the leave dialog — see the note in the Classic branch. */}
        <LeaveLobbyDialog
          isOpen={showLeaveDialog}
          isHost={isHost}
          inMatch
          inDuel={duel.phase !== "ended"}
          onConfirm={confirmNavigation}
          onCancel={cancelNavigation}
        />
      </>
    );
  }

  if (match.isActive) {
    return (
      <>
        <MultiplayerGame
          username={username}
          match={match}
          onExit={match.reset}
          onReview={openReview}
          participants={participants}
        />
        {reviewDialog}

        {/* The navigation blocker is armed by `useLobbyConnection` for as long as you're in the
            session — including mid-match — but the dialog that explains it used to live only
            inside <LobbyPageView>, on the other side of this early return. So during a match,
            clicking a header link armed the blocker, rendered nothing, and left it stuck in
            "blocked" with no way to proceed or reset. Every further click produced a fresh
            blocker object and another render of this whole subtree, which is what froze the
            question timer (see quiz-timer.tsx). A blocked navigation must always have a visible
            way out: if you add another render branch to this page, it needs this dialog too. */}
        <LeaveLobbyDialog
          isOpen={showLeaveDialog}
          isHost={isHost}
          inMatch
          onConfirm={confirmNavigation}
          onCancel={cancelNavigation}
        />
      </>
    );
  }

  return (
    <>
      {reviewDialog}
      <LobbyPageView
        mode={mode}
        username={username}
        sessionId={sessionId}
        hasJoined={hasJoined}
        participants={participants}
        maxPlayers={maxPlayers}
        copied={copied}
        isJoining={isJoining}
        joinError={joinError}
        isConnected={isConnected}
        isHost={isHost}
        isReady={isReady}
        canStartQuiz={canStartQuiz}
        hasSelectedQuiz={hasSelectedQuiz}
        selectedQuiz={selectedQuiz}
        onSessionIdChange={setSessionId}
        onJoin={handleJoinSession}
        onCopyInvite={handleCopyInvite}
        onLeave={openManualLeave}
        reviewableMatchCount={lobbyMatches?.length ?? 0}
        onOpenReview={openReview}
        onToggleReady={handleToggleReady}
        onStartQuiz={handleStartQuiz}
        onOpenQuizSelect={openQuizSelect}
        quizSelectionDialogSlot={
          <QuizSelectionDialog
            isOpen={isQuizSelectOpen}
            onClose={closeQuizSelect}
            onSelectQuiz={isHost ? handleSelectQuiz : handleSuggestQuiz}
            purpose={isHost ? "pick" : "suggest"}
            selectedQuiz={selectedQuiz}
          />
        }
        renderChat={(shell) => (
          <LobbyChat
            shell={shell}
            messages={chatMessages}
            username={username}
            participants={participants}
            typing={typing}
            onTyping={notifyTyping}
            onSend={sendChatMessage}
            selectedQuizId={selectedQuiz?.id}
            onPickQuiz={isHost ? handleSelectQuiz : undefined}
          />
        )}
        chatUnreadCount={chatUnreadCount}
        isChatOpen={isChatOpen}
        onChatOpenChange={handleChatOpenChange}
        navGuardLeaveDialog={{
          isOpen: showLeaveDialog,
          onConfirm: confirmNavigation,
          onCancel: cancelNavigation,
        }}
        manualLeaveDialog={{
          isOpen: isManualLeaveOpen,
          onConfirm: handleConfirmManualLeave,
          onCancel: closeManualLeave,
        }}
      />
    </>
  );
};
