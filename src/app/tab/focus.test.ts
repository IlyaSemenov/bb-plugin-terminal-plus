import { describe, expect, test } from "vitest"

import { findLastFocusedTab, keepsFocusRequest, rememberFocusedTab } from "./focus"

describe("findLastFocusedTab", () => {
  test("finds the open tab used last", () => {
    rememberFocusedTab("thread-used", "older")
    rememberFocusedTab("thread-used", "newer")
    expect(findLastFocusedTab("thread-used", ["older", "newer"])).toBe("newer")
  })

  test("skips a closed tab for the one used before it", () => {
    rememberFocusedTab("thread-closed", "kept")
    rememberFocusedTab("thread-closed", "closed")
    expect(findLastFocusedTab("thread-closed", ["other", "kept"])).toBe("kept")
  })

  test("counts a tab focused again as used last", () => {
    rememberFocusedTab("thread-again", "again")
    rememberFocusedTab("thread-again", "between")
    rememberFocusedTab("thread-again", "again")
    expect(findLastFocusedTab("thread-again", ["again", "between"])).toBe("again")
  })

  test("finds nothing on a thread without history", () => {
    expect(findLastFocusedTab("thread-new", ["any"])).toBeUndefined()
  })
})

describe("keepsFocusRequest", () => {
  /** A key press with no modifiers held unless `held` names them. */
  function press(
    key: string,
    held: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {},
  ) {
    return { key, altKey: false, ctrlKey: false, metaKey: false, ...held }
  }

  test.each([
    ["a modifier alone", true, press("Meta")],
    ["a character", false, press("l")],
    ["Tab", false, press("Tab")],
  ])("while an element has the focus, keeps the request for %s: %s", (_, kept, event) => {
    expect(keepsFocusRequest(event, true)).toBe(kept)
  })

  test.each([
    ["a modifier alone", true, press("Shift")],
    ["a character", true, press("l")],
    ["Enter", true, press("Enter")],
    ["Tab", false, press("Tab")],
    ["a shortcut", false, press("k", { metaKey: true })],
    ["a Ctrl chord", false, press("c", { ctrlKey: true })],
    ["an Alt chord", false, press("ArrowLeft", { altKey: true })],
  ])("while no element has the focus, keeps the request for %s: %s", (_, kept, event) => {
    expect(keepsFocusRequest(event, false)).toBe(kept)
  })
})
