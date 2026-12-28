import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { isUnspecifiedLookup } from "@/pages/Dashboard/Pages/Question/Entities/lookup-visibility";
import type { QuizFacetKey, QuizFilterSelections } from "@/pages/Quiz/components/quiz-filters";
import type {
  QuestionCategory,
  QuestionDifficulty,
  QuestionLanguage,
} from "@/types/question-types";

/** No filter on this facet. Not "": Radix Select keeps the empty string for itself. */
const ANY = "any";

interface QuizPickerFiltersProps {
  categories: QuestionCategory[];
  difficulties: QuestionDifficulty[];
  languages: QuestionLanguage[];
  /** Whether the seeded "Unspecified" rows are offered (catalog admins only). */
  showUnspecified?: boolean;
  selections: QuizFilterSelections;
  /** Replaces the facet's selection: one choice each here, or none. */
  onSetFacet: (facet: QuizFacetKey, ids: number[]) => void;
}

/**
 * The lobby picker's filters: three selects beside the search. Until 2026-12-28 they were
 * checkbox lists behind a *Filters* toggle, and opening either pushed the quizzes down the dialog;
 * a select's list floats over them. Categories are many, so theirs can be searched.
 */
export const QuizPickerFilters = ({
  categories,
  difficulties,
  languages,
  showUnspecified = false,
  selections,
  onSetFacet,
}: QuizPickerFiltersProps) => {
  const offered = (name: string) => showUnspecified || !isUnspecifiedLookup(name);
  const valueOf = (facet: QuizFacetKey) => selections[facet][0]?.toString() ?? ANY;
  const choose = (facet: QuizFacetKey) => (value: string) =>
    onSetFacet(facet, value === ANY ? [] : [Number(value)]);

  const simple = [
    {
      facet: "difficultyIds" as const,
      label: "Difficulty",
      any: "Any difficulty",
      options: [...difficulties]
        .sort((a, b) => a.weight - b.weight)
        .filter((d) => offered(d.level))
        .map((d) => ({ value: d.id.toString(), label: d.level })),
    },
    {
      facet: "languageIds" as const,
      label: "Language",
      any: "Any language",
      options: languages
        .filter((l) => offered(l.language))
        .map((l) => ({ value: l.id.toString(), label: l.language })),
    },
  ];

  return (
    // Below `lg` they take a row of their own under the search; a phone gives the category, the
    // longest name, a whole line.
    <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:w-auto">
      <SearchableSelect
        aria-label="Category"
        variant="minimal"
        className="col-span-2 h-9 sm:col-span-1 lg:w-44"
        searchPlaceholder="Search categories…"
        options={[
          { value: ANY, label: "All categories" },
          ...categories
            .filter((c) => offered(c.name))
            .map((c) => ({ value: c.id.toString(), label: c.name })),
        ]}
        value={valueOf("categoryIds")}
        onValueChange={choose("categoryIds")}
      />
      {simple.map(({ facet, label, any, options }) => (
        <Select key={facet} value={valueOf(facet)} onValueChange={choose(facet)}>
          <SelectTrigger variant="minimal" aria-label={label} className="h-9 lg:w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent variant="minimal">
            <SelectItem variant="minimal" value={ANY}>
              {any}
            </SelectItem>
            {options.map((option) => (
              <SelectItem variant="minimal" key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
};
