/** Gap between cards when a column is (re)numbered. */
export const POSITION_GAP = 1000;

/**
 * Position for a card dropped between `above` and `below` (lower position = higher in the column).
 * Returns null when the two neighbours are too close and the column should be renumbered first.
 */
export function positionBetween(above: number | null, below: number | null): number | null {
  if (above === null && below === null) return 0;
  if (above === null) return below! - POSITION_GAP;
  if (below === null) return above + POSITION_GAP;
  if (below - above < 1e-6) return null;
  return (above + below) / 2;
}
