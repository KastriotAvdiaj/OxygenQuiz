import * as React from "react";
import {
  CaretSortIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "@radix-ui/react-icons";
import * as SelectPrimitive from "@radix-ui/react-select";

import { cn } from "@/utils/cn";
import { selectContentClass, selectItemClass, selectTriggerClass, type SelectVariant } from "./select-classes";

const Select = SelectPrimitive.Root;

const SelectGroup = SelectPrimitive.Group;

const SelectValue = SelectPrimitive.Value;

type SelectTriggerProps = React.ComponentPropsWithoutRef<
  typeof SelectPrimitive.Trigger
> & {
  variant?: SelectVariant;
};

const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  SelectTriggerProps
>(({ className, children, variant = "default", ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={selectTriggerClass(variant, className)}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      {variant === "minimal" ? (
        <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150" />
      ) : (
        <CaretSortIcon
          className={cn(
            "h-4 w-4 opacity-50",
            variant === "quiz" && "text-primary opacity-90",
            variant === "incorrect" && "text-red-500 opacity-90",
            variant === "form" && "text-foreground/60 opacity-80",
            variant === "form-error" && "text-red-500 opacity-80"
          )}
        />
      )}
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

/** One item each step while the pointer rests on a list's chevron. */
const SCROLL_STEP_MS = 200;

/**
 * The chevrons at the ends of a long list: one item at a time, each step animated. Radix's own
 * moves one item every 50 ms with no animation — twenty a second, too fast to read or stop on
 * the one you want (2026-12-08). Its handlers skip when ours call `preventDefault`, so this
 * replaces it rather than running beside it. The wheel and the keyboard are left as they are.
 * A chevron unmounts once its end is reached, which stops the steps.
 */
function useSteadyScroll(direction: 1 | -1) {
  const timer = React.useRef<number | null>(null);
  const stop = React.useCallback(() => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);
  React.useEffect(() => stop, [stop]);

  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (timer.current !== null) return;
    const viewport = e.currentTarget.parentElement?.querySelector<HTMLElement>("[data-radix-select-viewport]");
    if (!viewport) return;
    const step = () => {
      const item = viewport.querySelector<HTMLElement>("[role=option]");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      viewport.scrollBy({ top: direction * (item?.offsetHeight ?? 32), behavior: reduce ? "auto" : "smooth" });
    };
    step();
    timer.current = window.setInterval(step, SCROLL_STEP_MS);
  };

  return { onPointerDown: start, onPointerMove: start, onPointerLeave: stop };
}

const SelectScrollUpButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
    {...useSteadyScroll(-1)}
  >
    <ChevronUpIcon />
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName;

const SelectScrollDownButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
    {...useSteadyScroll(1)}
  >
    <ChevronDownIcon />
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName =
  SelectPrimitive.ScrollDownButton.displayName;

type SelectContentProps = React.ComponentPropsWithoutRef<
  typeof SelectPrimitive.Content
> & {
  variant?: SelectVariant;
};

const SelectContent = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  SelectContentProps
>(
  (
    { className, children, position = "popper", variant = "default", ...props },
    ref
  ) => (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        ref={ref}
        className={selectContentClass(variant, className, position)}
        position={position}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className={cn(
            "p-1",
            position === "popper" &&
              "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]",
            (variant === "quiz" || variant === "incorrect") && "p-0.5",
            (variant === "form" || variant === "form-error") && "p-1",
            variant === "minimal" && "p-1"
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
);
SelectContent.displayName = SelectPrimitive.Content.displayName;

const SelectLabel = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label
    ref={ref}
    className={cn("px-2 py-1.5 text-sm font-semibold", className)}
    {...props}
  />
));
SelectLabel.displayName = SelectPrimitive.Label.displayName;

type SelectItemProps = React.ComponentPropsWithoutRef<
  typeof SelectPrimitive.Item
> & {
  variant?: SelectVariant;
};

const SelectItem = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  SelectItemProps
>(({ className, children, variant = "default", ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={selectItemClass(variant, className)}
    {...props}
  >
    <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <CheckIcon
          className={cn(
            "h-4 w-4",
            variant === "quiz" && "text-primary",
            variant === "incorrect" && "text-red-500",
            variant === "form" && "text-primary",
            variant === "form-error" && "text-red-500",
            variant === "minimal" && "h-3.5 w-3.5 text-primary"
          )}
        />
      </SelectPrimitive.ItemIndicator>
    </span>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
  </SelectPrimitive.Item>
));
SelectItem.displayName = SelectPrimitive.Item.displayName;

const SelectSeparator = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-muted", className)}
    {...props}
  />
));
SelectSeparator.displayName = SelectPrimitive.Separator.displayName;

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
};