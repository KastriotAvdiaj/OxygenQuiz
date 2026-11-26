import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Film & TV: a clapperboard, its arm raised, in front of a film reel; the stripes in the primary. */
export function FilmTvCover() {
  return (
    <>
      <line x1="90" y1="160" x2="230" y2="160" {...FAINT} />
      {/* A film reel behind, to the right */}
      <circle cx="238" cy="124" r="24" {...LINE} strokeOpacity="0.4" />
      <circle cx="238" cy="124" r="5" {...LINE} strokeOpacity="0.4" />
      <circle cx="238" cy="110" r="6" {...FAINT} strokeOpacity="0.45" />
      <circle cx="251" cy="130" r="6" {...FAINT} strokeOpacity="0.45" />
      <circle cx="225" cy="130" r="6" {...FAINT} strokeOpacity="0.45" />
      {/* Slate */}
      <rect x="112" y="78" width="96" height="70" rx="4" {...FILL} />
      <line x1="112" y1="94" x2="208" y2="94" {...LINE} />
      <line x1="122" y1="110" x2="170" y2="110" {...FAINT} strokeOpacity="0.5" />
      <line x1="122" y1="122" x2="190" y2="122" {...FAINT} strokeOpacity="0.5" />
      <line x1="122" y1="134" x2="158" y2="134" {...FAINT} strokeOpacity="0.5" />
      {/* Arm, raised from the hinge at the left */}
      <path d="M112,78 L198,52 L202,66 L116,92 Z" {...LINE} />
      <g className="text-primary">
        <path d="M122,75 L132,87 M144,68 L154,81 M165,62 L175,74 M187,55 L197,68" {...ACCENT} />
        <path d="M120,78 L130,94 M144,78 L154,94 M168,78 L178,94 M192,78 L202,94" {...ACCENT} />
      </g>
      <rect x="112" y="78" width="96" height="16" {...LINE} />
      <circle cx="114" cy="85" r="2.5" {...LINE} fill="currentColor" fillOpacity="0.45" />
      <circle cx="86" cy="64" r="2" {...DOT} />
      <circle cx="240" cy="70" r="2" {...DOT} />
    </>
  );
}
