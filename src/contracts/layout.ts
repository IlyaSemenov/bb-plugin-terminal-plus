// The pane layout of one terminal tab: a binary tree whose leaves are bb terminal sessions.

import * as z from "zod"

/** A pane that shows one bb terminal session. */
export interface PaneLeaf {
  type: "leaf"
  terminalId: string
}

/** Two panes side by side (`row`) or one above the other (`column`); `ratio` is the share of `first`. */
export interface PaneSplit {
  type: "split"
  direction: "row" | "column"
  ratio: number
  first: PaneNode
  second: PaneNode
}

/** A node of a tab's pane tree: a pane, or a split of two subtrees. */
export type PaneNode = PaneLeaf | PaneSplit

/** The persisted layout of a terminal tab: the tree and the pane that had focus. */
export interface Layout {
  root: PaneNode
  focusedTerminalId: string
}

/** Lists the terminal IDs of a tree's panes in reading order. */
export function listTerminalIds(node: PaneNode): string[] {
  return node.type === "leaf"
    ? [node.terminalId]
    : [...listTerminalIds(node.first), ...listTerminalIds(node.second)]
}

/** Whether the trees have the same panes, split directions and order, allowing divider ratios to differ. */
export function haveSameStructure(a: PaneNode, b: PaneNode): boolean {
  if (a.type === "leaf") return b.type === "leaf" && a.terminalId === b.terminalId
  return (
    b.type === "split" &&
    a.direction === b.direction &&
    haveSameStructure(a.first, b.first) &&
    haveSameStructure(a.second, b.second)
  )
}

/** How many splits may nest in a layout. */
const MAX_DEPTH = 32

const leafSchema = z.object({ type: z.literal("leaf"), terminalId: z.string().min(1).max(200) })

/** Validates a pane tree and collects its terminal IDs into `ids`, bounding its depth so that untrusted input cannot recurse without end. */
function parseNode(value: unknown, depth: number, ids: string[]): PaneNode | null {
  if (depth > MAX_DEPTH || typeof value !== "object" || value === null) return null
  const leaf = leafSchema.safeParse(value)
  if (leaf.success) {
    ids.push(leaf.data.terminalId)
    return leaf.data
  }
  const record = value as Record<string, unknown>
  if (record.type !== "split") return null
  if (record.direction !== "row" && record.direction !== "column") return null
  if (typeof record.ratio !== "number" || !(record.ratio > 0 && record.ratio < 1)) return null
  const first = parseNode(record.first, depth + 1, ids)
  const second = parseNode(record.second, depth + 1, ids)
  if (first === null || second === null) return null
  return { type: "split", direction: record.direction, ratio: record.ratio, first, second }
}

/** The schema of a persisted layout: each terminal shows in one pane, and the focused one is among them. */
export const layoutSchema = z.custom<Layout>(value => {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  const ids: string[] = []
  return (
    parseNode(record.root, 0, ids) !== null &&
    new Set(ids).size === ids.length &&
    ids.includes(record.focusedTerminalId as string)
  )
})
