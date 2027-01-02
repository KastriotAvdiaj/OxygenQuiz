import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowDown, Images, Loader2, Search } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import {
  MAX_STOCK_QUERY,
  useImportStockImage,
  useStockSearch,
  type StockImage,
  type StockProviderId,
} from "../api/stock-images";
import type { MediaAsset } from "../api/upload-media";

/** Named on every result: Pixabay's API terms ask for it wherever its results are shown. */
const SOURCE: Record<StockProviderId, string> = {
  wikimedia: "Wikimedia Commons",
  pixabay: "Pixabay",
  pexels: "Pexels",
  nasa: "NASA",
};

const caption = (image: StockImage) =>
  image.author?.includes(SOURCE[image.provider]) // "NASA/Bill Ingalls" has said it already
    ? image.author
    : `${image.author ?? "Unknown author"} · ${SOURCE[image.provider]}`;

/**
 * Search every free image source at once and import the chosen one (docs/media/media-pipeline.md, "Outside sources").
 * The add-media dialog's second tab. Importing stores the image as ours, with its credit.
 */
export function StockSearchPanel({ onPicked }: { onPicked: (asset: MediaAsset) => void }) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const search = useStockSearch(query);
  const importImage = useImportStockImage();
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A preview the source fails to serve (Commons renders some thumbnails on first request, and
  // not all succeed) is dropped from the grid rather than shown as a broken image.
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const items = (search.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => !broken.has(`${i.provider}-${i.id}`));
  const unavailable = [...new Set(search.data?.pages.flatMap((p) => p.unavailable) ?? [])];

  const choose = (image: StockImage) => {
    setError(null);
    setImportingId(image.id);
    importImage.mutate(image, {
      onSuccess: onPicked,
      onError: (e) => setError(apiErrorMessage(e)),
      onSettled: () => setImportingId(null),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          // The dialog is portalled out of the DOM, but React still bubbles events up the component
          // tree — without this, searching here also submitted the quiz form the picker sits in.
          e.stopPropagation();
          // Never a dead button: an empty search says what's missing (CLAUDE.md, forms).
          setError(draft.trim() ? null : "Type what you're looking for — a place, a thing, a person.");
          // The same words again is "try again" when a source didn't answer; setQuery alone does nothing.
          if (draft.trim() && draft.trim() === query && (search.isError || unavailable.length > 0)) void search.refetch();
          setQuery(draft.trim());
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={draft}
            maxLength={MAX_STOCK_QUERY}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            placeholder="e.g. flag of Kosovo, galaxy, coffee"
            aria-label="Search free images"
            className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <LiftedButton type="submit" className="flex items-center gap-2">
          <Search className="h-4 w-4" aria-hidden="true" />
          Search
        </LiftedButton>
      </form>

      <AnimatePresence>
        {(error || search.isError) && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.15 }}
            className="flex items-center gap-1.5 overflow-hidden text-sm text-red-600 dark:text-red-400"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error ?? apiErrorMessage(search.error)}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Always there, empty or not: it is where the images go, and without it the hint floated in a
          blank window. A solid edge — the dashed one on the Upload tab means "drop here". */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl border bg-muted/30 p-3 dark:border-foreground/20">
        {!query ? (
          <div className="m-auto flex max-w-sm flex-col items-center gap-3 py-6 text-center">
            <Images className="h-10 w-10 text-muted-foreground/60" strokeWidth={1.5} aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              Free images anyone may reuse — flags, landmarks, artworks, photos. The credit is added for you.
            </p>
          </div>
        ) : search.isLoading ? (
          <div className="m-auto py-6">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Searching" />
          </div>
        ) : items.length === 0 && !search.isError ? (
          <p className="m-auto py-6 text-center text-sm text-muted-foreground">Nothing found for “{query}”.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" aria-label="Results">
            {items.map((image) => (
              <li key={`${image.provider}-${image.id}`}>
                <button
                  type="button"
                  onClick={() => choose(image)}
                  disabled={importImage.isPending}
                  title={[image.title, caption(image), image.license].filter(Boolean).join(" · ")}
                  className={cn(
                    "group relative block aspect-square w-full overflow-hidden rounded-lg border bg-muted transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    importImage.isPending && importingId !== image.id ? "opacity-50" : "hover:shadow-md",
                  )}
                >
                  <img
                    src={image.thumbUrl}
                    alt={image.title ?? "Search result"}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setBroken((b) => new Set(b).add(`${image.provider}-${image.id}`))}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-4 text-left text-[10px] text-white">
                    {caption(image)}
                  </span>
                  {importingId === image.id && (
                    <span className="absolute inset-0 flex items-center justify-center bg-background/60">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Adding" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && unavailable.length > 0 && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
            className="pt-3 text-center text-xs text-muted-foreground"
          >
            {unavailable.join(" and ")} didn’t answer. Search again in a moment for more.
          </motion.p>
        )}
        {search.hasNextPage && (
          <div className="flex justify-center pt-3">
            <LiftedButton
              type="button"
              size="sm"
              className="flex items-center gap-2 bg-muted text-foreground"
              liftColor="muted"
              disabled={search.isFetchingNextPage}
              onClick={() => search.fetchNextPage()}
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              {search.isFetchingNextPage ? "Loading…" : "More results"}
            </LiftedButton>
          </div>
        )}
      </div>
    </div>
  );
}
