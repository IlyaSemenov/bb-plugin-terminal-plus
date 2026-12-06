import { expect, test } from "vitest"

import { getTabErrors, updateTabError } from "./tab-errors"

test("dismissing a failed split and completing another close leave the failed pane's retry", () => {
  const ended = { source: "close" as const, terminalId: "ended", message: "Close failed" }
  const other = { source: "close" as const, terminalId: "other", message: "Host unavailable" }
  const split = { source: "command" as const, message: "Split failed" }
  const tabId = "failed-actions"
  updateTabError(tabId, ended)
  updateTabError(tabId, other)
  updateTabError(tabId, split)
  expect(getTabErrors(tabId)[0]).toEqual(split)
  updateTabError(tabId, { source: "command" })
  updateTabError(tabId, { source: "close", terminalId: other.terminalId })
  expect(getTabErrors(tabId)).toEqual([ended])
})
