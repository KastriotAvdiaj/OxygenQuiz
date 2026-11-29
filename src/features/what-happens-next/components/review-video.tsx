import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { LiftedButton } from "@/common/LiftedButton";

interface ReviewVideoProps {
  leadUpUrl?: string | null;
  revealUrl?: string | null;
  stopFrameUrl?: string | null;
}

/**
 * A what-happens-next question in the results review: its stop frame, and a button that plays
 * the lead-up and the reveal back to back — the whole clip, now the answer is known. Before the
 * session reveals its answers the reveal is withheld, and only the lead-up plays.
 */
export function ReviewVideo({ leadUpUrl, revealUrl, stopFrameUrl }: ReviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [part, setPart] = useState<"frame" | "leadUp" | "reveal">("frame");
  if (!leadUpUrl && !stopFrameUrl) return null;

  const play = (next: "leadUp" | "reveal") => {
    setPart(next);
    // Play from the click: the gesture is what lets it play with sound.
    requestAnimationFrame(() => void videoRef.current?.play().catch(() => undefined));
  };

  const src = part === "reveal" ? revealUrl : leadUpUrl;

  return (
    <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-xl border-2 border-primary/20 bg-foreground/90">
      {part === "frame" ? (
        <>
          {stopFrameUrl && <img src={stopFrameUrl} alt="" className="absolute inset-0 h-full w-full object-contain" />}
          {leadUpUrl && (
            <div className="absolute inset-0 flex items-center justify-center">
              <LiftedButton onClick={() => play("leadUp")} className="flex items-center gap-2 px-4 py-1.5 text-sm">
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {revealUrl ? "Watch the whole clip" : "Watch the clip"}
              </LiftedButton>
            </div>
          )}
        </>
      ) : (
        <video
          ref={videoRef}
          key={src ?? "none"}
          src={src ?? undefined}
          playsInline
          controls
          onEnded={() => (part === "leadUp" && revealUrl ? play("reveal") : setPart("frame"))}
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
    </div>
  );
}
