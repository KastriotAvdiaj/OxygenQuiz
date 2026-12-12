import { isUnspecifiedLookup } from "../../../Question/Entities/lookup-visibility";

/** The lookups AI generation can't do without, by what an admin calls them. */
export type CatalogueList = "categories" | "difficulty levels" | "languages";

/**
 * Which of the lookups generation needs this instance has none of — "Unspecified" doesn't
 * count, since nothing may be filed under it. The server refuses a request with no difficulty
 * name (`AiGenerateCM.DifficultyNames`, `[MinLength(1)]`), and the review can't place a question
 * without a category and a language, so with any of these empty Generate could only fail.
 *
 * Production started with none of them on 2026-12-06: the difficulty slider hid itself, and
 * Generate answered "Couldn't reach the quiz generator". They are seeded now (ADR 0052); this is
 * for an instance where an admin removed them.
 */
export const missingCatalogue = ({
  categories,
  difficulties,
  languages,
}: {
  categories: { name: string }[];
  difficulties: { level: string }[];
  languages: { language: string }[];
}): CatalogueList[] => {
  const missing: CatalogueList[] = [];
  if (!categories.some((c) => !isUnspecifiedLookup(c.name))) missing.push("categories");
  if (!difficulties.some((d) => !isUnspecifiedLookup(d.level))) missing.push("difficulty levels");
  if (!languages.some((l) => !isUnspecifiedLookup(l.language))) missing.push("languages");
  return missing;
};

/** "categories", "categories and languages", "categories, difficulty levels and languages". */
export const describeCatalogueGap = (missing: CatalogueList[]): string =>
  missing.length <= 1
    ? (missing[0] ?? "")
    : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
