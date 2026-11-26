import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Food & drink: a cup of coffee on its saucer, steam rising in the primary. */
export function FoodDrinkCover() {
  return (
    <>
      {/* Saucer */}
      <ellipse cx="156" cy="152" rx="62" ry="11" {...LINE} />
      <ellipse cx="156" cy="150" rx="34" ry="5" {...FAINT} strokeOpacity="0.45" />
      {/* Cup */}
      <path d="M116,92 L196,92 L190,132 C188,144 176,150 156,150 C136,150 124,144 122,132 Z" {...FILL} />
      <ellipse cx="156" cy="92" rx="40" ry="8" {...LINE} fill="currentColor" fillOpacity="0.3" />
      <path d="M194,102 C212,100 216,124 196,126" {...LINE} />
      <path d="M126,108 L128,124" {...FAINT} strokeOpacity="0.5" />
      <g className="text-primary">
        <path d="M144,80 C138,72 150,66 144,56 C140,50 146,44 146,44" {...ACCENT} />
        <path d="M160,82 C154,72 168,66 160,54 C156,48 162,40 162,40" {...ACCENT} />
        <path d="M176,80 C170,72 182,66 176,56" {...ACCENT} />
      </g>
      {/* A biscuit on the saucer */}
      <ellipse cx="212" cy="148" rx="12" ry="5" {...LINE} fill="currentColor" fillOpacity="0.45" transform="rotate(-8 212 148)" />
      <circle cx="88" cy="74" r="2" {...DOT} />
      <circle cx="236" cy="84" r="2" {...DOT} />
      <circle cx="96" cy="126" r="1.5" {...DOT} />
    </>
  );
}
