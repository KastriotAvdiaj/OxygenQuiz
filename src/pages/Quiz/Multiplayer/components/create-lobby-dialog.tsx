import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMultiplayer } from "@/hooks/useMultiplayer";
import { useUser } from "@/lib/Auth";
import { useNotifications } from "@/common/Notifications";
import type { SelectedQuiz } from "@/types/quiz-types";
import { CreateLobbyDialogView } from "./create-lobby-dialog-view";

interface CreateLobbyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Picked as the lobby is created — *Play again* on a finished match. The host can still change it there. */
  quiz?: SelectedQuiz;
  initialMaxPlayers?: number;
}

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;

// Generates a random room code — plain function is enough (no state), unlike the
// stepper below which needs to re-render as the player adjusts it.
const generateRoomCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

export const CreateLobbyDialog = ({ open, onOpenChange, quiz, initialMaxPlayers = 4 }: CreateLobbyDialogProps) => {
  const navigate = useNavigate();
  const { createSession, selectQuiz } = useMultiplayer();
  const { addNotification } = useNotifications();
  const { data: user } = useUser();

  // 2–10 here is fast feedback; QuizHub.CreateSession clamps to the same range (MinLobbyPlayers/MaxLobbyPlayers).
  const startingPlayers = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, initialMaxPlayers));
  const [maxPlayers, setMaxPlayers] = useState(startingPlayers);
  const [isCreating, setIsCreating] = useState(false);

  const handleCreateLobby = async () => {
    // Hosting requires login — identity is the account, never a random/typed name.
    if (!user) {
      onOpenChange(false);
      navigate("/login?redirectTo=/multiplayer-menu");
      return;
    }

    setIsCreating(true);

    try {
      const sessionId = generateRoomCode();
      const username = user.username;
      const lobbyName = `${username}'s Quiz Lobby`;

      await createSession(sessionId, lobbyName, maxPlayers);

      sessionStorage.setItem("quiz_session", JSON.stringify({ sessionId, username }));

      // Before the lobby page opens: the hub keeps the pick and hands it over when the page joins.
      // A refusal (the quiz is private or gone since) still leaves a good lobby, with none picked.
      let quizRefused: string | null = null;
      if (quiz) {
        try {
          await selectQuiz(sessionId, quiz);
        } catch (err) {
          quizRefused = err instanceof Error ? err.message : "Pick another quiz in the lobby.";
        }
      }

      if (quizRefused) {
        addNotification({ type: "warning", title: `${quiz?.title} couldn't be picked`, message: quizRefused });
      } else {
        addNotification({ type: "success", title: "Lobby created successfully!" });
      }

      onOpenChange(false);
      navigate(`/multiplayer/lobby/${sessionId}`);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to create lobby";

      addNotification({
        type: "error",
        title: errorMessage,
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleCancel = () => {
    onOpenChange(false);
    setMaxPlayers(startingPlayers);
  };

  return (
    <CreateLobbyDialogView
      open={open}
      onOpenChange={onOpenChange}
      quizTitle={quiz?.title}
      maxPlayers={maxPlayers}
      onIncrement={() => setMaxPlayers((prev) => Math.min(MAX_PLAYERS, prev + 1))}
      onDecrement={() => setMaxPlayers((prev) => Math.max(MIN_PLAYERS, prev - 1))}
      isCreating={isCreating}
      onCreate={handleCreateLobby}
      onCancel={handleCancel}
    />
  );
};
