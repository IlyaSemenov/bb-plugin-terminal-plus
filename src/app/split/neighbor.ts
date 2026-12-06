// Which pane a focus move reaches, from where the panes are on screen.

/** A pane's place on screen, for navigation between panes. */
export interface PaneRect {
  terminalId: string
  left: number
  top: number
  right: number
  bottom: number
}

/** A direction to move the focus in. */
export type Direction = "left" | "right" | "up" | "down"

/**
 * Finds the pane next to `from` in `direction`: among the panes beyond its edge that overlap it across that direction, the nearest, then the one that overlaps it most.
 */
export function findNeighbor(
  rects: readonly PaneRect[],
  from: PaneRect,
  direction: Direction,
): string | null {
  // A candidate may reach past the edge of `from` by up to `slack` pixels.
  const slack = 8
  let best: { id: string; distance: number; overlap: number } | null = null
  for (const rect of rects) {
    if (rect.terminalId === from.terminalId) continue
    const horizontal = direction === "left" || direction === "right"
    const distance =
      direction === "right"
        ? rect.left - from.right
        : direction === "left"
          ? from.left - rect.right
          : direction === "down"
            ? rect.top - from.bottom
            : from.top - rect.bottom
    if (distance < -slack) continue
    const overlap = horizontal
      ? Math.min(rect.bottom, from.bottom) - Math.max(rect.top, from.top)
      : Math.min(rect.right, from.right) - Math.max(rect.left, from.left)
    if (overlap <= 0) continue
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && overlap > best.overlap)
    ) {
      best = { id: rect.terminalId, distance, overlap }
    }
  }
  return best?.id ?? null
}
