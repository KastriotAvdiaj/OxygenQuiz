import { ACCENT, DOT, FAINT, FILL, LINE } from "./paint";

/** Space & astronomy: a ringed planet with a moon on its orbit; the ring in the primary. */
export function SpaceCover() {
  return (
    <>
      {/* Orbit and moon */}
      <ellipse cx="160" cy="100" rx="108" ry="40" {...FAINT} transform="rotate(-12 160 100)" />
      <circle cx="252" cy="70" r="9" {...FILL} />
      {/* Planet: the ring's back half, the body, then the front half over it */}
      <g className="text-primary">
        <path d="M100,112 A64,18 -14 0 1 220,82" {...ACCENT} strokeOpacity="0.5" />
      </g>
      <circle cx="160" cy="98" r="40" {...FILL} />
      <path d="M126,84 Q160,92 194,82" {...FAINT} strokeOpacity="0.45" />
      <path d="M121,104 Q160,112 199,100" {...FAINT} strokeOpacity="0.45" />
      <g className="text-primary">
        <path d="M100,112 A64,18 -14 0 0 220,82" {...ACCENT} />
      </g>
      {/* Stars */}
      <path d="M86,52 l2,5 5,2 -5,2 -2,5 -2,-5 -5,-2 5,-2 Z" {...LINE} strokeWidth="1.5" />
      <path d="M232,150 l1.5,4 4,1.5 -4,1.5 -1.5,4 -1.5,-4 -4,-1.5 4,-1.5 Z" {...LINE} strokeWidth="1.5" />
      <circle cx="110" cy="152" r="2" {...DOT} />
      <circle cx="216" cy="40" r="2" {...DOT} />
      <circle cx="70" cy="110" r="1.5" {...DOT} />
      <circle cx="130" cy="36" r="1.5" {...DOT} />
    </>
  );
}
