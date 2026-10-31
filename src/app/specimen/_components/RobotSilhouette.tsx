/**
 * Flat stand-in for the 3D sentinel (ai01): an egg helmet with a visor slit,
 * ball shoulders, a chest core and segmented limbs, traced from the model's
 * front view. Monochrome on purpose — it marks where the robot will stand;
 * the real one arrives in Phase 2. Decorative, so hidden from AT.
 */

const VIEW_W = 464;

// Left-side limbs; mirrored for the right side.
const limbs = (
  <>
    <ellipse cx="80" cy="212" rx="58" ry="46" />
    <rect
      x="44"
      y="236"
      width="66"
      height="126"
      rx="28"
      transform="rotate(9 77 300)"
    />
    <path d="M14 370h80q7 0 6 7l-9 75q-1 6-7 6H26q-6 0-7-6l-11-75q-1-7 6-7Z" />
    <rect x="31" y="482" width="42" height="82" rx="9" />
    <rect x="130" y="426" width="98" height="126" rx="18" />
    <rect x="150" y="560" width="62" height="46" rx="9" />
    <rect x="141" y="614" width="80" height="116" rx="12" />
    <rect x="156" y="738" width="50" height="40" rx="6" />
    <rect x="146" y="784" width="66" height="62" rx="10" />
  </>
);

export function RobotSilhouette({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${VIEW_W} 850`}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMin meet"
    >
      {/* antenna */}
      <rect x="221" y="2" width="22" height="26" rx="4" />
      {/* helmet with visor slit (evenodd hole) */}
      <path
        fillRule="evenodd"
        d="M232 22c40 0 66 30 66 74 0 40-24 68-66 68s-66-28-66-68c0-44 26-74 66-74Zm-36 52h72q6 0 6 6v10q0 6-6 6h-72q-6 0-6-6V80q0-6 6-6Z"
      />
      {/* neck ring */}
      <rect x="200" y="168" width="64" height="12" rx="6" />
      {/* chest with a ring cut around the core */}
      <path
        fillRule="evenodd"
        d="M124 184h216q10 0 9 10l-11 102q-1 10-11 10H137q-10 0-11-10l-11-102q-1-10 9-10Zm136 58a28 28 0 1 0-56 0 28 28 0 1 0 56 0Z"
      />
      <circle cx="232" cy="242" r="15" />
      {/* abdomen + pelvis */}
      <rect x="164" y="314" width="136" height="22" rx="5" />
      <rect x="174" y="342" width="116" height="22" rx="5" />
      <rect x="150" y="370" width="164" height="50" rx="10" />
      <g>{limbs}</g>
      <g transform={`matrix(-1 0 0 1 ${VIEW_W} 0)`}>{limbs}</g>
    </svg>
  );
}
