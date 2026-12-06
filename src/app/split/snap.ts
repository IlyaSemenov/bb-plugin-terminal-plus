// The snap of a dragged divider to the middle of its split, as bb's own dividers snap.

/** How near the middle, in pixels, a dragged divider snaps to it. */
const SNAP_IN_PX = 12

/** How far from the middle, in pixels, the pointer must move to free a snapped divider. */
const SNAP_OUT_PX = 30

/**
 * Creates the snap of one drag: it maps the ratio under the pointer to the ratio to show.
 * Once snapped, the divider holds the middle until the pointer is farther from it than it took to snap, so that it does not flicker at the edge.
 */
export function createMiddleSnap() {
  let snapped = false
  return (ratio: number, extent: number) => {
    const distance = Math.abs(ratio - 0.5) * extent
    snapped = distance <= (snapped ? SNAP_OUT_PX : SNAP_IN_PX)
    return snapped ? 0.5 : ratio
  }
}
