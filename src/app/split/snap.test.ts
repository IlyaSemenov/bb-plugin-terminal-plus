import { expect, test } from "vitest"

import { createMiddleSnap } from "./snap"

const EXTENT = 1000

test("snaps near the middle", () => {
  expect(createMiddleSnap()(0.51, EXTENT)).toBe(0.5)
})

test("leaves a ratio away from the middle", () => {
  expect(createMiddleSnap()(0.52, EXTENT)).toBe(0.52)
})

test("holds the middle until the pointer moves farther than it took to snap", () => {
  const snap = createMiddleSnap()
  snap(0.5, EXTENT)
  expect(snap(0.525, EXTENT)).toBe(0.5)
  expect(snap(0.535, EXTENT)).toBe(0.535)
  expect(snap(0.525, EXTENT)).toBe(0.525)
})
