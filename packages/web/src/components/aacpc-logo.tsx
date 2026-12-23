import { useId } from "react";

const CLIPS: Record<string, string> = {
  a1: "M 0 0 L 264.665 0 L 139.045 220 L 0 220 Z",
  a2: "M 0 0 L 450.665 0 L 325.045 220 L 0 220 Z",
  c1: "M 0 0 L 636.665 0 L 511.045 220 L 0 220 Z",
  p1: "M 692.415 0 L 946.685 0 L 946.685 220 L 566.795 220 Z",
  c2: "M 0 0 L 988.665 0 L 863.045 220 L 0 220 Z",
};

const PATHS: { d: string; cap: "butt" | "round"; clip?: keyof typeof CLIPS }[] = [
  {
    d: "M 220.125 180 L 137.562 37 A 36 36 0 0 0 75.208 37 L 23.823 126 A 36 36 0 0 0 55 180",
    cap: "round",
  },
  { d: "M 55 180 L 191.385 180", cap: "round", clip: "a1" },
  {
    d: "M 406.125 180 L 323.562 37 A 36 36 0 0 0 261.208 37 L 209.823 126 A 36 36 0 0 0 241 180",
    cap: "round",
  },
  { d: "M 241 180 L 377.385 180", cap: "round", clip: "a2" },
  {
    d: "M 509.562 37 A 36 36 0 0 0 447.208 37 L 395.823 126 A 36 36 0 0 0 427 180",
    cap: "butt",
  },
  { d: "M 427 180 L 563.385 180", cap: "round", clip: "c1" },
  {
    d: "M 528.515 201 L 623.208 37 A 36 36 0 0 1 685.562 37 L 736.947 126 A 36 36 0 0 1 705.77 180",
    cap: "round",
  },
  { d: "M 705.77 180 L 564.385 180", cap: "round", clip: "p1" },
  {
    d: "M 861.562 37 A 36 36 0 0 0 799.208 37 L 747.823 126 A 36 36 0 0 0 779 180",
    cap: "butt",
  },
  { d: "M 779 180 L 915.385 180", cap: "round", clip: "c2" },
];

type AacpcLogoProps = {
  className?: string;
  title?: string;
};

export function AacpcLogo({ className = "h-5 w-auto", title = "AACPC" }: AacpcLogoProps) {
  const uid = `aacpc-logo-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 896.685 220"
      fill="none"
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        {Object.entries(CLIPS).map(([name, d]) => (
          <clipPath key={name} id={`${uid}-${name}`} clipPathUnits="userSpaceOnUse">
            <path d={d} />
          </clipPath>
        ))}
      </defs>
      <g stroke="currentColor" strokeWidth={38} strokeLinejoin="round" fill="none">
        {PATHS.map((path, index) => (
          <path
            key={index}
            d={path.d}
            strokeLinecap={path.cap}
            clipPath={path.clip ? `url(#${uid}-${path.clip})` : undefined}
          />
        ))}
      </g>
    </svg>
  );
}
