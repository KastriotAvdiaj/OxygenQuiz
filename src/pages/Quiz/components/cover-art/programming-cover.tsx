import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Programming: an editor window with a few lines of code and a bracket pair in the primary. */
export function ProgrammingCover() {
  return (
    <>
      {/* Window */}
      <rect x="92" y="50" width="136" height="100" rx="8" {...LINE} />
      <path d="M92,58 A8,8 0 0 1 100,50 L220,50 A8,8 0 0 1 228,58 L228,66 L92,66 Z" {...FILL} />
      <circle cx="103" cy="58" r="2.5" {...LINE} strokeWidth="1.5" />
      <circle cx="112" cy="58" r="2.5" {...LINE} strokeWidth="1.5" />
      <circle cx="121" cy="58" r="2.5" {...LINE} strokeWidth="1.5" />
      {/* Line numbers and code */}
      <line x1="102" y1="80" x2="106" y2="80" {...FAINT} />
      <line x1="102" y1="92" x2="106" y2="92" {...FAINT} />
      <line x1="102" y1="104" x2="106" y2="104" {...FAINT} />
      <line x1="102" y1="116" x2="106" y2="116" {...FAINT} />
      <line x1="102" y1="128" x2="106" y2="128" {...FAINT} />
      <line x1="114" y1="80" x2="150" y2="80" {...LINE} strokeOpacity="0.55" />
      <line x1="156" y1="80" x2="178" y2="80" {...LINE} strokeOpacity="0.3" />
      <line x1="124" y1="92" x2="168" y2="92" {...LINE} strokeOpacity="0.3" />
      <line x1="124" y1="104" x2="146" y2="104" {...LINE} strokeOpacity="0.55" />
      <line x1="152" y1="104" x2="196" y2="104" {...LINE} strokeOpacity="0.3" />
      <line x1="134" y1="116" x2="160" y2="116" {...LINE} strokeOpacity="0.3" />
      <line x1="114" y1="128" x2="122" y2="128" {...LINE} strokeOpacity="0.55" />
      <g className="text-primary">
        <path d="M198,118 L188,128 L198,138" {...ACCENT} />
        <path d="M212,114 L204,142" {...ACCENT} />
        <path d="M218,118 L228,128 L218,138" {...ACCENT} />
        <line x1="128" y1="124" x2="128" y2="132" {...ACCENT} strokeWidth="2" />
      </g>
      <circle cx="78" cy="72" r="2" {...DOT} />
      <circle cx="244" cy="66" r="2" {...DOT} />
      <circle cx="84" cy="150" r="1.5" {...DOT} />
    </>
  );
}
