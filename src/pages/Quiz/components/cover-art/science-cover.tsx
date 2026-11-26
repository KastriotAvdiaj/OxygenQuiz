import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Science: a conical flask, half full, bubbling; the liquid's surface and bubbles in the primary. */
export function ScienceCover() {
  return (
    <>
      {/* Bench line and a test tube behind */}
      <line x1="86" y1="158" x2="234" y2="158" {...FAINT} />
      <path d="M210,74 L210,146 A9,9 0 0 0 228,146 L228,74" {...LINE} strokeOpacity="0.4" />
      <line x1="205" y1="74" x2="233" y2="74" {...LINE} strokeOpacity="0.4" />
      <path d="M210,120 L228,120 L228,146 A9,9 0 0 1 210,146 Z" {...FILL} strokeOpacity="0" />
      {/* The flask */}
      <path d="M144,46 L144,86 L112,146 A8,8 0 0 0 119,158 L201,158 A8,8 0 0 0 208,146 L176,86 L176,46" {...LINE} />
      <line x1="138" y1="46" x2="182" y2="46" {...LINE} />
      <path d="M130,116 L190,116 L208,146 A8,8 0 0 1 201,158 L119,158 A8,8 0 0 1 112,146 Z" {...FILL} strokeOpacity="0" />
      <line x1="150" y1="62" x2="160" y2="62" {...FAINT} />
      <line x1="150" y1="72" x2="156" y2="72" {...FAINT} />
      <g className="text-primary">
        <path d="M130,116 Q145,110 160,116 T190,116" {...ACCENT} />
        <circle cx="148" cy="136" r="4" {...ACCENT} strokeWidth="2" />
        <circle cx="170" cy="128" r="3" {...ACCENT} strokeWidth="2" />
        <circle cx="160" cy="98" r="3.5" {...ACCENT} strokeWidth="2" />
        <circle cx="166" cy="76" r="2.5" {...ACCENT} strokeWidth="2" />
      </g>
      <circle cx="98" cy="64" r="2" {...DOT} />
      <circle cx="232" cy="52" r="2" {...DOT} />
      <circle cx="104" cy="108" r="1.5" {...DOT} />
    </>
  );
}
