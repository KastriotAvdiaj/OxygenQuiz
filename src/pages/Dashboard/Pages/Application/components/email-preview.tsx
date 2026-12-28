import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";

import { SegmentedControl } from "@/components/ui/segmented-control";

import type { EmailSample } from "../api/email-check";

type Screen = "desktop" | "phone";

const SCREENS = [
  {
    value: "desktop" as const,
    label: (
      <span className="flex items-center gap-1.5">
        <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
        Desktop
      </span>
    ),
  },
  {
    value: "phone" as const,
    label: (
      <span className="flex items-center gap-1.5">
        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
        Phone
      </span>
    ),
  },
];

/**
 * The email as it would arrive, at a desktop or a phone's width. It is the very HTML that gets
 * sent, in a frame of its own so the app's styles can't touch it — nor it the app's.
 *
 * `allow-same-origin` is only there to measure its height; without `allow-scripts` nothing in it
 * can run. Clicks don't reach it: a link would navigate the frame, not the page.
 */
export const EmailPreview = ({ sample }: { sample: EmailSample }) => {
  const [screen, setScreen] = useState<Screen>("desktop");
  const [height, setHeight] = useState(640);
  const frame = useRef<HTMLIFrameElement>(null);
  const observer = useRef<ResizeObserver | null>(null);

  // The frame's document is outside React: its height changes with its width and its web font.
  const measure = () => {
    observer.current?.disconnect();
    const body = frame.current?.contentDocument?.body;
    if (!body) return;
    const read = () => setHeight(Math.ceil(body.getBoundingClientRect().height));
    observer.current = new ResizeObserver(read);
    observer.current.observe(body);
    read();
  };
  useEffect(() => () => observer.current?.disconnect(), []);

  return (
    <section aria-label="Preview" className="min-w-0 overflow-hidden rounded-xl border border-foreground/15">
      <div className="flex items-center justify-between gap-3 border-b border-foreground/15 px-4 py-2.5">
        <p className="min-w-0 text-sm">
          <span className="text-muted-foreground">Subject: </span>
          <span className="font-medium">{sample.subject}</span>
        </p>
        {/* A phone can only show the phone's width. */}
        <SegmentedControl
          value={screen}
          onValueChange={setScreen}
          options={SCREENS}
          aria-label="Preview width"
          className="hidden shrink-0 sm:inline-flex"
        />
      </div>
      {/* The email's own page colour, so the frame has no visible edge — in dark mode too, as an
          email is always light. */}
      <div className="bg-[#e4e8f6]">
        <iframe
          key={sample.id}
          ref={frame}
          title={`Preview of ${sample.name}`}
          srcDoc={sample.html}
          sandbox="allow-same-origin"
          tabIndex={-1}
          onLoad={measure}
          style={{ height }}
          className={`pointer-events-none mx-auto block w-full transition-[max-width,height] duration-300 ease-out animate-in fade-in-0 motion-reduce:transition-none ${
            screen === "phone" ? "max-w-[375px]" : "max-w-[640px]"
          }`}
        />
      </div>
    </section>
  );
};
