import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { LiftedButton } from "@/common/LiftedButton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * A round icon beside a person. The icon alone says little, so it has a tooltip; `label` is its full
 * name, for screen readers. `primary` is for the one thing to do there.
 */
export const RoundAction = ({
  icon: Icon,
  label,
  tooltip,
  primary = false,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  tooltip: string;
  primary?: boolean;
  onClick: () => void;
}) => (
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger
        asChild
        // A dialog it opened gives the focus back when it closes. Only for someone on the keyboard is
        // that a reason to show the tooltip again.
        onFocus={(e) => !e.currentTarget.matches(":focus-visible") && e.preventDefault()}
      >
        <LiftedButton
          type="button"
          variant="icon"
          round
          outerClassName="shrink-0"
          className={primary ? "h-9 w-9 p-0" : "h-9 w-9 bg-muted p-0 text-foreground"}
          liftColor={primary ? undefined : "muted"}
          aria-label={label}
          onClick={onClick}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </LiftedButton>
      </TooltipTrigger>
      {/* In a portal: the rows move, and a moving parent would clip and misplace it. */}
      <TooltipPortal>
        <TooltipContent>{tooltip}</TooltipContent>
      </TooltipPortal>
    </Tooltip>
  </TooltipProvider>
);
