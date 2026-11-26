import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Mythology & folklore: an amphora with a wave band, a crescent moon over it in the primary. */
export function MythologyCover() {
  return (
    <>
      <line x1="104" y1="166" x2="216" y2="166" {...FAINT} />
      {/* Amphora: lip, neck, shoulders, belly, foot */}
      <path
        d="M146,46 L174,46 L170,54 L170,66 C196,72 204,96 200,118 C196,140 182,152 172,156 L174,164 L146,164 L148,156 C138,152 124,140 120,118 C116,96 124,72 150,66 L150,54 Z"
        {...FILL}
      />
      <line x1="144" y1="46" x2="176" y2="46" {...LINE} />
      {/* Handles */}
      <path d="M150,58 C134,56 128,66 132,80" {...LINE} />
      <path d="M170,58 C186,56 192,66 188,80" {...LINE} />
      {/* Bands */}
      <path d="M124,92 Q160,98 196,92" {...LINE} strokeOpacity="0.45" />
      <path d="M121,124 Q160,130 199,124" {...LINE} strokeOpacity="0.45" />
      <path d="M128,108 q6,-6 12,0 t12,0 t12,0 t12,0 t12,0 t6,0" {...LINE} strokeOpacity="0.6" />
      <g className="text-primary">
        <path d="M226,44 A16,16 0 1 0 238,72 A12,12 0 1 1 226,44 Z" {...ACCENT} strokeWidth="2.25" />
        <path d="M94,58 l2,5 5,2 -5,2 -2,5 -2,-5 -5,-2 5,-2 Z" {...ACCENT} strokeWidth="1.5" />
      </g>
      <circle cx="86" cy="118" r="2" {...DOT} />
      <circle cx="240" cy="124" r="2" {...DOT} />
      <circle cx="210" cy="30" r="1.5" {...DOT} />
    </>
  );
}
