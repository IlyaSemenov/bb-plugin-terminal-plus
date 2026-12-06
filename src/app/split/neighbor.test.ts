import { expect, test } from "vitest"

import { findNeighbor, type PaneRect } from "./neighbor"

// A wide pane on top, and two panes below it with a 1px divider between each.
const top: PaneRect = { terminalId: "top", left: 0, top: 0, right: 200, bottom: 100 }
const bottomLeft: PaneRect = {
  terminalId: "bottom-left",
  left: 0,
  top: 101,
  right: 60,
  bottom: 200,
}
const bottomRight: PaneRect = {
  terminalId: "bottom-right",
  left: 61,
  top: 101,
  right: 200,
  bottom: 200,
}
const rects = [top, bottomLeft, bottomRight]

test("moves across a divider to the adjacent pane", () => {
  expect(findNeighbor(rects, bottomLeft, "right")).toBe("bottom-right")
  expect(findNeighbor(rects, bottomRight, "up")).toBe("top")
})

test("prefers the pane that overlaps most among equally near ones", () => {
  expect(findNeighbor(rects, top, "down")).toBe("bottom-right")
})

test("finds nothing beyond the edge", () => {
  expect(findNeighbor(rects, top, "up")).toBeNull()
  expect(findNeighbor(rects, bottomRight, "right")).toBeNull()
})
