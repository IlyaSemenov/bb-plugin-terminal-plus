import { expect, test } from "vitest"

import type { PaneNode } from "../../contracts/layout"

import { MIN_RATIO, setRatio } from "./tree"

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

test("sets the ratio of a nested split", () => {
  const result = setRatio(tree, ["second"], 0.7)
  expect(result).toMatchObject({ ratio: 0.4, second: { ratio: 0.7 } })
})

test("keeps either pane from collapsing", () => {
  expect(setRatio(tree, [], 0)).toMatchObject({ ratio: MIN_RATIO })
  expect(setRatio(tree, [], 1)).toMatchObject({ ratio: 1 - MIN_RATIO })
})
