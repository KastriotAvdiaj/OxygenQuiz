import { useEffect, useState } from "react";
import { ArrowRight, Check, Users, X } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { PickHand } from "@/components/icons/solid-icons";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CatalogueScope } from "@/pages/Dashboard/Pages/Quiz/api/search-quizzes";

/** The two halves of the public catalogue offered to a player ("all" is the API's default, unused here). */
export type CatalogueChoice = Extract<CatalogueScope, "picked" | "community">;


/** Remembered per browser: the notice is a one-time heads-up, not a gate. */
export const COMMUNITY_NOTICE_KEY = "oxygen.communityNoticeSeen";

const noticeSeen = () => {
  try {
    return window.localStorage.getItem(COMMUNITY_NOTICE_KEY) === "1";
  } catch {
    return false; // private window, blocked storage: show it again, harmlessly
  }
};

const rememberNotice = () => {
  try {
    window.localStorage.setItem(COMMUNITY_NOTICE_KEY, "1");
  } catch {
    /* nothing to do — see noticeSeen */
  }
};

/**
 * The first-visit pointer at the tabs (2026-11-29): what Picked and Community are, once per
 * browser — and on every load in development, so whoever works on the page always sees it.
 */
export const CATALOGUE_TIP_KEY = "oxygen.catalogueTabsTipSeen";

const tipSeen = () => {
  if (import.meta.env.DEV && import.meta.env.MODE !== "test") return false;
  try {
    return window.localStorage.getItem(CATALOGUE_TIP_KEY) === "1";
  } catch {
    return true; // blocked storage: don't show a tip on every visit that can never be dismissed
  }
};

const rememberTip = () => {
  try {
    window.localStorage.setItem(CATALOGUE_TIP_KEY, "1");
  } catch {
    /* nothing to do — see tipSeen */
  }
};

