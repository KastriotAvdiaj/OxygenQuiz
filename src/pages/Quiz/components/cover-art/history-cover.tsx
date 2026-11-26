import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** History: a temple front — pediment, four columns, three steps; the pediment's edge in the primary. */
export function HistoryCover() {
  return (
    <>
      <line x1="70" y1="162" x2="250" y2="162" {...FAINT} />
      {/* Steps */}
      <rect x="96" y="148" width="128" height="10" {...FILL} />
      <rect x="104" y="140" width="112" height="8" {...LINE} />
      {/* Columns, each with a capital and a base, fluted by one faint line */}
      <rect x="114" y="82" width="12" height="58" {...LINE} />
      <rect x="140" y="82" width="12" height="58" {...LINE} />
      <rect x="168" y="82" width="12" height="58" {...LINE} />
      <rect x="194" y="82" width="12" height="58" {...LINE} />
      <line x1="120" y1="86" x2="120" y2="136" {...FAINT} />
      <line x1="146" y1="86" x2="146" y2="136" {...FAINT} />
      <line x1="174" y1="86" x2="174" y2="136" {...FAINT} />
      <line x1="200" y1="86" x2="200" y2="136" {...FAINT} />
      {/* Architrave */}
      <rect x="104" y="72" width="112" height="10" {...FILL} />
      {/* Pediment */}
      <path d="M100,72 L160,40 L220,72 Z" {...LINE} />
      <path d="M124,66 L160,48 L196,66 Z" {...FAINT} />
      <g className="text-primary">
        <path d="M98,72 L160,39 L222,72" {...ACCENT} />
      </g>
      <circle cx="82" cy="58" r="2" {...DOT} />
      <circle cx="240" cy="96" r="2" {...DOT} />
      <circle cx="232" cy="46" r="1.5" {...DOT} />
    </>
  );
}
