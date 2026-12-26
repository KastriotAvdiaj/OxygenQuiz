import { useState } from "react";
import { categoryIcon } from "../category-icon";
import { CategoryCover } from "../cover-art";
import { hasCategoryCover } from "../cover-art/rules";

/**
 * A quiz's picture, filling the box it is put in: the quiz's image, or its stand-in — the category's
 * drawing, or its icon where there is no drawing. All in one ink with one primary detail, so a grid
 * of quizzes without images reads as one collection rather than a rainbow. An image that fails to
 * load falls back to the stand-in too.
 *
 * The catalogue card, the start modal and the quiz listing all show it, so a quiz is recognised by the
 * same picture in each. The box brings the muted field: `bg-muted dark:bg-foreground/[0.06]`.
 */
export function QuizCoverArt({
  category,
  icon,
  imageUrl,
  isBoard,
  eager = false,
  fit,
}: {
  category: string;
  /** The icon picked for the category. A drawing, where the name has one, still comes first. */
  icon?: string | null;
  imageUrl?: string | null;
  isBoard: boolean;
  eager?: boolean;
  /** `meet` shows the whole drawing in a box wider than the card's 16:10. */
  fit?: "slice" | "meet";
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(imageUrl) && !failed;
  const CategoryIcon = categoryIcon(category, icon);

  return showImage ? (
        <img
          src={imageUrl ?? undefined}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      ) : (
        <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-muted-foreground/60">
          {isBoard ? (
            <BoardGlyph />
          ) : hasCategoryCover(category) ? (
            <CategoryCover
              category={category}
              fit={fit}
              className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none"
            />
          ) : (
            <CategoryIcon
              className="h-10 w-10 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none sm:h-12 sm:w-12"
              strokeWidth={1.5}
            />
          )}
        </span>
      );
}

/**
 * A board in miniature — four columns of four tiles and the Final as a bar under them — the
 * cover of a board with no image, so a board reads as a different kind of thing before anyone
 * reads a word. In the cover's muted ink, like the category icons.
 */
function BoardGlyph() {
  return (
    <span className="flex flex-col gap-1 transition-transform duration-300 group-hover:-rotate-3 motion-reduce:transition-none">
      <span className="grid grid-cols-4 gap-1">
        {Array.from({ length: 16 }, (_, i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-[2px] bg-current opacity-40 sm:h-3 sm:w-3" />
        ))}
      </span>
      <span className="h-2 w-full rounded-[2px] bg-current" />
    </span>
  );
}
