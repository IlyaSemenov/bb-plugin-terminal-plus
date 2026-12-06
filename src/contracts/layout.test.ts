import { describe, expect, test } from "vitest"

import {
  haveSameStructure,
  type Layout,
  layoutSchema,
  listTerminalIds,
  type PaneNode,
} from "./layout"

const layout = {
  root: {
    type: "split",
    direction: "row",
    ratio: 0.5,
    first: { type: "leaf", terminalId: "term-1" },
    second: { type: "leaf", terminalId: "term-2" },
  },
  focusedTerminalId: "term-2",
} satisfies Layout

describe("layoutSchema", () => {
  test("accepts a layout", () => {
    expect(layoutSchema.safeParse(layout).success).toBe(true)
  })

  test("refuses a split whose ratio leaves a pane no space", () => {
    expect(layoutSchema.safeParse({ ...layout, root: { ...layout.root, ratio: 1 } }).success).toBe(
      false,
    )
  })

  test("refuses a terminal shown in two panes", () => {
    const root = { ...layout.root, second: { type: "leaf", terminalId: "term-1" } }
    expect(layoutSchema.safeParse({ ...layout, root, focusedTerminalId: "term-1" }).success).toBe(
      false,
    )
  })

  test("refuses a focused terminal that no pane shows", () => {
    expect(layoutSchema.safeParse({ ...layout, focusedTerminalId: "term-3" }).success).toBe(false)
  })

  test("refuses a tree deeper than its bound", () => {
    let root: PaneNode = { type: "leaf", terminalId: "term" }
    for (let depth = 0; depth < 40; depth += 1) {
      root = {
        type: "split",
        direction: "row",
        ratio: 0.5,
        first: root,
        second: { type: "leaf", terminalId: `term-${depth}` },
      }
    }
    expect(layoutSchema.safeParse({ ...layout, root }).success).toBe(false)
  })
})

describe("listTerminalIds", () => {
  test("lists panes in reading order", () => {
    const nested: PaneNode = {
      type: "split",
      direction: "column",
      ratio: 0.5,
      first: layout.root,
      second: { type: "leaf", terminalId: "term-3" },
    }
    expect(listTerminalIds(nested)).toEqual(["term-1", "term-2", "term-3"])
  })
})

describe("haveSameStructure", () => {
  test("requires the same split direction and pane order but accepts different ratios", () => {
    expect(haveSameStructure(layout.root, { ...layout.root, ratio: 0.3 })).toBe(true)
    expect(haveSameStructure(layout.root, { ...layout.root, direction: "column" })).toBe(false)
    expect(
      haveSameStructure(layout.root, {
        ...layout.root,
        first: layout.root.second,
        second: layout.root.first,
      }),
    ).toBe(false)
  })

  test("tells a layout that lacks a pane or has another one", () => {
    const one = layout.root.first
    const other = { ...layout.root, second: { ...layout.root.second, terminalId: "term-3" } }
    expect(haveSameStructure(layout.root, one)).toBe(false)
    expect(haveSameStructure(one, layout.root)).toBe(false)
    expect(haveSameStructure(layout.root, other)).toBe(false)
  })
})
