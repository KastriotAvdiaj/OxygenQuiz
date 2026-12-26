import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Play, RotateCcw, User, Users } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { CreateLobbyDialog } from "@/pages/Quiz/Multiplayer/components/create-lobby-dialog";
import { cn } from "@/utils/cn";
import type { QuizSession } from "@/types/quiz-session-types";
import { quizPlayPath } from "../quiz-play-path";

/**
 * *Play again* for a play you are looking back at. It always asks first: a quiz starts its clock the
 * moment it opens. For a match the first choice is another match — a new lobby with this quiz
 * already picked — and playing alone is the other one, said as such. It used to start a
 * single-player quiz from a match's review without a word (2026-12-21).
 */
export const PlayAgainButton = ({
  session,
  playerCount,
  size = "default",
  className,
}: {
  session: Pick<QuizSession, "quizId" | "quizTitle" | "category" | "totalQuestions" | "format">;
  /** How many played it: 0 for single player. Undefined while that isn't known, and the button waits. */
  playerCount: number | undefined;
  size?: "default" | "sm";
  className?: string;
}) => {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [hosting, setHosting] = useState(false);
  const wasMatch = (playerCount ?? 0) > 0;

  const playSolo = () => navigate(quizPlayPath({ id: session.quizId, format: session.format }));

  return (
    <>
      <LiftedButton
        size={size}
        isPending={playerCount === undefined}
        onClick={() => setAsking(true)}
        className={cn("flex items-center justify-center gap-2", className)}
      >
        <RotateCcw className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden="true" />
        Play again
      </LiftedButton>

      <ConfirmationDialog
        isOpen={asking}
        onOpenChange={setAsking}
        title={`Play ${session.quizTitle} again?`}
        body={
          wasMatch
            ? "Play together opens a new lobby with this quiz picked, for you to invite people to. Play alone starts it right away, just for you."
            : "It starts right away, from the first question."
        }
        confirmButton={
          wasMatch ? (
            <>
              <LiftedButton
                size="sm"
                className="flex items-center gap-2"
                onClick={() => {
                  setAsking(false);
                  setHosting(true);
                }}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Play together
              </LiftedButton>
              <LiftedButton
                size="sm"
                className="flex items-center gap-2 bg-muted text-foreground"
                liftColor="muted"
                onClick={playSolo}
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Play alone
              </LiftedButton>
            </>
          ) : (
            <LiftedButton size="sm" className="flex items-center gap-2" onClick={playSolo}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start quiz
            </LiftedButton>
          )
        }
      />

      {wasMatch && (
        <CreateLobbyDialog
          open={hosting}
          onOpenChange={setHosting}
          initialMaxPlayers={playerCount}
          quiz={{
            id: String(session.quizId),
            title: session.quizTitle,
            category: session.category,
            questionCount: session.totalQuestions,
            format: session.format,
          }}
        />
      )}
    </>
  );
};
