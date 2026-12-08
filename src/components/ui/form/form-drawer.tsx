import * as React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { useDisclosure } from "@/hooks/use-disclosure";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/utils/cn";
import { Button } from "../button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTrigger,
  DrawerTitle,
} from "../drawer";

type FormDrawerProps = {
  /** Closes the drawer when it turns true — an edit form, done once it saves. */
  isDone: boolean;
  /**
   * For a drawer that stays open to make another (the question bank's create forms): each time
   * this number goes up, a short "saved" pill rises from the submit button and fades
   * (`SavedPill`). Leave it out for a drawer that closes on save.
   */
  savedSignal?: number;
  /** What the pill says — "Question created". */
  savedMessage?: string;
  /** Called after the drawer closes, however it was closed. */
  onClosed?: () => void;
  triggerButton: React.ReactElement;
  submitButton: React.ReactElement;
  title: string;
  children: React.ReactNode;
  className?: string;
  variant?: "top" | "bottom" | "left" | "right";
};

/** The usual drawer: from the right, a form's width. */
const SIDE_PANEL =
  "overflow-y-auto flex max-w-[800px] bg-background border-l dark:border-foreground/40 flex-col justify-between sm:max-w-[540px]";
/**
 * From the bottom, for a form that needs room — the What happens next? question, whose video
 * editor doesn't fit a side panel's 540px. Most of the screen both ways (80%, a little more on a
 * phone), centred, the top corners rounded; the same slide and timings as the side panel. Its body scrolls
 * between a header and footer that stay put — a long form here is still one screen of it at a time.
 * Centred by `mx-auto` between `inset-x-0`, not a translate: the slide animation owns `transform`.
 */
const BOTTOM_PANEL =
  "mx-auto flex h-[90dvh] w-full max-w-[1400px] flex-col justify-between overflow-hidden rounded-t-2xl border-x bg-background dark:border-foreground/40 sm:h-[80dvh] sm:w-[80vw]";

/**
 * What the form opens on <body>, outside the panel, that still counts as inside it: a Radix
 * dropdown or popover, and a first-run walkthrough over the page (page-spotlight.tsx).
 */
const OPENED_FROM_THE_FORM = "[data-radix-popper-content-wrapper], [data-page-spotlight]";

/** Exit animation (280ms, `.slide-panel` in global.css) plus a margin. */
const UNMOUNT_AFTER_CLOSE_MS = 350;
/** Pointer left the trigger without opening: keep the warm form this long in case it comes back. */
const COOL_AFTER_LEAVE_MS = 400;

/**
 * Renders the drawer's form **before** it opens — when the pointer reaches the trigger, or it
 * takes focus or a touch — so the click only has to slide a panel whose content already exists.
 *
 * Why: the multiple-choice form costs ~250ms to render at 4× CPU (measured 2026-11-08,
 * docs/development/motion.md "Drawers"). Rendered on the click, it either delays the slide or
 * (deferred a frame) pops in during it. Hover gives it the ~100–300ms a hand takes to press.
 *
 * How: the form is portalled into a detached `<div>` (`host`) and that node is moved into the
 * panel when the panel mounts. Not Radix `forceMount`: a force-mounted closed dialog still runs
 * `hideOthers` (aria-hides the page) and `RemoveScroll` (locks scrolling). The form keeps its
 * React tree under the Drawer root, so dialog context still reaches it — but Radix also judges
 * "click outside" by that tree, hence the `onPointerDownOutside` guard on the panel.
 *
 * It is dropped again after the close animation, so a reopened drawer starts fresh (no stale
 * draft), and when the pointer leaves without opening, so hovering down a table of edit buttons
 * doesn't leave a form per row. Opened with nothing warm (a scripted open), it renders two frames
 * after the panel instead — the panel is still mostly off-screen then.
 */
function useWarmBody() {
  const [warm, setWarm] = React.useState(false);
  // Whether the current press began inside the form. Recorded on pointerdown because Radix
  // judges "outside" later, on the click — by when a control that replaces itself ("Add an
  // explanation" → its textarea) is gone from the page and no longer "inside" anything.
  // The press event itself, not a flag, so a press Radix never judges can't leak into the next.
  const lastPressInside = React.useRef<Event | null>(null);
  const [host] = React.useState(() => {
    const node = document.createElement("div");
    node.addEventListener("pointerdown", (e) => (lastPressInside.current = e), true);
    return node;
  });
  // The same for what the form opens on <body>, outside the panel: a dropdown or popover, or a
  // first-run walkthrough over the page (the video cut editor's PageSpotlight). Checking these at
  // click time missed the walkthrough's Next — it is keyed by step, so the button pressed is
  // already replaced by the click, and the drawer closed (2026-12-08).
  React.useEffect(() => {
    const onPress = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(OPENED_FROM_THE_FORM)) lastPressInside.current = e;
    };
    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  }, []);
  const timer = React.useRef<ReturnType<typeof setTimeout>>();
  const isOpenRef = React.useRef(false);
  // While closing, Radix hands focus back to the trigger. Warming on that focus would keep the
  // closed form — an abandoned edit — for the next open, so warm-up waits for the unmount.
  const closingRef = React.useRef(false);

  const cancel = () => clearTimeout(timer.current);
  const later = (ms: number) => {
    cancel();
    timer.current = setTimeout(() => {
      closingRef.current = false;
      setWarm(false);
    }, ms);
  };
  const warmUp = () => {
    if (closingRef.current) return;
    cancel();
    setWarm(true);
  };

  React.useEffect(() => cancel, []);

  return {
    warm,
    host,
    /** Whether this press (Radix's `originalEvent`) began inside the form, or something it opened. */
    pressBeganInside: (press: Event) => press === lastPressInside.current,
    /** Ref for the slot inside the panel: moves the pre-rendered form in, before focus is placed. */
    slotRef: React.useCallback((node: HTMLDivElement | null) => node?.appendChild(host), [host]),
    triggerHandlers: {
      onPointerEnter: warmUp,
      onFocus: warmUp,
      onPointerDown: warmUp,
      onPointerLeave: () => {
        if (!isOpenRef.current && !closingRef.current) later(COOL_AFTER_LEAVE_MS);
      },
      onBlur: () => {
        if (!isOpenRef.current && !closingRef.current) later(COOL_AFTER_LEAVE_MS);
      },
    },
    opened: () => {
      isOpenRef.current = true;
      closingRef.current = false;
      cancel();
      if (!warm) {
        requestAnimationFrame(() => requestAnimationFrame(() => setWarm(true)));
      }
    },
    closed: () => {
      isOpenRef.current = false;
      closingRef.current = true;
      later(UNMOUNT_AFTER_CLOSE_MS);
    },
  };
}

