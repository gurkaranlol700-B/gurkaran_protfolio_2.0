/**
 * A small inline arrow (the site ships no icon kit, and the subset fonts
 * have no arrow glyphs). Decorative: the link around it is named by its text.
 * `out` (↗) marks a link that leaves the site; `back` (←) goes up a level.
 */
export function Arrow({
  direction,
  className,
}: {
  direction: "out" | "back";
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 12 12"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="square"
    >
      {direction === "out" ? (
        <path d="M3 9 9 3M4 3h5v5" />
      ) : (
        <path d="M10 6H2.5M6 2.5 2.5 6 6 9.5" />
      )}
    </svg>
  );
}
