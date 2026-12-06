import { describe, expect, test } from "vitest"

import { type Layout, listTerminalIds, type PaneNode } from "../../contracts/layout"

import { removePaneFromLayout, removePaneFromTree, splitPane } from "./tree"

const leaf = (terminalId: string): PaneNode => ({ type: "leaf", terminalId })

/** Two panes side by side, `left` and `right`, with `bottom` below `right`. */
const tree: PaneNode = {
  type: "split",
  direction: "row",
  ratio: 0.4,
  first: leaf("left"),
  second: {
    type: "split",
    direction: "column",
    ratio: 0.5,
    first: leaf("right"),
    second: leaf("bottom"),
  },
}

describe("splitPane", () => {
  test("puts the new pane after the split one, halving its space", () => {
    expect(splitPane(leaf("left"), "left", "new", "column")).toEqual({
      type: "split",
      direction: "column",
      ratio: 0.5,
      first: leaf("left"),
      second: leaf("new"),
    })
  })

  test("splits a nested pane and keeps the rest", () => {
    const split = splitPane(tree, "bottom", "new", "row")
    expect(listTerminalIds(split)).toEqual(["left", "right", "bottom", "new"])
    expect(split).toMatchObject({ ratio: 0.4 })
  })
})

describe("removePaneFromTree", () => {
  test("gives a removed pane's space to its sibling", () => {
    expect(removePaneFromTree(tree, "right")).toEqual({ ...tree, second: leaf("bottom") })
  })

  test("returns null for the last pane", () => {
    expect(removePaneFromTree(leaf("left"), "left")).toBeNull()
  })

  test("returns the same tree when the pane is not in it", () => {
    expect(removePaneFromTree(tree, "missing")).toBe(tree)
  })
})

describe("removePaneFromLayout", () => {
  const layout: Layout = { root: tree, focusedTerminalId: "right" }

  test("keeps the focused pane focused when another pane goes", () => {
    expect(removePaneFromLayout(layout, "bottom")).toMatchObject({ focusedTerminalId: "right" })
  })

  test("focuses the pane before the focused one that goes", () => {
    const dropped = removePaneFromLayout(layout, "right")!
    expect(listTerminalIds(dropped.root)).toEqual(["left", "bottom"])
    expect(dropped.focusedTerminalId).toBe("left")
  })

  test("focuses the first pane when the focused one that goes was the first", () => {
    expect(removePaneFromLayout({ ...layout, focusedTerminalId: "left" }, "left")).toMatchObject({
      focusedTerminalId: "right",
    })
  })

  test("returns null for the last pane", () => {
    expect(
      removePaneFromLayout({ root: leaf("left"), focusedTerminalId: "left" }, "left"),
    ).toBeNull()
  })

  test("returns the same layout when the pane is not in it", () => {
    expect(removePaneFromLayout(layout, "missing")).toBe(layout)
  })
})
