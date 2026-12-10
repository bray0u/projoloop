import type { ReactNode } from 'react';

const sign = (shapes: ReactNode) =>
  function Sign() {
    return (
      <svg
        aria-hidden
        width={16}
        height={16}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
      >
        {shapes}
      </svg>
    );
  };

export const DrivenFirstIcon = sign(
  <>
    <path d="M7 4h7M7 8h7M7 12h5" />
    <path d="M3 13V3.5M1.5 5L3 3.5 4.5 5" strokeLinejoin="round" />
  </>,
);

export const ReactIcon = sign(<path d="M2 8v0M5 5v6M8 2v12M11 5v6M14 8v0" />);

export const BindIcon = sign(
  <>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 8V3.5" />
  </>,
);

export const PickIcon = sign(
  <>
    <path d="M10 2.5l3.5 3.5-1.5 1.5-3.5-3.5z" />
    <path d="M9.5 5.5l-6 6v1h1l6-6" />
  </>,
);

export const TimelineIcon = sign(
  <>
    <path d="M2.5 11.5L6.5 5.5l3.5 4L13.5 4" />
    <circle cx="6.5" cy="5.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="10" cy="9.5" r="1.3" fill="currentColor" stroke="none" />
  </>,
);

export const CloseIcon = sign(<path d="M3 3l10 10M13 3L3 13" />);

export const DropIcon = sign(
  <path d="M4.5 6.5L8 10l3.5-3.5" strokeLinejoin="round" />,
);

export const GoIcon = sign(
  <path d="M6.5 4.5L10 8l-3.5 3.5" strokeLinejoin="round" />,
);

export const EyeIcon = sign(
  <>
    <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="1.9" />
  </>,
);

export const EyeOffIcon = sign(
  <>
    <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="1.9" />
    <path d="M2.5 2.5l11 11" />
  </>,
);

export const SearchIcon = sign(
  <>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14" />
  </>,
);

export const SideColumnIcon = sign(
  <>
    <rect x="2.5" y="3" width="11" height="10" rx="1" />
    <path d="M9.5 3v10" />
  </>,
);

export const LayerIcon = sign(
  <>
    <path d="M8 2.5l5.5 3L8 8.5 2.5 5.5z" />
    <path d="M2.5 8.5L8 11.5l5.5-3" />
    <path d="M2.5 11L8 14l5.5-3" />
  </>,
);

const frame = <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" />;

export const GradientIcon = sign(
  <>
    {frame}
    <path
      d="M2.5 12.5L13.5 3.5v7.5a1.5 1.5 0 0 1-1.5 1.5z"
      fill="currentColor"
      fillOpacity={0.55}
      stroke="none"
    />
  </>,
);

export const SolidColorIcon = sign(
  <rect
    x="2.5"
    y="3.5"
    width="11"
    height="9"
    rx="1.5"
    fill="currentColor"
    fillOpacity={0.55}
  />,
);

export const TextIcon = sign(
  <>
    {frame}
    <path d="M5 6h6M8 6v5" />
  </>,
);

export const ShaderIcon = sign(
  <path d="M6 4.5L2.5 8 6 11.5M10 4.5L13.5 8 10 11.5" />,
);

export const ImageIcon = sign(
  <>
    {frame}
    <path d="M3 11.5l3-3 2.5 2.5 2-2 2.5 2.5" />
    <circle cx="10.5" cy="6.3" r="1" fill="currentColor" stroke="none" />
  </>,
);

export const VideoIcon = sign(
  <>
    {frame}
    <path d="M6.8 5.8v4.4L10.6 8z" fill="currentColor" strokeLinejoin="round" />
  </>,
);

export const SequenceIcon = sign(
  <>
    <rect x="5" y="2.5" width="8.5" height="7" rx="1" />
    <path d="M3.5 5v6.5a1 1 0 0 0 1 1h7" />
    <path d="M2 7.5v6h6" />
  </>,
);

export const PlaylistIcon = sign(
  <>
    <path d="M2.5 4.5h8M2.5 8h5.5M2.5 11.5h4" />
    <path
      d="M10.2 8.6v4.6l3.6-2.3z"
      fill="currentColor"
      strokeLinejoin="round"
    />
  </>,
);

