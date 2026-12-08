import { expect, test } from "vitest"

import { isCopyOnSelect } from "./settings"

test("copies on select only once bb reports the setting on", () => {
  expect(isCopyOnSelect(undefined)).toBe(false)
  expect(isCopyOnSelect({})).toBe(false)
  expect(isCopyOnSelect({ copyOnSelect: false })).toBe(false)
  expect(isCopyOnSelect({ copyOnSelect: true })).toBe(true)
})
