// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
export const MAIN_COLOR = "#f7bd48";
export const VOID_COLOR = "#6f9a8d";

const BRANCH_COLORS = ["#ff8b6b", "#86d4ff", "#d2b0ff", "#ff9fca", "#8ff0b5"];

export function getStrandColor(strandNames: string[], strand: string): string {
  const position = strandNames.indexOf(strand);
  if (position <= 0) return MAIN_COLOR;
  return BRANCH_COLORS[(position - 1) % BRANCH_COLORS.length];
}
