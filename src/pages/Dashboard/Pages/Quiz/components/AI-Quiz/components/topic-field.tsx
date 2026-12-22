import { Textarea } from "@/components/ui/form";
import { cn } from "@/utils/cn";

import { AI_QUESTION_LIMITS } from "../prompt";

/**
 * What the quiz is about, as typed. A textarea that grows with its text, so a longer topic is
 * read whole instead of scrolling sideways out of a one-line box; still one paragraph, so Enter
 * goes on (as it did when this was an input) and a pasted line break becomes a space.
 *
 * The limit mirrors `AiGenerateCM.Topic` (`MaxLength(200)`), which refuses anything longer. It
 * went unsaid here until 2026-12-21, and the author met it as a refused request.
 */
export const TopicField = ({
  id,
  value,
  onChange,
  onSubmit,
  disabled = false,
  error,
  errorId,
  placeholder,
  autoFocus = false,
  "aria-label": ariaLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
  error?: string;
  /** The id of the element showing `error`. */
  errorId?: string;
  placeholder?: string;
  autoFocus?: boolean;
  "aria-label"?: string;
}) => {
  const max = AI_QUESTION_LIMITS.maxTopicChars;
  const full = value.length >= max;

  return (
    <div>
      <Textarea
        id={id}
        variant="settings"
        rows={2}
        // field-sizing: grows with the text; a browser without it keeps two rows and scrolls.
        className={cn(
          "mt-1 min-h-[64px] resize-none text-base [field-sizing:content] sm:text-base",
          error && "border-destructive focus-visible:ring-destructive/40",
        )}
        value={value}
        maxLength={max}
        onChange={(e) => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
        onKeyDown={(e) => {
          // isComposing: Enter that accepts an IME suggestion isn't a submit.
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          onSubmit?.();
        }}
        // The phone keyboard's own label for that key (docs/RESPONSIVE.md).
        enterKeyHint="go"
        autoFocus={autoFocus}
        // Finishing a sentence starts at its end, not before its first word.
        onFocus={(e) => autoFocus && e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={Boolean(error)}
        aria-describedby={[`${id}-count`, error && errorId].filter(Boolean).join(" ")}
      />
      <p
        id={`${id}-count`}
        className={cn(
          "mt-1 flex justify-between gap-3 text-xs transition-colors",
          full ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground",
        )}
      >
        <span>{full && "That's as long as a topic can be."}</span>
        <span className="shrink-0 tabular-nums">
          {value.length} / {max}
        </span>
      </p>
    </div>
  );
};