export const CameraIcon = sign(
  <>
    <rect x="2" y="4.5" width="8.5" height="7" rx="1.5" />
    <path d="M10.5 7.2L14 5.5v5L10.5 8.8" />
  </>,
);

export const ScreenIcon = sign(
  <>
    <rect x="2" y="3" width="12" height="8" rx="1" />
    <path d="M8 11v2M5.5 13.5h5" />
  </>,
);

const links = (
  <>
    <path d="M6.5 9.5l3-3" />
    <path d="M7.5 5l1-1a2.5 2.5 0 013.5 3.5l-1 1" />
    <path d="M8.5 11l-1 1a2.5 2.5 0 01-3.5-3.5l1-1" />
  </>
);

export const LinkIcon = sign(links);

export const MissingIcon = sign(
  <>
    {links}
    <path d="M2.5 2.5l11 11" />
  </>,
);

export const EffectIcon = sign(
  <>
    <path
      d="M7 2.5l1.2 3.3 3.3 1.2-3.3 1.2L7 11.5 5.8 8.2 2.5 7l3.3-1.2z"
      strokeLinejoin="round"
    />
    <path d="M12 10.5v3M10.5 12h3" />
  </>,
);

export const MaskIcon = sign(
  <>
    <path
      d="M2 6.3c2-1.1 4-1.1 6 0 2-1.1 4-1.1 6 0v2.6c0 1.6-1.4 2.7-3 2.7-1.3 0-2.2-.8-3-1.8-.8 1-1.7 1.8-3 1.8-1.6 0-3-1.1-3-2.7z"
      strokeLinejoin="round"
    />
    <circle cx="5.2" cy="8.4" r=".9" fill="currentColor" stroke="none" />
    <circle cx="10.8" cy="8.4" r=".9" fill="currentColor" stroke="none" />
  </>,
);

export const MaskAddIcon = sign(
  <>
    <circle cx="6" cy="8" r="4" fill="currentColor" />
    <circle cx="10" cy="8" r="4" fill="currentColor" />
  </>,
);

export const MaskSubtractIcon = sign(
  <>
    <path d="M8 4.54A4 4 0 1 0 8 11.46A4 4 0 0 1 8 4.54Z" fill="currentColor" />
    <circle cx="6" cy="8" r="4" />
    <circle cx="10" cy="8" r="4" />
  </>,
);

export const MaskIntersectIcon = sign(
  <>
    <circle cx="6" cy="8" r="4" />
    <circle cx="10" cy="8" r="4" />
    <path d="M8 4.54A4 4 0 0 1 8 11.46A4 4 0 0 1 8 4.54Z" fill="currentColor" />
  </>,
);

export const MaskExcludeIcon = sign(
  <path
    fillRule="evenodd"
    fill="currentColor"
    d="M2 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0ZM6 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z"
  />,
);

export const CostIcon = sign(
  <>
    <path d="M2.5 11.5a5.5 5.5 0 0 1 11 0" />
    <path d="M8 11.5l2.6-3.6" />
    <circle cx="8" cy="11.5" r=".9" fill="currentColor" stroke="none" />
  </>,
);

export const RenameIcon = sign(
  <path
    d="M3 13l.6-2.8 7-7 2.2 2.2-7 7zM9.4 4.4l2.2 2.2"
    strokeLinejoin="round"
  />,
);

export const DuplicateIcon = sign(
  <>
    <rect x="6" y="6" width="7.5" height="7.5" rx="1.5" />
    <path d="M3.5 10V4a1.5 1.5 0 0 1 1.5-1.5h6" />
  </>,
);

export const DuplicateLinkedIcon = sign(
  <>
    <path d="M3.5 10V4a1.5 1.5 0 0 1 1.5-1.5h6" />
    <g transform="translate(4.2 4.2) scale(0.74)" strokeWidth={2.1}>
      {links}
    </g>
  </>,
);

export const DeleteIcon = sign(
  <path
    d="M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.6 9h5.8l.6-9M6.8 7v4M9.2 7v4"
    strokeLinejoin="round"
  />,
);

