import { CircleAlert, Info, X } from "lucide-react";
import * as React from "react";
import { useEffect } from "react";
import { useDisclosure } from "@/hooks/use-disclosure";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../dialog";
import { LiftedButton } from "@/common/LiftedButton";

export type ConfirmationDialogProps = {
  /** Optional. Omit when driving the dialog via `isOpen`/`onOpenChange`. */
  triggerButton?: React.ReactElement;
  confirmButton: React.ReactElement;
  title: string;
  body?: string;
  cancelButtonText?: string;
  /**
   * Omit for no icon. It used to default to "danger", which quietly put a red alert on every
   * dialog that did not opt out — including ones asking something entirely routine, where a
   * warning icon overstates the stakes and trains people to ignore it where it matters. Every
   * caller passes this explicitly, so nothing depended on the default.
   */
  icon?: "danger" | "info";
  isDone?: boolean;
  /**
   * Controlled open state. When provided the dialog is fully controlled by the
   * parent — useful for rendering it OUTSIDE a dropdown/menu so those layers
   * can't unmount it mid-close (which strands `pointer-events: none` on <body>).
   */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Rich body content, rendered under `body`. Use it when the confirmation needs more than a
   * sentence — a destructive action that asks you to type a name, a list of what will be
   * affected. `body` stays the right choice for one line of plain text.
   */
  children?: React.ReactNode;
  /**
   * False: the overlay and Escape don't close it — only its two buttons do. For a question that
   * must be answered on purpose (leaving a lobby you host disbands it for everyone).
   */
  dismissible?: boolean;
};

export const ConfirmationDialog = ({
  triggerButton,
  confirmButton,
  title,
  body = "",
  cancelButtonText = "Cancel",
  icon,
  isDone = false,
  isOpen: controlledOpen,
  onOpenChange,
  children,
  dismissible = true,
}: ConfirmationDialogProps) => {
  const { close: closeInternal, open: openInternal, isOpen: internalOpen } =
    useDisclosure();
  const cancelButtonRef = React.useRef(null);

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (isControlled) onOpenChange?.(next);
      else if (next) openInternal();
      else closeInternal();
    },
    [isControlled, onOpenChange, openInternal, closeInternal]
  );

  useEffect(() => {
    if (isDone) setOpen(false);
  }, [isDone, setOpen]);


  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {triggerButton && <DialogTrigger asChild>{triggerButton}</DialogTrigger>}
      <DialogContent
        className="bg-background text-foreground sm:max-w-md"
        onInteractOutside={dismissible ? undefined : (e) => e.preventDefault()}
        onEscapeKeyDown={dismissible ? undefined : (e) => e.preventDefault()}
        // No description element when there's no `body` — Radix asks for one or an explicit none.
        {...(body ? {} : { "aria-describedby": undefined })}
      >
        {/* The question in full colour, what it means muted under it, no indent — the lobby's
            leave dialog was the model (2026-12-08). */}
        <DialogHeader className="space-y-2">
          <DialogTitle className="flex items-center gap-2 leading-tight">
            {icon === "danger" && <CircleAlert className="size-6 shrink-0 text-red-600" aria-hidden="true" />}
            {icon === "info" && <Info className="size-6 shrink-0 text-blue-600" aria-hidden="true" />}
            {title}
          </DialogTitle>
          {body && <DialogDescription className="leading-relaxed">{body}</DialogDescription>}
        </DialogHeader>

        {children && <div className="text-sm leading-relaxed text-muted-foreground">{children}</div>}

        {/* Both `size="sm"`: smaller than a page's buttons, and still 36px to tap on a phone. The
            caller's confirm button follows the same pattern — see the stories. */}
        <DialogFooter className="pt-2">
          {confirmButton}
          <LiftedButton
            type="button"
            size="sm"
            className="flex items-center gap-2 border border-foreground/30 bg-background text-foreground"
            liftColor="muted"
            ref={cancelButtonRef}
            onClick={() => setOpen(false)}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {cancelButtonText}
          </LiftedButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
