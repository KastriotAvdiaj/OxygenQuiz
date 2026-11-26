import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** General knowledge: a light bulb, lit — rays and filament in the primary. */
export function GeneralKnowledgeCover() {
  return (
    <>
      {/* Glass */}
      <path d="M160,46 C134,46 118,64 118,86 C118,102 128,112 136,122 C140,128 142,132 142,138 L178,138 C178,132 180,128 184,122 C192,112 202,102 202,86 C202,64 186,46 160,46 Z" {...FILL} />
      <path d="M132,78 C134,66 142,60 150,58" {...FAINT} strokeOpacity="0.6" strokeWidth="2" />
      {/* Base */}
      <rect x="142" y="138" width="36" height="8" rx="2" {...LINE} />
      <rect x="144" y="146" width="32" height="8" rx="2" {...LINE} fill="currentColor" fillOpacity="0.3" />
      <path d="M150,154 L152,160 L168,160 L170,154" {...LINE} />
      <g className="text-primary">
        {/* Filament and its stems */}
        <path d="M152,138 L152,108 M168,138 L168,108" {...ACCENT} strokeWidth="2" />
        <path d="M152,108 q4,-8 8,0 t8,0" {...ACCENT} />
        {/* Rays */}
        <line x1="160" y1="24" x2="160" y2="34" {...ACCENT} />
        <line x1="112" y1="42" x2="119" y2="49" {...ACCENT} />
        <line x1="208" y1="42" x2="201" y2="49" {...ACCENT} />
        <line x1="94" y1="86" x2="104" y2="86" {...ACCENT} />
        <line x1="226" y1="86" x2="216" y2="86" {...ACCENT} />
      </g>
      <circle cx="96" cy="140" r="2" {...DOT} />
      <circle cx="232" cy="128" r="2" {...DOT} />
    </>
  );
}