export const SettingsIcon = sign(
  <g transform="scale(0.6667)" strokeWidth={2.2} strokeLinejoin="round">
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.6a7.6 7.6 0 0 0-2.6 1.5l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.5 2.6h4l.5-2.6a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z" />
  </g>,
);

export const CopyIcon = sign(
  <g strokeLinejoin="round">
    <rect x="3.5" y="3" width="9" height="11" rx="1.5" />
    <path d="M6 3V2h4v1M6 7h4M6 9.6h4" />
  </g>,
);

export const SortIcon = sign(<path d="M2.5 4h11M2.5 8h7.5M2.5 12h4" />);

export const ConfirmIcon = sign(
  <path d="M3 8.5l3.2 3.2L13 4.8" strokeWidth={2.4} strokeLinejoin="round" />,
);

export const UpdateIcon = sign(
  <path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3" strokeLinejoin="round" />,
);

export const ResetIcon = sign(
  <path
    d="M5.5 3.5L2.5 6.5l3 3M2.5 6.5h7a3.5 3.5 0 0 1 0 7H6"
    strokeLinejoin="round"
  />,
);

export const ReassignControlIcon = sign(
  <path d="M3 5.5h9.5L10 3M13 10.5H3.5L6 13" strokeLinejoin="round" />,
);

export const ReassignTargetIcon = sign(
  <>
    <circle cx="8" cy="8" r="4.5" />
    <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" />
  </>,
);

export const WarningIcon = sign(
  <path d="M8 2.5l6 10.5H2zM8 6.5v3M8 11.3v.2" strokeLinejoin="round" />,
);

export const AddIcon = sign(<path d="M8 3v10M3 8h10" />);

export const ZoomOutIcon = sign(<path d="M3 8h10" />);

export const FitIcon = sign(
  <path
    d="M2.5 3v10M13.5 3v10M5.5 8h5M7 6L5 8l2 2M9 6l2 2-2 2"
    strokeLinejoin="round"
  />,
);

export const PlayIcon = sign(
  <path d="M5 3.5v9L12.5 8z" fill="currentColor" strokeLinejoin="round" />,
);

export const PauseIcon = sign(<path d="M5.5 4v8M10.5 4v8" strokeWidth={2.4} />);

export const StopIcon = sign(
  <rect
    x="4"
    y="4"
    width="8"
    height="8"
    rx="1"
    fill="currentColor"
    stroke="none"
  />,
);

export function LoadingIcon() {
  return (
    <svg
      aria-hidden
      className="spinning"
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
    >
      <path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5" />
    </svg>
  );
}

export const PlayPauseIcon = sign(
  <>
    <path d="M2.5 4.5v7L7 8z" fill="currentColor" strokeLinejoin="round" />
    <path d="M10 4.5v7M13 4.5v7" strokeWidth={2} />
  </>,
);

export const RestartIcon = sign(
  <>
    <path d="M4 3.5v9" />
    <path d="M12.5 3.5v9L6.5 8z" fill="currentColor" strokeLinejoin="round" />
  </>,
);

export const PreviousIcon = sign(
  <path
    d="M7.5 4.5v7L3 8zM13 4.5v7L8.5 8z"
    fill="currentColor"
    strokeLinejoin="round"
  />,
);

export const NextIcon = sign(
  <path
    d="M8.5 4.5v7L13 8zM3 4.5v7L7.5 8z"
    fill="currentColor"
    strokeLinejoin="round"
  />,
);

export const AddNextIcon = sign(
  <>
    <path d="M2.5 4h8M2.5 8h4.5M2.5 12h4.5" />
    <path d="M11.5 8v5M9 10.5h5" />
  </>,
);

export const LoopIcon = sign(
  <g strokeLinejoin="round">
    <path d="M3 7a5 5 0 0 1 8.5-3.2L13 5.5" />
    <path d="M13 2.5v3h-3" />
    <path d="M13 9a5 5 0 0 1-8.5 3.2L3 10.5" />
    <path d="M3 13.5v-3h3" />
  </g>,
);

export const SlidersIcon = sign(
  <>
    <path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" />
    <circle cx="10" cy="4.5" r="1.5" />
    <circle cx="6" cy="11.5" r="1.5" />
  </>,
);

