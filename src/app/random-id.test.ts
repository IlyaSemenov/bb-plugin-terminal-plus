import { afterEach, expect, test, vi } from "vitest"

import { createRandomId } from "./random-id"

afterEach(() => {
  vi.unstubAllGlobals()
})

test("creates an ID from random bytes on a page that has no `crypto.randomUUID`", () => {
  // A page outside a secure context, as one that bb serves over plain HTTP, has `getRandomValues` alone.
  vi.stubGlobal("crypto", {
    getRandomValues(bytes: Uint8Array) {
      bytes.set([
        0x00, 0x0f, 0xf0, 0xff, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0x01, 0x10, 0xa5, 0x5a,
        0xc3,
      ])
      return bytes
    },
  })
  expect(createRandomId()).toBe("000ff0ff123456789abcde0110a55ac3")
})
