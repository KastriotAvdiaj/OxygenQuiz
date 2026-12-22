import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/utils/cn";
import { initialsFromName } from "./quiz-palette";

/**
 * Who made a quiz: a round avatar — their profile photo, or their initials when they have none —
 * that shows their name on hover. One component for the catalogue card's corner and the start
 * modal, so a creator looks the same in both (2026-10-27; it lived in the card's `card-parts.tsx`
 * before). Size it with `className` (`h-6 w-6` by default).
 *
 * The name is the app's `Tooltip`, portalled to the body (2026-11-29): both places the avatar sits
 * clip their content (`overflow-hidden`), and the catalogue card moved it to its bottom-right
 * corner, where the old in-place popup below it was cut off by the card's edge. In a portal it
 * opens above, wherever the avatar is. Decorative for screen readers — the card's `aria-label`
 * ends "by <name>", and the modal says the name itself.
 *
 * No fill of its own — just a muted hairline. A solid background would compete with the
 * palette stripe for attention, and it would box in photos that already have their own
 * backdrop. The ring is `border-border`, the same hairline as the card, so the avatar reads as
 * part of the surface rather than as a badge stuck on it.
 */
export function CreatorAvatar({
  name,
  imageUrl,
  className,
  tooltip = true,
}: {
  name?: string;
  imageUrl?: string | null;
  className?: string;
  /** Off where the name is written beside the avatar. */
  tooltip?: boolean;
}) {
  const avatar = (
    <div aria-hidden="true" className="relative shrink-0">
      <Avatar className={cn("h-6 w-6 rounded-full border border-border", className)}>
        <AvatarImage
          src={imageUrl ?? undefined}
          alt={name}
          className="rounded-full"
          loading="lazy"
          decoding="async"
        />
        <AvatarFallback className="rounded-full bg-transparent text-[10px] font-bold text-muted-foreground">
          {initialsFromName(name)}
        </AvatarFallback>
      </Avatar>
    </div>
  );

  if (!name || !tooltip) return avatar;

  return (
    <TooltipProvider>
      <Tooltip delayDuration={200}>
        <TooltipTrigger asChild>{avatar}</TooltipTrigger>
        <TooltipPortal>
          <TooltipContent side="top" className="font-app">
            {name}
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </TooltipProvider>
  );
}
