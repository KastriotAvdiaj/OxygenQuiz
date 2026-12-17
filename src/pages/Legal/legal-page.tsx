import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * The frame the policy pages share (`/terms`, `/copyright`): a readable column, the title, the
 * date it last changed (and, for the terms, their version). A page header is the h1 alone (CLAUDE.md) — what the page is about is in
 * its sections.
 */
export function LegalPage({
  title,
  updated,
  version,
  children,
}: {
  title: string;
  updated: string;
  /** Bumped when the text changes in a way that matters (docs/proposals/legal-and-compliance-for-launch.md §2.2). */
  version?: number;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.main
      initial={{ opacity: 0, y: reduce ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-2xl px-4 py-10 sm:py-14"
    >
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {version != null && <>Version {version} · </>}Last updated {updated}
      </p>
      <div className="mt-8 space-y-8 text-[15px] leading-relaxed [&_a]:text-primary [&_a]:underline-offset-2 hover:[&_a]:underline [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_ul+p]:mt-3 [&_ul]:mt-2 [&_ul]:space-y-1">
        {children}
      </div>
    </motion.main>
  );
}
