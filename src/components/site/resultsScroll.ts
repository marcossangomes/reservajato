export const RESULTS_HEADER_ID = "directory-results-header";

/** Scrolls the results header (view toggle) to the top; no smooth scroll with reduced motion. */
// Top offset comes from the global `scroll-padding-top: 5rem` (globals.css); do not add scroll-mt.
export function scrollToResultsHeader(): void {
  const header = document.getElementById(RESULTS_HEADER_ID);
  if (!header) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  header.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
}
