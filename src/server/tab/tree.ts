// Pure operations on a tab's layout that add and remove panes.

import { type Layout, listTerminalIds, type PaneNode, type PaneSplit } from "../../contracts/layout"

/** Replaces the pane of `targetId` with a split of it and a new pane of `newId`, which goes after it. */
export function splitPane(
  node: PaneNode,
  targetId: string,
  newId: string,
  direction: PaneSplit["direction"],
): PaneNode {
  if (node.type === "leaf") {
    if (node.terminalId !== targetId) return node
    return {
      type: "split",
      direction,
      ratio: 0.5,
      first: node,
      second: { type: "leaf", terminalId: newId },
    }
  }
  return {
    ...node,
    first: splitPane(node.first, targetId, newId, direction),
    second: splitPane(node.second, targetId, newId, direction),
  }
}

/** Removes the pane of `targetId`, giving its space to its sibling; null when it was the last pane. */
export function removePaneFromTree(node: PaneNode, targetId: string): PaneNode | null {
  if (node.type === "leaf") return node.terminalId === targetId ? null : node
  const first = removePaneFromTree(node.first, targetId)
  const second = removePaneFromTree(node.second, targetId)
  if (first === null) return second
  if (second === null) return first
  return first === node.first && second === node.second ? node : { ...node, first, second }
}

/**
 * Removes a pane from a layout; null when it was the last pane.
 * The focused pane stays focused, and when it is the one removed, the pane before it, or the first one, takes its place.
 */
export function removePaneFromLayout(layout: Layout, terminalId: string): Layout | null {
  const root = removePaneFromTree(layout.root, terminalId)
  if (root === null) return null
  if (root === layout.root) return layout
  const order = listTerminalIds(layout.root)
  const remaining = listTerminalIds(root)
  const focusedTerminalId = remaining.includes(layout.focusedTerminalId)
    ? layout.focusedTerminalId
    : (remaining[Math.max(0, order.indexOf(terminalId) - 1)] ?? remaining[0]!)
  return { root, focusedTerminalId }
}
