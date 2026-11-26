import { ACCENT, ACCENT_FILL, DOT, FAINT, FILL, LINE } from "./paint";

/** Pop culture: a record on its turntable, the arm down, a note rising; the label in the primary. */
export function PopCultureCover() {
  return (
    <>
      {/* Plinth */}
      <rect x="92" y="52" width="140" height="104" rx="8" {...LINE} strokeOpacity="0.45" />
      {/* Record */}
      <circle cx="148" cy="104" r="44" {...FILL} />
      <circle cx="148" cy="104" r="36" {...FAINT} />
      <circle cx="148" cy="104" r="28" {...FAINT} />
      <circle cx="148" cy="104" r="20" {...FAINT} strokeOpacity="0.35" />
      <g className="text-primary">
        <circle cx="148" cy="104" r="11" {...ACCENT_FILL} />
      </g>
      <circle cx="148" cy="104" r="2" fill="white" />
      {/* Tonearm */}
      <circle cx="212" cy="68" r="6" {...LINE} />
      <path d="M212,74 L212,112 L190,128" {...LINE} />
      <rect x="183" y="124" width="10" height="7" rx="1.5" transform="rotate(-36 188 127.5)" {...LINE} fill="currentColor" fillOpacity="0.45" />
      {/* A note */}
      <g className="text-primary">
        <path d="M232,48 L232,26 L246,22 L246,42" {...ACCENT} strokeWidth="2" />
        <ellipse cx="228" cy="48" rx="4.5" ry="3.5" {...ACCENT_FILL} />
        <ellipse cx="242" cy="43" rx="4.5" ry="3.5" {...ACCENT_FILL} />
      </g>
      <circle cx="78" cy="80" r="2" {...DOT} />
      <circle cx="252" cy="142" r="2" {...DOT} />
    </>
  );
}
