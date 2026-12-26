import { useId } from "react";
import { cn } from "@/utils/cn";
import {
  CATEGORY_ICONS,
  suggestedIconKey,
  type CategoryIconKey,
} from "@/pages/Quiz/components/category-icon";

const KEYS = Object.keys(CATEGORY_ICONS) as CategoryIconKey[];

const TILE =
  "flex h-10 cursor-pointer items-center justify-center rounded-lg border border-foreground/15 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground peer-checked:border-primary peer-checked:bg-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background";

/**
 * A category's icon. *Automatic* (null) follows the name as it is typed; picking one keeps it whatever
 * the name says, so a new category never needs a keyword in the code (docs/quiz/quiz-card.md).
 *
 * Native radios, so the arrow keys and screen readers work as in any other choice.
 */
export const CategoryIconInput = ({
  value,
  onChange,
  categoryName,
}: {
  value: string | null;
  onChange: (icon: string | null) => void;
  categoryName: string;
}) => {
  const group = useId();
  const suggested = CATEGORY_ICONS[suggestedIconKey(categoryName)];
  // A key this build doesn't know shows as Automatic, which is how the rest of the app treats it.
  const picked = KEYS.find((key) => key === value);

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Icon</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-2">
        <label className="relative col-span-3">
          <input
            type="radio"
            name={group}
            className="peer sr-only"
            checked={!picked}
            onChange={() => onChange(null)}
          />
          <span className={cn(TILE, "gap-2 px-3 text-sm font-medium")}>
            <suggested.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            Automatic
          </span>
        </label>
        {KEYS.map((key) => {
          const { icon: Icon, label } = CATEGORY_ICONS[key];
          return (
            <label key={key} className="relative" title={label}>
              <input
                type="radio"
                name={group}
                aria-label={label}
                className="peer sr-only"
                checked={picked === key}
                onChange={() => onChange(key)}
              />
              <span className={TILE}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {picked ? `${CATEGORY_ICONS[picked].label}, whatever the name says.` : "Automatic picks an icon from the name."}
      </p>
    </fieldset>
  );
};
