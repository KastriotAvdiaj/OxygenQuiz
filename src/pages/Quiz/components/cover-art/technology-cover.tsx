import { ACCENT, ACCENT_FILL, DOT, FAINT, FILL, LINE } from "./paint";

/** Technology: a chip on a board, traces running off to pads; the core in the primary. */
export function TechnologyCover() {
  return (
    <>
      {/* Traces */}
      <path d="M134,78 L134,60 L104,60 L104,44" {...FAINT} strokeOpacity="0.45" />
      <path d="M186,78 L186,52 L222,52" {...FAINT} strokeOpacity="0.45" />
      <path d="M134,122 L134,146 L96,146" {...FAINT} strokeOpacity="0.45" />
      <path d="M186,122 L186,140 L214,140 L214,156" {...FAINT} strokeOpacity="0.45" />
      <path d="M126,100 L82,100" {...FAINT} strokeOpacity="0.45" />
      <path d="M194,100 L238,100" {...FAINT} strokeOpacity="0.45" />
      <circle cx="104" cy="41" r="3.5" {...LINE} />
      <circle cx="225" cy="52" r="3.5" {...LINE} />
      <circle cx="93" cy="146" r="3.5" {...LINE} />
      <circle cx="214" cy="159" r="3.5" {...LINE} />
      <circle cx="79" cy="100" r="3.5" {...LINE} />
      <circle cx="241" cy="100" r="3.5" {...LINE} />
      {/* Pins */}
      <line x1="142" y1="70" x2="142" y2="78" {...LINE} />
      <line x1="154" y1="70" x2="154" y2="78" {...LINE} />
      <line x1="166" y1="70" x2="166" y2="78" {...LINE} />
      <line x1="178" y1="70" x2="178" y2="78" {...LINE} />
      <line x1="142" y1="122" x2="142" y2="130" {...LINE} />
      <line x1="154" y1="122" x2="154" y2="130" {...LINE} />
      <line x1="166" y1="122" x2="166" y2="130" {...LINE} />
      <line x1="178" y1="122" x2="178" y2="130" {...LINE} />
      <line x1="118" y1="88" x2="126" y2="88" {...LINE} />
      <line x1="118" y1="112" x2="126" y2="112" {...LINE} />
      <line x1="194" y1="88" x2="202" y2="88" {...LINE} />
      <line x1="194" y1="112" x2="202" y2="112" {...LINE} />
      {/* Package */}
      <rect x="126" y="78" width="68" height="44" rx="5" {...FILL} />
      <g className="text-primary">
        <rect x="146" y="88" width="28" height="24" rx="3" {...ACCENT} />
        <circle cx="134" cy="86" r="2" {...ACCENT_FILL} />
      </g>
      <circle cx="252" cy="70" r="2" {...DOT} />
      <circle cx="70" cy="130" r="1.5" {...DOT} />
    </>
  );
}
