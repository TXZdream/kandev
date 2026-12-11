/** Formats a commented line range, e.g. "L10" or "L10-15". */
export function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
}
