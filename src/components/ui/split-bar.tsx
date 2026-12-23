import { cn } from "@/utils/cn";

/** One share of a `SplitBar`: a complete class string for its colour. */
export type Share = { label: string; count: number; bar: string };

/**
 * A whole split into its parts — answers correct and missed, matches won, tied and lost — with a
 * sentence over it and the counts under it. Used by the history page's summaries and the account
 * overlay's Quiz Stats (docs/quiz/user-stats-history.md).
 */
export const SplitBar = ({
  headline,
  shares,
  className,
}: {
  /** What the bar says in words: "31% correct". */
  headline: string;
  shares: Share[];
  className?: string;
}) => {
  const shown = shares.filter((s) => s.count > 0);
  return (
    <div className={cn("min-w-0", className)}>
      <p className="mb-2 text-sm font-semibold">{headline}</p>
      {/* The counts under it say the same in text, so the bar itself is decoration. */}
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {shown.map((s) => (
          <span key={s.label} style={{ flexGrow: s.count }} className={`min-w-1 basis-0 ${s.bar}`} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {shown.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5 tabular-nums">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${s.bar}`} />
            {s.count.toLocaleString()} {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
};
