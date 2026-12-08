import { useState, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/utils/cn";
import { canMakeVideoQuestions } from "@/lib/authorization";
import { useUser } from "@/lib/Auth";
import type { QuestionCategory, QuestionDifficulty, QuestionLanguage } from "@/types/question-types";
import { CreateMultipleChoiceForm } from "./Multiple_Choice_Question/Create-Multiple-Choice-Question-Components/create-multiple-choice-question";
import { CreateTrueFalseQuestionForm } from "./True_Flase-Question/create-true_false-questions";
import { CreateTypeAnswerQuestionForm } from "./Type_The_Answer-Question/create-type-the-answer-question";
import { CreateWhatHappensNextQuestionForm } from "./What_Happens_Next-Question/create-what-happens-next-question";
import { ScreenshotImportCard } from "./Screenshot-Import/screenshot-import-card";

interface QuestionTypeChooserProps {
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  /** A batch was saved and its drawer closed — the page closes its dialog (use-create-another.ts). */
  onSuccess?: () => void;
  /** Offer From a screenshot, on a page of its own (staff, feature on — docs/quiz/screenshot-import.md). */
  screenshotImport?: boolean;
}

/** easeOutQuint, the app's landing curve (motion.md). */
const LAND = [0.22, 1, 0.36, 1] as const;

/**
 * The body of "Choose the type of question" — the admin Questions page and My Questions
 * (docs/quiz/question-bank.md, "Creating"). The question types, two by two, on the first
 * page — What Happens Next? only for the roles that may make one; ways to make questions that aren't a type — From a screenshot — on the second. Pages, not
 * a longer grid, so the dialog stays the size of four cards however many ways there are.
 *
 * Paged by two arrows and a dot per page (a dot jumps straight to its page; ← / → work on the
 * focused arrow or dot). With one page there is nothing to page, and neither shows.
 *
 * Every page stays mounted — a sliding track, not a swap — so a type card's drawer (FormDrawer)
 * is never unmounted under the author by a page change, and the dialog keeps the height of its
 * tallest page rather than jumping. The page out of view is `inert`: not tabbable, not read.
 */
export function QuestionTypeChooser({
  categories,
  difficulties,
  languages,
  onSuccess,
  screenshotImport = false,
}: QuestionTypeChooserProps) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [page, setPage] = useState(0);
  // Offered only to the roles the API lets make one (RoleRules.VideoQuestionRoles) — My Questions
  // is open to every signed-in user, and anyone else would only meet a 403 on Submit.
  const canVideo = canMakeVideoQuestions(useUser().data?.roles);
  const shared = { categories, difficulties, languages };

  const pages: { label: string; content: ReactNode }[] = [
    {
      label: "Question types",
      content: (
        <div className="grid grid-cols-2 gap-3">
          <CreateMultipleChoiceForm {...shared} onSuccess={onSuccess} />
          <CreateTrueFalseQuestionForm {...shared} onSuccess={onSuccess} />
          <CreateTypeAnswerQuestionForm {...shared} onSuccess={onSuccess} />
          {canVideo && <CreateWhatHappensNextQuestionForm {...shared} onSuccess={onSuccess} />}
        </div>
      ),
    },
  ];
  if (screenshotImport) {
    pages.push({
      label: "Other ways to add questions",
      content: (
        // One card, the size of a type card, in the middle of the page.
        <div className="mx-auto w-[calc(50%-0.375rem)]">
          <ScreenshotImportCard {...shared} />
        </div>
      ),
    });
  }

  const last = pages.length - 1;
  const go = (to: number) => setPage(Math.max(0, Math.min(last, to)));
  const onArrowKeys = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") go(page - 1);
    else if (e.key === "ArrowRight") go(page + 1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="mt-4 space-y-4">
      {/* Clipped sideways only, at exactly one page's width. `overflow-hidden` clipped up and down
          too, cutting off a card's top as it lifted on hover (6px, more than the padding made
          room for); and the side padding that made room for focus rings let the edge of the
          page beside show in it. `clip` (unlike `hidden`) leaves the other axis visible. The
          rings fit in each page's own `px-1`. */}
      <div className="overflow-x-clip pb-1.5">
        <motion.div
          className="flex"
          initial={false}
          animate={{ x: `${-page * 100}%` }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: LAND }}
        >
          {pages.map((p, i) => (
            <section
              key={p.label}
              aria-label={p.label}
              aria-hidden={i !== page || undefined}
              ref={(el) => {
                if (el) el.inert = i !== page;
              }}
              // The gap between pages: each is a full width wide, padded so neighbours don't touch.
              className="w-full shrink-0 px-1"
            >
              {p.content}
            </section>
          ))}
        </motion.div>
      </div>

      {pages.length > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3" onKeyDown={onArrowKeys}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => go(page - 1)}
            disabled={page === 0}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div className="flex items-center gap-2">
            {pages.map((p, i) => (
              <button
                key={p.label}
                type="button"
                onClick={() => go(i)}
                aria-label={`Page ${i + 1} of ${pages.length}: ${p.label}`}
                aria-current={i === page ? "page" : undefined}
                className={cn(
                  "h-2 rounded-full transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none",
                  i === page ? "w-5 bg-primary" : "w-2 bg-foreground/25 hover:bg-foreground/50",
                )}
              />
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => go(page + 1)}
            disabled={page === last}
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}
