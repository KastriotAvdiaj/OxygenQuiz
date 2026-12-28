import { useId } from "react";
import { motion, PresenceContext } from "framer-motion";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import type { EmailSample } from "../api/email-check";

interface EmailPickerProps {
  samples: EmailSample[];
  value: string;
  onChange: (id: string) => void;
}

/**
 * Which email to preview and send: an even grid, one marked. Real radio inputs, so arrow keys
 * and screen readers work without any code here. Marked by outline and tint, not solid blue: Send is
 * the one loud thing on this card.
 */
export const EmailPicker = ({ samples, value, onChange }: EmailPickerProps) => {
  const id = useId();
  const reduceMotion = usePrefersReducedMotion();

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">Which email</legend>
      <div className="isolate grid grid-cols-2 gap-2">
        {samples.map((sample) => {
          const active = sample.id === value;
          return (
            <label
              key={sample.id}
              className={`relative flex cursor-pointer items-center rounded-lg border px-3 py-2 text-sm transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50 ${
                active
                  ? "border-transparent font-medium text-foreground"
                  : "border-foreground/20 text-foreground hover:bg-muted"
              }`}
            >
              <input
                type="radio"
                name={id}
                value={sample.id}
                checked={active}
                onChange={() => onChange(sample.id)}
                className="sr-only"
              />
              {active && (
                // No presence: docs/development/motion.md, "A sliding pill and AnimatePresence".
                <PresenceContext.Provider value={null}>
                  <motion.span
                    aria-hidden
                    layoutId={id}
                    layoutDependency={value}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    style={{ borderRadius: 8 }}
                    className="absolute -inset-px z-0 border-2 border-primary bg-primary/10"
                  />
                </PresenceContext.Provider>
              )}
              <span className="relative z-10">{sample.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};
