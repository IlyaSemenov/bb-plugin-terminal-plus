import { beforeEach, expect, test, vi } from "vitest"

import type { Layout, PaneNode } from "../../contracts/layout"
import { releaseLiveTerminal } from "../terminal/live-terminal"

import {
  cacheLayout,
  forgetClosedTab,
  getCachedLayout,
  isUnsaved,
  markUnsaved,
  markViewOpened,
} from "./layout-cache"

vi.mock("../terminal/live-terminal", () => ({ releaseLiveTerminal: vi.fn() }))

const leaf = (terminalId: string): PaneNode => ({ type: "leaf", terminalId })

const two: Layout = {
  root: {
    type: "split",
    direction: "row",
    ratio: 0.5,
    first: leaf("term_1"),
    second: leaf("term_2"),
  },
  focusedTerminalId: "term_1",
}

/** The terminals released, in order. */
const listReleased = () =>
  vi.mocked(releaseLiveTerminal).mock.calls.map(([terminalId]) => terminalId)

beforeEach(() => {
  vi.mocked(releaseLiveTerminal).mockClear()
})

test("keeps a tab's layout until it is forgotten", () => {
  expect(getCachedLayout("tab-kept")).toBeUndefined()
  cacheLayout("tab-kept", two)
  expect(getCachedLayout("tab-kept")).toBe(two)
  cacheLayout("tab-kept", null)
  expect(getCachedLayout("tab-kept")).toBeUndefined()
})

test("releases the terminals of the shells that the tab no longer shows", () => {
  cacheLayout("tab-shrunk", two)
  cacheLayout("tab-shrunk", { ...two, focusedTerminalId: "term_2" })
  cacheLayout("tab-shrunk", { root: leaf("term_2"), focusedTerminalId: "term_2" })
  expect(listReleased()).toEqual(["term_1"])
})

test("releases every terminal of a forgotten tab", () => {
  cacheLayout("tab-closed", two)
  cacheLayout("tab-closed", null)
  expect(listReleased()).toEqual(["term_1", "term_2"])
})

test("forgets a closed tab that no view shows, or whose view the server has yet to answer", () => {
  cacheLayout("tab-unanswered", two)
  forgetClosedTab("tab-unanswered")
  expect(getCachedLayout("tab-unanswered")).toBeUndefined()
  expect(listReleased()).toEqual(["term_1", "term_2"])
})

test("keeps a closed tab and its terminals for a view that the server answered, until the view goes", () => {
  cacheLayout("tab-answered", two)
  markViewOpened("tab-answered", true)
  forgetClosedTab("tab-answered")
  expect(getCachedLayout("tab-answered")).toBe(two)
  expect(listReleased()).toEqual([])
  markViewOpened("tab-answered", false)
  expect(getCachedLayout("tab-answered")).toBeUndefined()
  expect(listReleased()).toEqual(["term_1", "term_2"])
})

test("keeps the copy of a tab that stays open when its view goes", () => {
  cacheLayout("tab-left", two)
  markViewOpened("tab-left", true)
  markViewOpened("tab-left", false)
  expect(getCachedLayout("tab-left")).toBe(two)
  expect(listReleased()).toEqual([])
})

test("keeps the layout that a closed tab started over with before its view went", () => {
  const fresh: Layout = { root: leaf("term_3"), focusedTerminalId: "term_3" }
  cacheLayout("tab-restarted", two)
  markViewOpened("tab-restarted", true)
  forgetClosedTab("tab-restarted")
  cacheLayout("tab-restarted", null)
  cacheLayout("tab-restarted", fresh)
  markViewOpened("tab-restarted", false)
  expect(getCachedLayout("tab-restarted")).toBe(fresh)
  expect(listReleased()).toEqual(["term_1", "term_2"])
})

test("keeps the layout of other shells that a closed tab took from the server before its view went", () => {
  const fresh: Layout = { root: leaf("term_3"), focusedTerminalId: "term_3" }
  cacheLayout("tab-replaced", two)
  markViewOpened("tab-replaced", true)
  forgetClosedTab("tab-replaced")
  cacheLayout("tab-replaced", fresh)
  markUnsaved("tab-replaced", true)
  markViewOpened("tab-replaced", false)
  expect(getCachedLayout("tab-replaced")).toBe(fresh)
  expect(isUnsaved("tab-replaced")).toBe(true)
  expect(listReleased()).toEqual(["term_1", "term_2"])
})

test("marks a tab's copy as unsaved until it is saved or the tab is forgotten", () => {
  cacheLayout("tab-unsaved", two)
  expect(isUnsaved("tab-unsaved")).toBe(false)
  markUnsaved("tab-unsaved", true)
  expect(isUnsaved("tab-unsaved")).toBe(true)
  markUnsaved("tab-unsaved", false)
  expect(isUnsaved("tab-unsaved")).toBe(false)
  markUnsaved("tab-unsaved", true)
  cacheLayout("tab-unsaved", null)
  expect(isUnsaved("tab-unsaved")).toBe(false)
})
