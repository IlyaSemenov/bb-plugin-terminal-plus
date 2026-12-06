import { expect, test } from "vitest"

import { toTabTitle } from "./title"

test("names the first tab Terminal", () => {
  expect(toTabTitle(new Set())).toBe("Terminal")
})

test("numbers later tabs from 2", () => {
  expect(toTabTitle(new Set(["Terminal"]))).toBe("Terminal 2")
})

test("numbers past the taken ones", () => {
  expect(toTabTitle(new Set(["Terminal", "Terminal 2"]))).toBe("Terminal 3")
})

test("takes the first number that no open tab has", () => {
  expect(toTabTitle(new Set(["Terminal", "Terminal 3"]))).toBe("Terminal 2")
  expect(toTabTitle(new Set(["Terminal 2"]))).toBe("Terminal")
})
