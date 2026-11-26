import { ACCENT, ACCENT_FILL, DOT, FAINT, FILL, LINE } from "./paint";

/** Geography: a globe on its stand, tilted, with a map pin on it in the primary. */
export function GeographyCover() {
  return (
    <>
      {/* Stand */}
      <path d="M160,152 L160,164" {...LINE} />
      <path d="M136,168 L184,168" {...LINE} />
      <path d="M108,64 A62,62 0 0 0 200,150" {...LINE} strokeOpacity="0.45" />
      {/* Globe */}
      <circle cx="156" cy="98" r="50" {...FILL} />
      <ellipse cx="156" cy="98" rx="22" ry="50" {...FAINT} strokeOpacity="0.45" />
      <ellipse cx="156" cy="98" rx="42" ry="50" {...FAINT} />
      <line x1="156" y1="48" x2="156" y2="148" {...FAINT} />
      <line x1="106" y1="98" x2="206" y2="98" {...FAINT} strokeOpacity="0.45" />
      <path d="M113,74 Q156,82 199,74" {...FAINT} />
      <path d="M113,122 Q156,114 199,122" {...FAINT} />
      {/* Two continents, roughly */}
      <path d="M126,70 C134,62 150,64 152,74 C154,84 142,86 140,96 C138,106 128,104 126,94 C124,86 120,78 126,70 Z" {...LINE} fill="currentColor" fillOpacity="0.3" />
      <path d="M170,104 C180,98 192,104 190,116 C188,128 176,134 170,126 C166,120 164,110 170,104 Z" {...LINE} fill="currentColor" fillOpacity="0.3" />
      <g className="text-primary">
        <path d="M182,58 C182,48 196,48 196,58 C196,66 189,74 189,74 C189,74 182,66 182,58 Z" {...ACCENT_FILL} />
        <circle cx="189" cy="58" r="2.6" fill="white" />
        <path d="M184,78 Q189,80 194,78" {...ACCENT} strokeWidth="2" />
      </g>
      <circle cx="96" cy="140" r="2" {...DOT} />
      <circle cx="228" cy="118" r="2" {...DOT} />
      <circle cx="232" cy="64" r="1.5" {...DOT} />
    </>
  );
}
