import type { SVGProps } from "react";

/**
 * lucide-react dropped brand glyphs, so the Connect row uses these minimal
 * marks drawn from the same 24px grid and 2px stroke as the rest of the icon
 * set. They are stylistic stand-ins, not official brand assets.
 */
type IconProps = SVGProps<SVGSVGElement>;

const BASE_PROPS = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export function XIcon(props: IconProps) {
  return (
    <svg {...BASE_PROPS} {...props}>
      <path d="M4 4l16 16M20 4L4 20" />
    </svg>
  );
}

export function LinkedInIcon(props: IconProps) {
  return (
    <svg {...BASE_PROPS} {...props}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M8 11v6M8 8v.01M12 17v-3.5a2 2 0 0 1 4 0V17" />
    </svg>
  );
}

export function InstagramIcon(props: IconProps) {
  return (
    <svg {...BASE_PROPS} {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17 7v.01" />
    </svg>
  );
}

export function YouTubeIcon(props: IconProps) {
  return (
    <svg {...BASE_PROPS} {...props}>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="M10 9.5l5 2.5-5 2.5z" />
    </svg>
  );
}
