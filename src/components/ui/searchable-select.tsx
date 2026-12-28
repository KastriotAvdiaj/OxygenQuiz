import * as React from "react";
import { CaretSortIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { cn } from "@/utils/cn";
import { selectContentClass, selectItemClass, selectTriggerClass, type SelectVariant } from "./select-classes";
import { useSteadyScroll } from "./use-steady-scroll";

export interface SearchableSelectOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  /** "" for nothing picked. */
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  /** What the list says when nothing matches the search. */
  emptyText?: string;
  variant?: SelectVariant;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
}

/** Case and accents ignored: "geo" finds Geography, "e" finds "É". */
const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase();

const findListbox = (chevron: HTMLElement) => chevron.closest<HTMLElement>("[role=listbox]");

/**
 * The strip over the list's first or last visible row while there is more that way. Inside the list and
 * sticky, taking no height of its own: the wheel still scrolls over it, and nothing moves when it comes
 * and goes. Only where there is a pointer to rest on it.
 */
const EdgeChevron = ({
  direction,
  visible,
  className,
}: {
  direction: 1 | -1;
  visible: boolean;
  /** The list's own surface, which the strip fades into. */
  className: string;
}) => {
  const Icon = direction === 1 ? ChevronDownIcon : ChevronUpIcon;
  return (
    <div
      aria-hidden="true"
      data-edge={direction === 1 ? "down" : "up"}
      onMouseDown={(e) => e.preventDefault()}
      {...useSteadyScroll(direction, findListbox)}
      className={cn(
        "sticky z-10 -mx-1 hidden h-7 cursor-default items-center justify-center from-60% to-transparent transition-opacity duration-150 [@media(hover:hover)]:flex",
        direction === 1 ? "-bottom-1 -mt-7 bg-gradient-to-t" : "-top-1 -mb-7 bg-gradient-to-b",
        !visible && "pointer-events-none opacity-0",
        className
      )}
    >
      <Icon />
    </div>
  );
};

/**
 * A select with a search field, for a list too long to scan — the question categories. The usual
 * combobox: a Popover holding a text field and a listbox, the field keeping focus while ↑ / ↓
 * move through what matches and Enter picks. It looks like `Select` (select.tsx's class helpers,
 * the same variants) so the two sit side by side in a form.
 *
 * Not a search field inside a Radix Select: that one keeps the keyboard for its typeahead, and its
 * trigger shows the chosen item's own text — filter that item out and the trigger goes blank.
 *
 * Portalled with `pointer-events-auto`, as popover.tsx asks for anything inside a modal dialog.
 * The list scrolls natively — the wheel, a scrollbar, a finger — and, with a mouse, by resting on the
 * chevron at either end while there is more that way: one item every half second, as in `Select`
 * (2026-12-26; this list had none, so the categories lost them when they became searchable).
 */
export function SearchableSelect({
  options,
  value,
  onValueChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing matches",
  variant = "default",
  className,
  disabled,
  id,
  "aria-label": ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  // Whether there is more above and below, for the chevrons: a fact about the DOM, so measured.
  const [more, setMore] = React.useState({ up: false, down: false });
  // The active row is brought into view when the keys (or opening) move it, not when the pointer does:
  // a row half under a chevron would jump out from under the mouse.
  const follow = React.useRef(true);

  const matches = React.useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((o) => fold(o.label).includes(q)) : options;
  }, [options, query]);
  const chosen = options.find((o) => o.value === value);

  const measure = () => {
    const el = listRef.current;
    if (!el) return;
    const up = el.scrollTop > 1;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setMore((was) => (was.up === up && was.down === down ? was : { up, down }));
  };

  const surface = variant === "default" ? "from-muted" : "from-background";

  const openChange = (next: boolean) => {
    follow.current = true;
    setOpen(next);
    if (next) {
      setQuery("");
      // Start on the chosen one, so ↓ carries on from it.
      setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    }
  };

  // Keep the active row in view — on open, and as the keys move it.
  React.useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      if (follow.current)
        listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
      measure();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, active, matches]);

  const pick = (option: SearchableSelectOption | undefined) => {
    if (!option) return;
    onValueChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const last = matches.length - 1;
    follow.current = true;
    if (e.key === "ArrowDown") setActive((i) => Math.min(last, i + 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(0, i - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter") pick(matches[active]);
    else return;
    e.preventDefault();
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={openChange}>
      <PopoverPrimitive.Trigger
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        data-state={open ? "open" : "closed"}
        className={selectTriggerClass(variant, className)}
      >
        <span className={cn("truncate", !chosen && "text-muted-foreground")}>{chosen?.label ?? placeholder}</span>
        {variant === "minimal" ? (
          <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <CaretSortIcon
            aria-hidden="true"
            className={cn(
              "h-4 w-4 shrink-0 opacity-50",
              variant === "quiz" && "text-primary opacity-90",
              variant === "incorrect" && "text-red-500 opacity-90",
              variant === "form" && "text-foreground/60 opacity-80",
              variant === "form-error" && "text-red-500 opacity-80"
            )}
          />
        )}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          // The trigger's width, as Select's list has; the list's own height cap below.
          className={selectContentClass(
            variant,
            "pointer-events-auto flex w-[var(--radix-popover-trigger-width)] flex-col"
          )}
          // A modal dialog locks scrolling outside itself, and this list is portalled outside it: the
          // lock would swallow the wheel and the finger (2026-12-28). It listens on the document,
          // so it never hears of the ones kept here.
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onOpenAutoFocus={(e) => {
            // Focus goes to the search field (its autoFocus), not the first focusable thing.
            e.preventDefault();
          }}
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <MagnifyingGlassIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
              aria-autocomplete="list"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
                follow.current = true;
              }}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            onScroll={measure}
            aria-label={ariaLabel ?? placeholder}
            className="max-h-72 overflow-y-auto overscroll-contain p-1"
          >
            <EdgeChevron direction={-1} visible={more.up} className={surface} />
            {matches.length === 0 && <p className="px-2.5 py-2 text-sm text-muted-foreground">{emptyText}</p>}
            {matches.map((option, i) => {
              const selected = option.value === value;
              return (
                <div
                  key={option.value}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={selected}
                  data-state={selected ? "checked" : "unchecked"}
                  data-highlighted={i === active ? "" : undefined}
                  // The field keeps focus. Picked on the click, not the press, so dragging the
                  // list on a phone scrolls it rather than picking what the finger landed on.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(option)}
                  onPointerMove={() => {
                    follow.current = false;
                    setActive(i);
                  }}
                  // Clear of the chevron when the keys bring it into view.
                  className={selectItemClass(variant, "scroll-my-7")}
                >
                  <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
                    {selected && <CheckIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                  </span>
                  <span className="truncate">{option.label}</span>
                </div>
              );
            })}
            <EdgeChevron direction={1} visible={more.down} className={surface} />
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