export const FormDrawer = ({
  title,
  children,
  isDone,
  triggerButton,
  submitButton,
  className,
  variant,
  savedSignal = 0,
  savedMessage = "Saved",
  onClosed,
}: FormDrawerProps) => {
  const { close, open, isOpen } = useDisclosure();
  const body = useWarmBody();

  React.useEffect(() => {
    if (isDone) {
      close();
      body.closed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- body's functions are fresh each render; isDone is the trigger
  }, [isDone, close]);

  return (
    <Drawer
      open={isOpen}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          close();
          body.closed();
          onClosed?.();
        } else {
          open();
          body.opened();
        }
      }}
    >
      <DrawerTrigger asChild {...body.triggerHandlers}>
        {triggerButton}
      </DrawerTrigger>
      {body.warm && createPortal(children, body.host)}
      <DrawerContent
        side={variant || "right"}
        className={cn(
          variant === "bottom" ? BOTTOM_PANEL : SIDE_PANEL,
          className
        )}
        onEscapeKeyDown={(e) => {
          // Escape is the walkthrough's own way out (page-spotlight.tsx) — closing it, not the drawer.
          if (document.querySelector("[data-page-spotlight]")) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          // Radix decides "outside" by the React tree, and the form is portalled in from outside
          // DrawerContent's — so to Radix every click on it is outside, and would close the
          // drawer. Inside means inside the moved-in form, or something it opened on <body>
          // (OPENED_FROM_THE_FORM) — judged on the pointerdown, in useWarmBody.
          if (body.pressBeganInside(e.detail.originalEvent)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => {
          // The pre-rendered form mounted detached, so its autoFocus input never got focus.
          // Give it focus now — without scrolling, which would jolt the panel mid-slide.
          const field = body.host.querySelector<HTMLElement>(
            "input:not([type=hidden]):not([disabled]), textarea:not([disabled])"
          );
          if (field) {
            e.preventDefault();
            field.focus({ preventScroll: true });
          }
        }}
      >
        <div className={variant === "bottom" ? "flex min-h-0 flex-1 flex-col overflow-y-auto" : "flex flex-col"}>
          <DrawerHeader
            className={cn(
              "px-3 py-2 border-b border-gray-500",
              variant === "bottom" && "sticky top-0 z-10 bg-background"
            )}
          >
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          {/* The form lives in body.host (useWarmBody); this is where it is placed. */}
          <div ref={body.slotRef} />
        </div>
        <DrawerFooter className={variant === "bottom" ? "gap-4 border-t border-border pt-3 sm:justify-end" : "gap-4"}>
          {/* The pill rises out of the submit button, so it sits in the button's box. */}
          <div className="relative">
            {submitButton}
            <SavedPill signal={savedSignal} message={savedMessage} />
          </div>
          <DrawerClose asChild>
            <Button variant="outline" type="button">
              Close
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
};

/**
 * "Question created": a pill that rises out of the submit button, holds, then floats up and
 * fades — 2.2s in all — each time
 * `signal` goes up. It replaces the corner toast for a form that stays open to make another —
 * the confirmation lands where the author is looking, and is gone by the time the next question
 * is under way. Keyed by the signal, so saving again mid-rise starts a fresh one.
 *
 * Reduced motion: it fades in place rather than rising. The live region beside it says the same
 * thing to a screen reader, which the moving pill (aria-hidden) can't.
 */
const SavedPill = ({ signal, message }: { signal: number; message: string }) => {
  const reduce = usePrefersReducedMotion();
  return (
    <>
      <span role="status" aria-live="polite" className="sr-only">
        {signal > 0 ? `${message}.` : ""}
      </span>
      <AnimatePresence>
        {signal > 0 && (
          // Centred by a full-width row, not -translate-x-1/2 on the pill: framer-motion writes
          // its own transform for the rise, which wiped that class out and left the pill's left
          // edge, not its middle, over the button's centre.
          <span
            key={signal}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-full mb-2 flex justify-center"
          >
            <motion.span
              className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-quiz-success px-4 py-2 text-sm font-semibold text-white shadow-lg"
              // Rises into place, holds so it can be read, then floats up as it fades.
              initial={{ opacity: 0, y: reduce ? 0 : 10, scale: reduce ? 1 : 0.95 }}
              animate={{
                opacity: [0, 1, 1, 0],
                y: reduce ? 0 : [10, 0, 0, -32],
                scale: reduce ? 1 : [0.95, 1, 1, 1],
              }}
              transition={{
                duration: 2.2,
                times: [0, 0.14, 0.68, 1],
                ease: ["easeOut", "linear", "easeIn"],
              }}
            >
              <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
              {message}
            </motion.span>
          </span>
        )}
      </AnimatePresence>
    </>
  );
};
