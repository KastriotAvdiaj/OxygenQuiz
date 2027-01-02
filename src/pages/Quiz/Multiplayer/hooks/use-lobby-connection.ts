import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useMultiplayer } from "@/hooks/useMultiplayer";
import { useNotifications } from "@/common/Notifications";
import { useUser } from "@/lib/Auth";
import { useNavigationGuard } from "@/hooks/use-navigation-guard";
import { audio } from "@/lib/audio";
import type { SelectedQuiz } from "@/types/quiz-types";
import { startBlockedReason } from "../utils/lobby-start";
import { generateRoomCode } from "../utils/room-code";

// Re-exported so the lobby's components can keep importing their models from one place.
export type { SelectedQuiz };

export interface Participant {
  /** The account behind the seat — the identity. `username` is only its label in this lobby. */
  userId?: string;
  username: string;
  isReady: boolean;
  isHost: boolean;
  /** Account avatar; null/undefined when the user has none. */
  profileImageUrl?: string | null;
}

interface UseLobbyConnectionOptions {
  mode?: "create" | "join";
}

export const useLobbyConnection = ({ mode = "join" }: UseLobbyConnectionOptions) => {
  const [searchParams] = useSearchParams();
  const params = useParams<{ sessionId?: string }>();
  const { connection, isConnected, rejoinError, joinSession, leaveSession, selectQuiz, suggestQuiz } = useMultiplayer();
  const { addNotification } = useNotifications();
  const { data: user } = useUser();

  // Identity always comes from the logged-in account — the lobby routes are auth-gated,
  // so `user` is present. The host/participant name is therefore the real account username,
  // never free-typed text.
  const accountName = user?.username ?? "";
  // The room code can arrive two ways and both must work identically:
  //   • route param  — /multiplayer/lobby/:sessionId  (the Join dialog + create flow navigate here)
  //   • ?code query   — /multiplayer/join?code=...      (the shared invite link)
  // Prefer the route param, fall back to the query, and always normalise to upper-case so a typed
  // code matches the host's upper-case code. See docs/quiz/multiplayer-join.md.
  const codeFromUrl = (params.sessionId ?? searchParams.get("code") ?? "").toUpperCase();
  const [sessionId, setSessionId] = useState(codeFromUrl);
  const [hasJoined, setHasJoined] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  // 0 = not yet known (before LobbySettingsChanged arrives) — callers should fall back to
  // participants.length until then.
  const [maxPlayers, setMaxPlayers] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [selectedQuiz, setSelectedQuiz] = useState<SelectedQuiz | null>(null);

  // The name this account plays under in THIS lobby. The server pins it at first join, so after a
  // rename it can differ from the account's current display name (someone who renamed and came
  // back to the same room). Every "is this me?" below compares against it, so it is found by
  // account id, falling back to the display name until the roster arrives.
  // See docs/auth/account-identity-changes.md § Multiplayer.
  const username =
    participants.find((p) => p.userId === user?.id)?.username ?? accountName;

  // Refs to capture latest values for the cleanup effect
  const sessionIdRef = useRef(sessionId);
  const usernameRef = useRef(username);
  const hasJoinedRef = useRef(hasJoined);

  useEffect(() => { sessionIdRef.current = sessionId; }, [sessionId]);
  useEffect(() => { usernameRef.current = username; }, [username]);
  useEffect(() => { hasJoinedRef.current = hasJoined; }, [hasJoined]);

  // Auto-leave when the component unmounts (e.g., browser back button)
  useEffect(() => {
    return () => {
      if (hasJoinedRef.current && sessionIdRef.current && usernameRef.current) {
        leaveSession(sessionIdRef.current).catch((err) =>
          console.error("Failed to leave session on unmount:", err)
        );
        sessionStorage.removeItem("quiz_session");
      }
    };
  }, [leaveSession]);

  const currentUser = useMemo(
    () => participants.find((p) => p.username === username),
    [participants, username]
  );
  const isHost = currentUser?.isHost ?? false;
  const isReady = currentUser?.isReady ?? false;
  const hasSelectedQuiz = selectedQuiz !== null;

  // Navigation guard — blocks accidental back-button / navigation while in the lobby
  const { showLeaveDialog, confirmNavigation, cancelNavigation } =
    useNavigationGuard(hasJoined);
  // One rule for the button and the sentence under it — including a Board's exactly-2 (lobby-start.ts).
  const canStartQuiz = isHost && startBlockedReason({ participants, selectedQuiz }) === null;

  // Generate room code for create mode
  useEffect(() => {
    if (mode === "create" && !sessionId) {
      setSessionId(generateRoomCode());
    }
  }, [mode, sessionId]);

  // SignalR event listeners
  useEffect(() => {
    if (!connection) return;

    connection.on(
      "UserJoined",
      (
        joinedUsername: string,
        isFirstUser: boolean,
        profileImageUrl: string | null,
        joinedUserId: string
      ) => {
        setParticipants((prev) => {
          if (prev.some((p) => p.username === joinedUsername)) return prev;
          return [
            ...prev,
            {
              userId: joinedUserId,
              username: joinedUsername,
              isReady: false,
              isHost: isFirstUser,
              profileImageUrl,
            },
          ];
        });

        if (joinedUsername !== username) {
          audio.play("join");
          addNotification({
            type: "success",
            title: `${joinedUsername} joined the lobby`,
          });
        }
      }
    );

    connection.on("CurrentParticipants", (currentParticipants: Participant[]) => {
      setParticipants(currentParticipants);
    });

    // Sent once, right when this client connects (create or join) — the lobby's configured
    // player-count limit, so the roster UI can render empty slots up to the real size.
    connection.on("LobbySettingsChanged", (_lobbyName: string, max: number) => {
      setMaxPlayers(max);
    });

    connection.on("UserLeft", (leftUsername: string) => {
      setParticipants((prev) => prev.filter((p) => p.username !== leftUsername));

      addNotification({
        type: "error",
        title: `${leftUsername} left the lobby`,
      });
    });

    connection.on("PlayerReadyChanged", (playerUsername: string, ready: boolean) => {
      setParticipants((prev) =>
        prev.map((p) => (p.username === playerUsername ? { ...p, isReady: ready } : p))
      );
    });

    connection.on("HostChanged", (newHostUsername: string) => {
      setParticipants((prev) =>
        prev.map((p) => ({
          ...p,
          isHost: p.username === newHostUsername,
        }))
      );

      addNotification({
        type: "info",
        title: `${newHostUsername} is now the host`,
      });
    });

    connection.on("QuizSelected", (quiz: SelectedQuiz) => {
      setSelectedQuiz(quiz);
    });

    return () => {
      connection.off("UserJoined");
      connection.off("CurrentParticipants");
      connection.off("LobbySettingsChanged");
      connection.off("UserLeft");
      connection.off("PlayerReadyChanged");
      connection.off("HostChanged");
      connection.off("QuizSelected");
    };
  }, [connection, addNotification, username]);

  const autoResumeAttempted = useRef(false);

  // Auto-resume session from sessionStorage
  useEffect(() => {
    const storedSession = sessionStorage.getItem("quiz_session");
    if (!storedSession || !isConnected || hasJoined || autoResumeAttempted.current) return;

    try {
      const { sessionId: storedId, username: storedUser } = JSON.parse(storedSession);

      const shouldAutoResume =
        mode === "join" || (mode === "create" && storedId === sessionId);

      // Only auto-resume a stored session that belongs to the current account.
      if (storedId && storedUser === username && shouldAutoResume) {
        autoResumeAttempted.current = true;
        setSessionId(storedId);

        joinSession(storedId)
          .then(() => {
            setHasJoined(true);
            console.log("Auto-resumed session:", storedId);
          })
          .catch((err: unknown) => {
            console.error("Failed to auto-resume session:", err);
            sessionStorage.removeItem("quiz_session");

            // The toast alone left the user looking at an empty lobby with no explanation of
            // why nothing was in it. `joinError` is what the view already renders for a failed
            // join, and a resume that fails is a failed join — the server's own message says
            // whether the room is gone or full, which is more than "could not rejoin" ever did.
            setJoinError(
              err instanceof Error
                ? err.message
                : "Could not rejoin your previous lobby."
            );
            addNotification({
              type: "warning",
              title: "Could not rejoin previous session",
            });
          });
      } else if (!shouldAutoResume) {
        sessionStorage.removeItem("quiz_session");
      }
    } catch (e) {
      console.error("Failed to parse stored session", e);
      sessionStorage.removeItem("quiz_session");
    }
  }, [isConnected, hasJoined, joinSession, mode, sessionId, addNotification, username]);

  const handleJoinSession = useCallback(async () => {
    if (!username.trim()) {
      setJoinError("You must be logged in to join a lobby");
      return;
    }
    if (!sessionId.trim()) {
      setJoinError("Room code is required");
      return;
    }

    // The last error stays up while this runs: cleared here, the failed-join screen lost its heading and
    // its way out for a moment on every "Try again", and the whole card jumped.
    setIsJoining(true);

    try {
      await joinSession(sessionId);
      sessionStorage.setItem("quiz_session", JSON.stringify({ sessionId, username }));
      setHasJoined(true);
      setJoinError(null);

      addNotification({
        type: "success",
        title: "Successfully joined lobby",
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to join lobby";
      setJoinError(errorMessage);

      // One message, from the server, in both places. This used to pair a generic "check the room
      // code" toast with a different inline message, so a full lobby was reported two ways and
      // neither was the real reason.
      addNotification({
        type: "error",
        title: "Couldn't join the lobby",
        message: errorMessage,
      });
    } finally {
      setIsJoining(false);
    }
  }, [username, sessionId, joinSession, addNotification]);

  // Auto-join when we arrive with a room code in the URL — whether via the shared invite link
  // (?code=) or the Join dialog / create flow navigating to /multiplayer/lobby/:sessionId. This is
  // what makes "enter a code" behave the same as "open the invite link": the join happens here,
  // once, after the connection is live, instead of being attempted prematurely by the dialog.
  const urlJoinAttempted = useRef(false);
  useEffect(() => {
    if (mode !== "join" || !isConnected || hasJoined || isJoining) return;
    if (!sessionId || !username || urlJoinAttempted.current) return;
    urlJoinAttempted.current = true;
    handleJoinSession();
  }, [mode, isConnected, hasJoined, isJoining, sessionId, username, handleJoinSession]);

  const handleLeaveSession = useCallback(async () => {
    await leaveSession(sessionId);
    sessionStorage.removeItem("quiz_session");
    setHasJoined(false);
    setParticipants([]);
    setSessionId("");
  }, [sessionId, username, leaveSession]);

  const handleCopyInvite = useCallback(() => {
    const inviteLink = `${window.location.origin}/multiplayer/join?code=${sessionId}`;
    navigator.clipboard.writeText(inviteLink);
    setCopied(true);

    addNotification({
      type: "success",
      title: "Invite link copied to clipboard",
    });

    setTimeout(() => setCopied(false), 2000);
  }, [sessionId, addNotification]);

  const handleToggleReady = useCallback(async () => {
    const newReadyState = !isReady;

    try {
      await connection?.invoke("ToggleReady", sessionId, newReadyState);
    } catch (err) {
      console.error("ToggleReady failed", err);
      addNotification({
        type: "error",
        title: "Failed to update ready status",
      });
    }
  }, [isReady, connection, sessionId, username, addNotification]);

  const handleSelectQuiz = useCallback(
    async (quiz: SelectedQuiz) => {
      try {
        await selectQuiz(sessionId, quiz);
        addNotification({
          type: "success",
          title: `Selected: ${quiz.title}`,
        });
      } catch (err) {
        console.error("SelectQuiz failed", err);
        addNotification({
          type: "error",
          title: "Failed to select quiz",
          // The hub's reason — a suggested quiz can stop being playable (its player left).
          message: err instanceof Error ? err.message : undefined,
        });
      }
    },
    [sessionId, selectQuiz, addNotification]
  );

  const handleSuggestQuiz = useCallback(
    async (quiz: SelectedQuiz) => {
      try {
        await suggestQuiz(sessionId, quiz.id);
        addNotification({
          type: "success",
          title: `Suggested: ${quiz.title}`,
        });
      } catch (err) {
        addNotification({
          type: "error",
          title: "Couldn't suggest that quiz",
          message: err instanceof Error ? err.message : undefined,
        });
      }
    },
    [sessionId, suggestQuiz, addNotification]
  );

  // Kicks off the live multiplayer match. The server runs the question loop and pushes
  // MatchStarting / QuestionStarted / QuestionEnded / MatchEnded to everyone (see useMatch).
  const handleStartQuiz = useCallback(() => {
    if (!selectedQuiz) return;
    connection
      ?.invoke("StartMatch", sessionId)
      .then(() => {
        addNotification({
          type: "success",
          title: "Starting match...",
        });
      })
      .catch((err) => {
        console.error("StartMatch failed", err);
        addNotification({
          type: "error",
          title: err?.message ?? "Failed to start the match",
        });
      });
  }, [connection, sessionId, selectedQuiz, addNotification]);

  return {
    // State
    username,
    sessionId,
    setSessionId,
    hasJoined,
    participants,
    maxPlayers,
    copied,
    isJoining,
    // A refused automatic rejoin (the lobby closed while the connection was down) is a failed join
    // too, and the view already knows how to show one — docs/quiz/multiplayer.md §3.6.
    joinError: joinError ?? rejoinError,
    isConnected,
    selectedQuiz,

    // Computed
    isHost,
    isReady,
    canStartQuiz,
    hasSelectedQuiz,

    // Navigation guard
    showLeaveDialog,
    confirmNavigation,
    cancelNavigation,

    // Actions
    handleJoinSession,
    handleLeaveSession,
    handleCopyInvite,
    handleToggleReady,
    handleStartQuiz,
    handleSelectQuiz,
    handleSuggestQuiz,
  };
};