export const SkipIcon = sign(
  <>
    <path d="M2.5 11a5.6 5.6 0 0 1 10.4-3.2" />
    <path d="M13.3 4.3v3.6H9.7" strokeLinejoin="round" />
    <circle cx="8" cy="12.6" r="1.2" fill="currentColor" stroke="none" />
  </>,
);

export const UnqueueIcon = sign(
  <>
    <path d="M2.5 4h8M2.5 8h4.5M2.5 12h4.5" />
    <path d="M9 10.5h5" />
  </>,
);

export const ShuffleIcon = sign(
  <g strokeLinejoin="round">
    <path d="M2.5 4.5h2.2c1.2 0 2 .6 2.6 1.6l1.4 3.8c.6 1 1.4 1.6 2.6 1.6h2.2" />
    <path d="M2.5 11.5h2.2c.9 0 1.6-.3 2.1-.9M9.2 5.4c.5-.6 1.2-.9 2.1-.9h2.2" />
    <path d="M12 3l1.5 1.5L12 6M12 10l1.5 1.5L12 13" />
  </g>,
);

export const InspectorIcon = sign(
  <>
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
    <circle cx="5.5" cy="4.5" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="10.5" cy="8" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="7" cy="11.5" r="1.7" fill="currentColor" stroke="none" />
  </>,
);

export const LinearIcon = sign(<path d="M2 13.5L14 2.5" />);

export const LogIcon = sign(<path d="M2 13.5C8 13.5 11.5 10 14 2.5" />);

export const FullscreenIcon = sign(
  <path
    d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"
    strokeLinejoin="round"
  />,
);

export const ProjectorIcon = sign(
  <>
    <rect x="1.5" y="5.5" width="13" height="6.5" rx="1.5" />
    <circle cx="10.5" cy="8.75" r="1.7" />
    <path d="M4 8.75h2.5M4 12v1.5M12 12v1.5" />
  </>,
);

export const PresetsIcon = sign(
  <>
    <path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" />
    <circle cx="10" cy="4.5" r="1.5" />
    <circle cx="6" cy="11.5" r="1.5" />
  </>,
);

export const MineIcon = sign(
  <>
    <circle cx="8" cy="5.5" r="2.5" />
    <path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" />
  </>,
);

export const BookmarkIcon = sign(
  <path d="M4 2.5h8v11l-4-3-4 3z" strokeLinejoin="round" />,
);

export const ShowIcon = sign(
  <>
    <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.5" />
    <rect x="9" y="2.5" width="4.5" height="4.5" rx="0.5" />
    <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.5" />
    <rect x="9" y="9" width="4.5" height="4.5" rx="0.5" />
  </>,
);

export const OffIcon = sign(
  <>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M4.2 11.8l7.6-7.6" />
  </>,
);

export const LockIcon = sign(
  <>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </>,
);

export const HealthIcon = sign(
  <path d="M1.5 8.5h3l1.5-4 3 8 1.5-4h4" strokeLinejoin="round" />,
);

export const ClipIcon = sign(
  <>
    <rect x="1.5" y="5.5" width="13" height="5" rx="1" />
    <path d="M4.5 5.5v5" />
  </>,
);

export const SurfaceIcon = sign(
  <path d="M3 3.5l10 1-1 8.5-9.5-1.5z" strokeLinejoin="round" />,
);

export const StartCutIcon = sign(
  <path d="M2 12h6V4h6" strokeLinejoin="round" />,
);

export const StartFadeIcon = sign(
  <path d="M2 12h1.5l9-8H14" strokeLinejoin="round" />,
);

export const StartCrossfadeIcon = sign(
  <>
    <path d="M2 12h1.5l9-8H14" strokeLinejoin="round" />
    <path d="M2 4h1.5l9 8H14" strokeLinejoin="round" />
  </>,
);

export const EndCutIcon = sign(<path d="M2 4h6v8h6" strokeLinejoin="round" />);

export const EndFadeIcon = sign(
  <path d="M2 4h1.5l9 8H14" strokeLinejoin="round" />,
);
