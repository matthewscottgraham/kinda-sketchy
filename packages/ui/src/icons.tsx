// Small line icons on a 16-unit grid, so they sit level with 13 px text. They take the current text colour.
import type { ReactNode } from "react";

interface Props {
  size?: number;
}

function Icon({ size = 14, children }: Props & { children: ReactNode }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const MenuIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
  </Icon>
);
export const PlusIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);
export const MoreIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" strokeWidth={2.2} />
  </Icon>
);
export const CheckIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m3 8.5 3.2 3.2L13 4.8" />
  </Icon>
);
export const SelectIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M4 2.5v10l3-2.8 2 4.3 1.8-.8-2-4.2h4.2z" />
  </Icon>
);
/** A curve through two points, one picked, with a handle. */
export const PointIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 13C4 7 8 4 13 3" />
    <rect x="1.5" y="11.5" width="3" height="3" />
    <path d="M9 2.5l4.5 4.5" />
    <rect x="10" y="1.5" width="3" height="3" fill="currentColor" />
  </Icon>
);
export const LassoIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M5 11.5C2.5 10.5 1.5 8.5 2 6.5 2.8 3.5 6 2 9.5 2.5S14.5 5.5 14 8s-3.5 4-7 3.5" strokeDasharray="2 1.6" />
    <path d="M5.5 11.5c-.5 1-.3 2.2.8 2.5" />
  </Icon>
);
export const BrushIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M13.5 2.5 7.5 9" />
    <path d="M7.5 9c-1.2-.6-2.6 0-3 1.3-.4 1.4-.9 2.4-2.5 3.2 2.6.6 5 .1 5.9-1.4.6-1 .5-2.2-.4-3.1z" />
  </Icon>
);
export const EraserIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M9.5 2.5 14 7l-6.5 6.5H4.5L2 11z" />
    <path d="M6 6l4.5 4.5" />
    <path d="M7.5 13.5H14" />
  </Icon>
);
export const WidthIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M2 11c3-1 4-6 6-6s3 5 6 6" />
    <path d="M8 2.5v1.5M8 8.5v5M6.5 12l1.5 1.5L9.5 12" />
  </Icon>
);
export const EyedropperIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M10 3.5l2.5 2.5" />
    <path d="M11 2.2a1.6 1.6 0 0 1 2.8 2.8L12.2 6.6 9.4 3.8z" />
    <path d="M10.6 5 4 11.6 3.2 14l-.7-.5.5-.7L5.4 12" />
  </Icon>
);
export const FillIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M7 2.5 12.5 8 7.5 13 2 7.5z" />
    <path d="M2 7.5h10.5" />
    <path d="M13.5 10.5c.8 1.1 1 1.7 1 2.1a1 1 0 0 1-2 0c0-.4.2-1 1-2.1z" />
  </Icon>
);
export const GradientIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
    <path d="M5 5.5v5M7.5 5.5v5" />
    <path d="M10 5.5v.01M10 8v.01M10 10.5v.01M12 6.7v.01M12 9.3v.01" />
  </Icon>
);
export const RegionIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" />
    <path d="M8 6v4M6 8h4" />
  </Icon>
);
export const StarIcon = ({ filled, ...p }: Props & { filled?: boolean }) => (
  <Icon {...p}>
    <path
      d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z"
      fill={filled ? "currentColor" : "none"}
    />
  </Icon>
);
export const RectangleIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="2.5" y="3.5" width="11" height="9" rx="0.5" />
  </Icon>
);
export const EllipseIcon = (p: Props) => (
  <Icon {...p}>
    <ellipse cx="8" cy="8" rx="5.5" ry="4.5" />
  </Icon>
);
export const PolygonIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M8 2.5l5.2 3.8-2 6.2H4.8l-2-6.2z" />
  </Icon>
);
export const LineIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 13L13 3" />
  </Icon>
);
export const HandIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M5.5 8.5V4a1 1 0 0 1 2 0v3.5V3a1 1 0 0 1 2 0v4.5V4a1 1 0 0 1 2 0v5c0 2.5-1.5 4.5-4 4.5-1.6 0-2.6-.8-3.4-2L2.6 9a1 1 0 0 1 1.6-1.2z" />
  </Icon>
);
export const EyeIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="1.8" />
  </Icon>
);
export const EyeOffIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 3l10 10M6.2 4c.6-.3 1.2-.5 1.8-.5 4 0 6.5 4.5 6.5 4.5a12 12 0 0 1-1.8 2.3M10 11.9c-.6.4-1.3.6-2 .6-4 0-6.5-4.5-6.5-4.5a12 12 0 0 1 2.3-2.8" />
  </Icon>
);
export const LockIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </Icon>
);
export const UnlockIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7" />
  </Icon>
);
export const SplitIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="2" y="3" width="12" height="10" rx="1" />
    <path d="M8 3v10" />
  </Icon>
);
export const TrashIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Icon>
);
export const ArrowUpIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M8 13V3M4 7l4-4 4 4" />
  </Icon>
);
export const ArrowDownIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M8 3v10M4 9l4 4 4-4" />
  </Icon>
);
export const PlayIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M5 3.5v9l7-4.5z" />
  </Icon>
);
export const PauseIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </Icon>
);
export const StepBackIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M4.5 3.5v9M12 3.5v9L6.5 8z" />
  </Icon>
);
export const StepForwardIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M11.5 3.5v9M4 3.5v9L9.5 8z" />
  </Icon>
);
export const DuplicateIcon = (p: Props) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
    <path d="M3.5 10.5h-1v-8h8v1" />
  </Icon>
);
export const ChevronDownIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M4 6l4 4 4-4" />
  </Icon>
);
export const ChevronUpIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M4 10l4-4 4 4" />
  </Icon>
);
