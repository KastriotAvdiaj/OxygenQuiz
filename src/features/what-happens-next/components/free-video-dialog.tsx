import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowDown, ExternalLink, Loader2, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LiftedButton } from "@/common/LiftedButton";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import {
  MAX_FREE_VIDEO_QUERY,
  useFreeVideoProviders,
  useFreeVideoSearch,
  type FreeVideo,
  type FreeVideoProviderId,
} from "../api/free-videos";

/** The server's order (StockVideoService.Order): everyday footage first, then NASA, then Commons. */
const ORDER: FreeVideoProviderId[] = ["pexels", "pixabay", "nasa", "wikimedia"];

/** What to search each for — a hint, in the search box. */
const PLACEHOLDER: Record<FreeVideoProviderId, string> = {
  pexels: "e.g. dog catching a ball, waves, pouring water",
  pixabay: "e.g. lightning, chemistry, traffic",
  nasa: "e.g. rocket launch, astronaut water, Mars landing",
  wikimedia: "e.g. geyser, volcano, chemical reaction",
};

/**
 * Where each library's results come from, said where the results are — Pixabay's API terms ask
 * for it, and Pexels' for a prominent link (docs/media/free-video-sources.md §2). Unlike the image
 * picker, the switch names the libraries: here the name is a licence condition, not branding.
 */
const HOME: Record<FreeVideoProviderId, { label: string; url: string }> = {
  pexels: { label: "Videos from Pexels", url: "https://www.pexels.com" },
  pixabay: { label: "Videos from Pixabay", url: "https://pixabay.com" },
  nasa: { label: "NASA Image and Video Library", url: "https://images.nasa.gov" },
  wikimedia: { label: "Wikimedia Commons", url: "https://commons.wikimedia.org" },
};

const minutes = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

interface FreeVideoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The author chose one. The editor imports it — the dialog only finds it. */
  onPick: (video: FreeVideo, providerName: string) => void;
}

/**
 * "Find a free video" for a Video question (docs/media/free-video-sources.md, ADR 0053): search
 * the free libraries and choose a clip. Choosing closes the dialog at once; the editor imports
 * the video and shows its progress, as it does an upload's. Every clip is credited on the
 * question, whether or not its licence asks.
 */
export function FreeVideoDialog({ open, onOpenChange, onPick }: FreeVideoDialogProps) {
  const providers = useFreeVideoProviders(open);
  const available = ORDER.filter((id) => providers.data?.some((p) => p.id === id && p.enabled));
  const [chosen, setChosen] = useState<FreeVideoProviderId>("pexels");
  const provider = available.includes(chosen) ? chosen : (available[0] ?? "nasa");
  const name = providers.data?.find((p) => p.id === provider)?.name ?? provider;
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const search = useFreeVideoSearch(provider, open ? query : "");
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const items = (search.data?.pages.flatMap((p) => p.items) ?? []).filter((v) => !broken.has(`${v.provider}-${v.id}`));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* One fixed height for every state, as the image picker: results arriving or a switch of
          library never resizes the window — only the results scroll. */}
      <DialogContent className="flex h-[min(42rem,88vh)] flex-col sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>Find a free video</DialogTitle>
          <DialogDescription>Free for anyone to use. The credit is added to the question for you.</DialogDescription>
        </DialogHeader>

        {available.length > 1 && (
          <div className="self-start overflow-x-auto">
            <SegmentedControl
              aria-label="Library"
              value={provider}
              onValueChange={(v) => setChosen(v)}
              options={available.map((id) => ({ value: id, label: providers.data?.find((p) => p.id === id)?.name ?? id }))}
            />
          </div>
        )}

        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            // Portalled, but React bubbles up the component tree: without this the search would
            // also submit the question form the editor sits in.
            e.stopPropagation();
            setQuery(draft.trim());
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={draft}
              maxLength={MAX_FREE_VIDEO_QUERY}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={PLACEHOLDER[provider]}
              aria-label="Search free videos"
              className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <LiftedButton type="submit" size="sm" className="flex items-center gap-2" disabled={!draft.trim()}>
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Search
          </LiftedButton>
        </form>

        <AnimatePresence>
          {search.isError && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-1.5 overflow-hidden text-sm text-red-600 dark:text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {apiErrorMessage(search.error)}
            </motion.p>
          )}
        </AnimatePresence>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {!query ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Search {name} for a clip — nature, science, space, sport, everyday moments.
            </p>
          ) : search.isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Searching" />
            </div>
          ) : items.length === 0 && !search.isError ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Nothing found for “{query}”.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Results">
              {items.map((video) => (
                <li key={`${video.provider}-${video.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(video, name);
                      onOpenChange(false);
                    }}
                    title={[video.title, video.author, video.license].filter(Boolean).join(" · ")}
                    className="group relative block aspect-video w-full overflow-hidden rounded-lg border bg-muted transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img
                      src={video.thumbUrl}
                      alt={video.title ?? "Video"}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setBroken((b) => new Set(b).add(`${video.provider}-${video.id}`))}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    {video.durationMs != null && (
                      <span className="absolute right-1 top-1 rounded bg-black/70 px-1 font-mono text-[10px] text-white">
                        {minutes(video.durationMs)}
                      </span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1 pt-5 text-left text-[10px] leading-tight text-white">
                      <span className="block truncate font-medium">{video.title ?? "Untitled"}</span>
                      <span className="block truncate opacity-80">
                        {video.author ?? "Unknown author"} · {name}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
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

        <div className={cn("flex items-center justify-between gap-3")}>
          <a
            href={HOME[provider].url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
          >
            {HOME[provider].label}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <LiftedButton
            type="button"
            size="sm"
            className="flex items-center gap-2 border border-foreground/30 bg-background text-foreground"
            liftColor="muted"
            onClick={() => onOpenChange(false)}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </LiftedButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
