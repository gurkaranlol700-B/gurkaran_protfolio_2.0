/**
 * "Skip to content": the first focusable element on the page, off-screen
 * until focused (styles: `.skip-link` in globals.css). The target must be
 * focusable (`<main id="main" tabIndex={-1}>`).
 */
export function SkipLink({ target = "main" }: { target?: string }) {
  return (
    <a className="skip-link" href={`#${target}`}>
      Skip to content
    </a>
  );
}
