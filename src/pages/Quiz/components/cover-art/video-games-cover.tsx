import { ACCENT, ACCENT_FILL, DOT, FILL, LINE } from "./paint";

/** Video games: a gamepad — d-pad, sticks, face buttons in the primary. */
export function VideoGamesCover() {
  return (
    <>
      <path
        d="M116,72 L204,72 C226,72 240,90 244,116 C248,140 236,150 224,146 C214,143 208,128 196,124 L124,124 C112,128 106,143 96,146 C84,150 72,140 76,116 C80,90 94,72 116,72 Z"
        {...FILL}
      />
      {/* Shoulder buttons */}
      <path d="M112,72 C114,64 124,60 136,62" {...LINE} />
      <path d="M208,72 C206,64 196,60 184,62" {...LINE} />
      {/* D-pad */}
      <path d="M112,92 L120,92 L120,100 L128,100 L128,108 L120,108 L120,116 L112,116 L112,108 L104,108 L104,100 L112,100 Z" {...LINE} fill="currentColor" fillOpacity="0.45" />
      {/* Sticks */}
      <circle cx="140" cy="120" r="9" {...LINE} />
      <circle cx="140" cy="120" r="4" {...LINE} fill="currentColor" fillOpacity="0.3" />
      <circle cx="180" cy="120" r="9" {...LINE} />
      <circle cx="180" cy="120" r="4" {...LINE} fill="currentColor" fillOpacity="0.3" />
      {/* Start / select */}
      <line x1="150" y1="94" x2="156" y2="94" {...LINE} />
      <line x1="164" y1="94" x2="170" y2="94" {...LINE} />
      <g className="text-primary">
        <circle cx="208" cy="92" r="5" {...ACCENT_FILL} />
        <circle cx="220" cy="104" r="5" {...ACCENT} strokeWidth="2" />
        <circle cx="196" cy="104" r="5" {...ACCENT} strokeWidth="2" />
        <circle cx="208" cy="116" r="5" {...ACCENT} strokeWidth="2" />
      </g>
      <circle cx="84" cy="56" r="2" {...DOT} />
      <circle cx="244" cy="58" r="2" {...DOT} />
      <circle cx="160" cy="160" r="1.5" {...DOT} />
    </>
  );
}
