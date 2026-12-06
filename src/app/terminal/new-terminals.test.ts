import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { markNewTerminal, takeNewTerminal } from "./new-terminals"

describe("takeNewTerminal", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("grants a fresh mark once", () => {
    markNewTerminal("fresh")
    expect(takeNewTerminal("fresh")).toBe(true)
    expect(takeNewTerminal("fresh")).toBe(false)
  })

  test("grants a mark 5000 ms old", () => {
    markNewTerminal("bound")
    vi.advanceTimersByTime(5000)
    expect(takeNewTerminal("bound")).toBe(true)
  })

  test("refuses a mark older than 5000 ms", () => {
    markNewTerminal("stale")
    vi.advanceTimersByTime(5001)
    expect(takeNewTerminal("stale")).toBe(false)
  })

  test("refuses a shell never marked", () => {
    expect(takeNewTerminal("unmarked")).toBe(false)
  })
})
