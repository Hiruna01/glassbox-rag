/**
 * Hand-drawn 16px icon set — 1.5px strokes, currentColor, no fills.
 * Kept in-house so the line weight matches the hairline system.
 */

type IconProps = React.SVGProps<SVGSVGElement>;

function base(props: IconProps): IconProps {
  return {
    width: 16,
    height: 16,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    ...props,
  };
}

/** Pipeline — three nodes flowing downward. */
export function PipelineIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="3" r="1.75" />
      <circle cx="8" cy="13" r="1.75" />
      <path d="M8 4.75v6.5" />
      <path d="M3 8h2.5M10.5 8H13" />
    </svg>
  );
}

/** Compare — two panes side by side. */
export function CompareIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2" y="3" width="5" height="10" rx="1" />
      <rect x="9" y="3" width="5" height="10" rx="1" />
    </svg>
  );
}

/** Log — ruled lines with a leading tick. */
export function LogIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 4h1M6 4h7" />
      <path d="M3 8h1M6 8h7" />
      <path d="M3 12h1M6 12h7" />
    </svg>
  );
}

/** Docs — a single sheet with a folded corner. */
export function DocsIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 2.75h5.5L12 5.25v8a.75.75 0 0 1-.75.75h-6.5A.75.75 0 0 1 4 13.25V3.5a.75.75 0 0 1 .75-.75Z" />
      <path d="M9.5 2.75v2.5H12" />
    </svg>
  );
}

/** Settings — instrument sliders, not a gear. */
export function SettingsIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 5h4.5M10.5 5H13" />
      <circle cx="9" cy="5" r="1.5" />
      <path d="M3 11h2.5M8.5 11H13" />
      <circle cx="7" cy="11" r="1.5" />
    </svg>
  );
}

/** Send — arrow up. */
export function SendIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 12.5v-9" />
      <path d="M4.5 7 8 3.5 11.5 7" />
    </svg>
  );
}

/** Play — run glyph for buttons. */
export function PlayIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5.5 3.5v9l7-4.5-7-4.5Z" />
    </svg>
  );
}

/** Chevron — points down; rotate for other directions. */
export function ChevronIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

/** Pause — two bars, the scrubber's other half. */
export function PauseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5.5 3.5v9M10.5 3.5v9" />
    </svg>
  );
}

/** Close — a plain ×. */
export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </svg>
  );
}

/** Inspect — a bracketed viewfinder. */
export function InspectIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 2.75H3.5A.75.75 0 0 0 2.75 3.5V6" />
      <path d="M10 2.75h2.5a.75.75 0 0 1 .75.75V6" />
      <path d="M6 13.25H3.5a.75.75 0 0 1-.75-.75V10" />
      <path d="M10 13.25h2.5a.75.75 0 0 0 .75-.75V10" />
      <circle cx="8" cy="8" r="1.25" />
    </svg>
  );
}
