import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { LogIn } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { ConfirmationDialog } from "@/components/ui/dialog/confirmation-dialog/confirmation-dialog";
import { useMultiplayer } from "@/hooks/useMultiplayer";

interface LobbyInviteDialogProps {
  /** "KaLoti invited you to their lobby." */
  message: string;
  /** `/multiplayer/lobby/{code}` */
  link: string;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Asks before an invite opened from the bell joins its lobby (docs/auth/friends.md): the row
 * doesn't say that opening it joins, and the lobby page joins as soon as it loads. The bell keeps an invite
 * after its lobby has closed, so Join checks first and says so here instead of on an empty page.
 */
export const LobbyInviteDialog = ({ message, link, isOpen, onClose }: LobbyInviteDialogProps) => {
  const navigate = useNavigate();
  const inLobby = useLocation().pathname.startsWith("/multiplayer/lobby/");
  const { checkSession } = useMultiplayer();
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const code = decodeURIComponent(link.split("/").pop() ?? "");

  const join = async () => {
    setIsChecking(true);
    setError(null);
    try {
      const availability = await checkSession(code);
      if (!availability.canJoin) return setError(availability.message ?? "Couldn't join that lobby.");
      onClose();
      navigate(link);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server. Please try again.");
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <ConfirmationDialog
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title="Join this lobby?"
      body={`${message} You'll join room ${code} ${
        inLobby ? "and leave the lobby you're in now." : "and leave this page."
      }`}
      cancelButtonText="Not now"
      confirmButton={
        <LiftedButton type="button" size="sm" className="flex items-center gap-2" isPending={isChecking} onClick={join}>
          {!isChecking && <LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
          Join lobby
        </LiftedButton>
      }
    >
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden text-destructive"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </ConfirmationDialog>
  );
};
