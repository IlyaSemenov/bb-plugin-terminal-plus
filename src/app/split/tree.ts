// Pure operations on the pane tree of a tab's layout that a window makes on its own: the sizes of its splits.

import type { PaneNode } from "../../contracts/layout"

/** The smallest share of a split that a pane may get when its divider is dragged. */
export const MIN_RATIO = 0.1

/** A path from the root to a split: `first`/`second` at each level. */
export type SplitPath = readonly ("first" | "second")[]

/** Sets the ratio of the split at `path`, clamped so that neither pane collapses. */
export function setRatio(node: PaneNode, path: SplitPath, ratio: number): PaneNode {
  if (node.type === "leaf") return node
  if (path.length === 0)
    return { ...node, ratio: Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, ratio)) }
  const [head, ...rest] = path
  return { ...node, [head!]: setRatio(node[head!], rest, ratio) }
}
