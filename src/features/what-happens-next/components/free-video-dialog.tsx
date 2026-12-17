import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, CloudOff, ExternalLink, Loader2, RefreshCw, Search, Shuffle, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LiftedButton } from "@/common/LiftedButton";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/Api-client";
import { cn } from "@/utils/cn";
import {
  MAX_FREE_VIDEO_QUERY,
  useFreeVideoProviders,
  useFreeVideoSearch,
  type FreeVideo,
  type FreeVideoProviderId,
} from "../api/free-videos";
import { SUGGESTED_TOPICS, pick } from "../free-video-topics";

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
 *
 * Mount it with a new `key` each time it opens: the suggestions are drawn at mount, so that is
 * what makes them different on every visit (and leaves the last search behind).
 */
export function FreeVideoDialog({ open, onOpenChange, onPick }: FreeVideoDialogProps) {
  const providers = useFreeVideoProviders(open);
  const available = ORDER.filter((id) => providers.data?.some((p) => p.id === id && p.enabled));
  const [chosen, setChosen] = useState<FreeVideoProviderId>("pexels");
  const provider = available.includes(chosen) ? chosen : (available[0] ?? "nasa");
  const name = providers.data?.find((p) => p.id === provider)?.name ?? provider;
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  // Drawn once per mount (the editor remounts the dialog on every open), one topic per library.
  const [topics, setTopics] = useState(() => {
    const drawn = {} as Record<FreeVideoProviderId, string>;
    for (const id of ORDER) drawn[id] = pick(SUGGESTED_TOPICS[id]);
    return drawn;
  });
  const suggesting = query === "";
  const shown = suggesting ? topics[provider] : query;
  // Search pressed with nothing typed: say so beside the suggestions rather than doing nothing.
  const [askedEmpty, setAskedEmpty] = useState(false);
  const search = useFreeVideoSearch(provider, open ? shown : "");
  const others = available.filter((id) => id !== provider);
  const nameOf = (id: FreeVideoProviderId) => providers.data?.find((p) => p.id === id)?.name ?? id;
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
            setAskedEmpty(draft.trim() === "");
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={draft}
              maxLength={MAX_FREE_VIDEO_QUERY}
              onChange={(e) => {
                setDraft(e.target.value);
                setAskedEmpty(false);
              }}
              placeholder={PLACEHOLDER[provider]}
              aria-label="Search free videos"
              className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <LiftedButton type="submit" size="sm" className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Search
          </LiftedButton>
        </form>

        {/* What is showing: suggestions with a way to another topic, or the search's own words. */}
        {!search.isError && (
          <div className="flex min-h-7 items-center justify-between gap-2 text-sm text-muted-foreground">
            {suggesting ? (
              <>
                <p aria-live="polite">
                  {askedEmpty ? "Type what you're looking for — or pick one of these. " : "Suggestions: "}
                  <span className="font-medium text-foreground">{topics[provider]}</span>
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={() => {
                    setTopics((t) => ({ ...t, [provider]: pick(SUGGESTED_TOPICS[provider], t[provider]) }));
                    setAskedEmpty(false);
                  }}
                >
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  Something else
                </Button>
              </>
            ) : (
              <p>
                Results for <span className="font-medium text-foreground">“{query}”</span> on {name}
              </p>
            )}
          </div>
        )}

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {search.isError && items.length === 0 ? (
            <Unavailable
              name={name}
              error={search.error}
              retrying={search.isFetching}
              onRetry={() => search.refetch()}
              others={others.map((id) => ({ id, name: nameOf(id) }))}
              onSwitch={setChosen}
            />
          ) : search.isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Searching" />
            </div>
          ) : items.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {suggesting ? `Nothing to suggest on ${name} right now — search for a topic.` : `Nothing found for “${query}” on ${name}.`}
            </p>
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
                    className="group relative block aspect-video w-full overflow-hidden rounded-lg border border-foreground/5 bg-muted dark:border-border transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          {search.isFetchNextPageError && (
            <p role="alert" className="flex items-center justify-center gap-2 pt-3 text-sm text-muted-foreground">
              {name} didn't send more results.
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => search.fetchNextPage()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Try again
              </Button>
            </p>
          )}
          {search.hasNextPage && !search.isFetchNextPageError && (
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

interface UnavailableProps {
  name: string;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
  others: { id: FreeVideoProviderId; name: string }[];
  onSwitch: (id: FreeVideoProviderId) => void;
}

/**
 * A library that didn't answer, said in the results' place: what happened, in the server's words,
 * and the two ways on — try it again, or another library. The libraries are outside services; a
 * busy one is normal, and nothing else in the editor is affected.
 */
function Unavailable({ name, error, retrying, onRetry, others, onSwitch }: UnavailableProps) {
  const status = (error as { response?: { status?: number } })?.response?.status;
  const title =
    status === 429 ? "Too many searches for now" : status === 503 || status === undefined ? `${name} isn't available right now` : `${name} didn't answer`;
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mx-auto flex max-w-sm flex-col items-center gap-2 py-10 text-center"
    >
      <CloudOff className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">
        {apiErrorMessage(error)} {status === 429 ? "Try again later." : "It's usually back within minutes."}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onRetry} disabled={retrying}>
          <RefreshCw className={cn("h-3.5 w-3.5", retrying && "animate-spin")} aria-hidden="true" />
          Try again
        </Button>
        {others.map((o) => (
          <Button key={o.id} type="button" variant="ghost" size="sm" onClick={() => onSwitch(o.id)}>
            Search {o.name} instead
          </Button>
        ))}
      </div>
    </motion.div>
  );
}