/** What each tab means — the tip's lines and the tabs' tooltips say the same thing. */
const PICKED_MEANS = "Made or checked by our team.";
const COMMUNITY_MEANS = "Published by players, not reviewed yet.";
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * Picked quizzes (house quizzes and community quizzes the team chose) or everyone's
 * (docs/media/moderation.md, "Picked and community quizzes"). The first switch to Community
 * says what's different there: nobody has checked those quizzes yet.
 *
 * The app's `Tabs` (2026-11-29), as on the dashboards — the primary pill sliding to the active one —
 * and beside the page's title rather than among the filters: it chooses which catalogue you are
 * in, which every filter below then narrows.
 *
 * What the two are is said three ways, each for a different moment:
 *  - **a pointer at the tabs on the first visit** (a popover, "Got it" — `CATALOGUE_TIP_KEY`);
 *  - **a tooltip on each tab** afterwards, the same sentence, for whoever dismissed the pointer
 *    (pointer devices; Radix tooltips don't open on touch, so on a phone the pointer is it). On the
 *    tab's label, not the tab: as `asChild` on the trigger it overwrote the tab's own
 *    `data-state="active"` with its own `closed`, and the active tab lost its white text. Portalled
 *    to the body: in place, a tooltip under one tab sat beneath the other — the active tab is
 *    lifted (`z-10`) so the sliding pill passes over its neighbour, and it covered the tooltip
 *    too — and the fixed site header hid any that opened upwards. Below the tabs all the same;
 *  - **the notice on the first switch to Community** — not an explanation but a heads-up that
 *    nobody has checked those quizzes.
 */
export function CatalogueScopeSwitch({
  value,
  onValueChange,
}: {
  value: CatalogueChoice;
  onValueChange: (next: CatalogueChoice) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [showTip, setShowTip] = useState(() => !tipSeen());
  // The pointer opens once the page's entrance has settled (catalogue-motion.ts, ~0.3s): during it
  // the heading row is mid-transform, its own stacking context, and the tabs couldn't rise above
  // the backdrop below. It is also easier to notice once the page has stopped moving.
  const [tipReady, setTipReady] = useState(false);
  useEffect(() => {
    if (!showTip) return;
    const timer = window.setTimeout(() => setTipReady(true), 600);
    return () => window.clearTimeout(timer);
  }, [showTip]);
  const tipOpen = showTip && tipReady;

  const dismissTip = () => {
    rememberTip();
    setShowTip(false);
  };

  const choose = (next: CatalogueChoice) => {
    if (next === "community" && !noticeSeen()) {
      setAsking(true);
      return;
    }
    onValueChange(next);
  };

  const accept = () => {
    rememberNotice();
    setAsking(false);
    onValueChange("community");
  };

  return (
    <>
      {/* While the pointer is open, the page behind dims and blurs and the tabs stand above it —
          a spotlight, so the pointer is the one thing to read. Fixed in the page's own layer (not
          portalled): the site header stays above it, sharp, and the tabs' z-50 counts against
          it. A click on it is a click away from the pointer — dismissed. */}
      {tipOpen && (
        <div
          aria-hidden="true"
          onClick={dismissTip}
          className="fixed inset-0 z-40 bg-background/60 backdrop-blur-sm animate-in fade-in-0 duration-300"
        />
      )}
      <Popover open={tipOpen} onOpenChange={(open) => !open && dismissTip()}>
      <PopoverAnchor asChild>
      <div className={tipOpen ? "relative z-50" : undefined}>
      <TooltipProvider>
      <Tabs value={value} onValueChange={(next) => choose(next as CatalogueChoice)}>
        {/* h-auto, and triggers of a set height: with the list's own fixed h-12 (or the h-11 set
            here first) the triggers were taller than the space inside it, and the active pill
            spilled over its border (2026-11-29). The pill takes the trigger's corner. */}
        <TabsList aria-label="Catalogue" className="h-auto w-full gap-1 rounded-xl p-1 shadow-sm sm:w-auto">
          <TabsTrigger value="picked" activeClassName="rounded-lg" className="h-9 rounded-lg px-4 py-0 sm:px-5">
            <Tooltip delayDuration={400}>
              <TooltipTrigger asChild>
                <span className="inline-flex items-center gap-2">
                  <PickHand size={15} aria-hidden="true" />
                  Picked
                </span>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent side="bottom">{PICKED_MEANS}</TooltipContent>
              </TooltipPortal>
            </Tooltip>
          </TabsTrigger>
          <TabsTrigger value="community" activeClassName="rounded-lg" className="h-9 rounded-lg px-4 py-0 sm:px-5">
            <Tooltip delayDuration={400}>
              <TooltipTrigger asChild>
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Community
                </span>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent side="bottom">{COMMUNITY_MEANS}</TooltipContent>
              </TooltipPortal>
            </Tooltip>
          </TabsTrigger>
        </TabsList>
      </Tabs>
      </TooltipProvider>
      </div>
      </PopoverAnchor>
      {/* The first-visit pointer. Not modal and doesn't take focus: it explains, it doesn't stop
          anyone — clicking anywhere else, a tab included, dismisses it for good. */}
      <PopoverContent
        align="end"
        sideOffset={10}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-72 font-app"
      >
        <p className="text-sm font-semibold text-foreground">Two catalogues</p>
        <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <PickHand size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
            <span>
              <span className="font-medium text-foreground">Picked</span> — {lowerFirst(PICKED_MEANS)}
            </span>
          </li>
          <li className="flex gap-2">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              <span className="font-medium text-foreground">Community</span> — {lowerFirst(COMMUNITY_MEANS)}
            </span>
          </li>
        </ul>
        <div className="mt-3 flex justify-end">
          <LiftedButton className="flex items-center gap-2 py-1 text-sm" onClick={dismissTip}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Got it
          </LiftedButton>
        </div>
      </PopoverContent>
      </Popover>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" aria-hidden="true" />
              Community quizzes
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            These are made by players and haven't been checked by our team. Some may have wrong
            answers or images you'd rather not see. If something's off, use <strong>Report</strong> —
            it reaches the author or our moderators.
          </p>
          <DialogFooter className="gap-2">
            <LiftedButton className="flex items-center gap-2" onClick={accept}>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              Show community quizzes
            </LiftedButton>
            <LiftedButton
              className="flex items-center gap-2 border border-foreground/30 bg-background text-foreground"
              liftColor="muted"
              onClick={() => setAsking(false)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cancel
            </LiftedButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
