import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createFakeKv } from "../testing/fake-kv"
import { createFakeTerminals } from "../testing/fake-terminals"

import { createShellEnding } from "./ending"
import { createShellRecords } from "./records"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Creates the ending over fake terminals and records, whose clock is the fake timers'. */
function createFixture() {
  const terminals = createFakeTerminals()
  const records = createShellRecords(createFakeKv(), Date.now)
  const ending = createShellEnding({ terminals, records, now: Date.now })
  /** Counts the calls of `name` that reached bb. */
  const countCalls = (name: string) =>
    terminals.calls.filter(call => call.startsWith(`${name} `)).length
  return { terminals, records, ending, countCalls }
}

describe("end", () => {
  test("ends the shells and forgets their records", async () => {
    const { terminals, records, ending } = createFixture()
    terminals.add("term_1")
    terminals.add("term_2")
    expect(await ending.end(await records.markEnding(["term_1", "term_2"]))).toEqual([])
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "exited" })
    expect(terminals.sessions.get("term_2")).toMatchObject({ status: "exited" })
    expect(await records.listEnding()).toEqual([])
  })

  test("names the shells whose end is delayed, and keeps their records", async () => {
    const { terminals, records, ending } = createFixture()
    terminals.add("term_delayed", { status: "disconnected" })
    terminals.add("term_ended")
    const delayed = await ending.end(await records.markEnding(["term_delayed", "term_ended"]))
    expect(delayed).toEqual(["term_delayed"])
    expect((await records.listEnding()).map(shell => shell.terminalId)).toEqual(["term_delayed"])
  })

  test("counts a pane's shell that bb has no record of as ended", async () => {
    const { records, ending } = createFixture()
    expect(await ending.end(await records.markEnding(["term_1"]))).toEqual([])
    expect(await records.listEnding()).toEqual([])
  })

  test("waits a minute for bb's record of a shell whose start it did not answer", async () => {
    const { records, ending } = createFixture()
    await records.markStarting("term_1", "tab")
    await records.abandonStarting("term_1", false)
    expect(await ending.end(await records.listEnding())).toEqual(["term_1"])
    vi.setSystemTime(Date.now() + 59_000)
    expect(await ending.end(await records.listEnding())).toEqual(["term_1"])
    vi.setSystemTime(Date.now() + 1000)
    expect(await ending.end(await records.listEnding())).toEqual([])
    expect(await records.listEnding()).toEqual([])
  })
})

describe("run", () => {
  test("ends the shells that an earlier server left, then waits", async () => {
    const { terminals, records, ending, countCalls } = createFixture()
    terminals.add("term_1")
    await records.markEnding(["term_1"])
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    await vi.advanceTimersByTimeAsync(0)
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "exited" })
    await vi.advanceTimersByTimeAsync(600_000)
    expect(countCalls("get")).toBe(1)
    controller.abort()
    await running
  })

  test("ends a recorded shell within a minute without a wake", async () => {
    const { terminals, records, ending } = createFixture()
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    await vi.advanceTimersByTimeAsync(0)
    terminals.add("term_1")
    await records.markEnding(["term_1"])
    await vi.advanceTimersByTimeAsync(59_999)
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "running" })
    await vi.advanceTimersByTimeAsync(1)
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "exited" })
    controller.abort()
    await running
  })

  test("repeats a delayed end with a growing pause until the host reconnects", async () => {
    const { terminals, records, ending, countCalls } = createFixture()
    terminals.add("term_1", { status: "disconnected" })
    await records.markEnding(["term_1"])
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    await vi.advanceTimersByTimeAsync(0)
    expect(countCalls("get")).toBe(1)
    // The pauses are 1, 2, 4, 8, 16, 32 seconds, then a minute each.
    for (const [pause, attempts] of [
      [999, 1],
      [1, 2],
      [2000, 3],
      [4000, 4],
      [8000 + 16_000 + 32_000, 7],
      [59_999, 7],
      [1, 8],
      [60_000, 9],
    ] as const) {
      await vi.advanceTimersByTimeAsync(pause)
      expect(countCalls("get")).toBe(attempts)
    }
    expect(countCalls("close")).toBe(0)
    terminals.add("term_1", { status: "running" })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "exited" })
    expect(await records.listEnding()).toEqual([])
    controller.abort()
    await running
  })

  test("tries at once the shells recorded while it waits, and starts the pauses over", async () => {
    const { terminals, records, ending, countCalls } = createFixture()
    terminals.add("term_1", { status: "disconnected" })
    await records.markEnding(["term_1"])
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    await vi.advanceTimersByTimeAsync(1000 + 2000)
    expect(countCalls("get")).toBe(3)
    terminals.add("term_2")
    await records.markEnding(["term_2"])
    ending.wake()
    await vi.advanceTimersByTimeAsync(0)
    expect(terminals.sessions.get("term_2")).toMatchObject({ status: "exited" })
    expect(countCalls("get")).toBe(5)
    await vi.advanceTimersByTimeAsync(1000)
    expect(countCalls("get")).toBe(6)
    controller.abort()
    await running
  })

  test("ends a shell once when a tab's close and a repeated attempt meet", async () => {
    const { terminals, records, ending, countCalls } = createFixture()
    terminals.add("term_1")
    const shells = await records.markEnding(["term_1"])
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    const left = ending.end(shells)
    await vi.advanceTimersByTimeAsync(0)
    expect(await left).toEqual([])
    expect(countCalls("close")).toBe(1)
    controller.abort()
    await running
  })

  test("stops when aborted during a pause", async () => {
    const { terminals, records, ending, countCalls } = createFixture()
    terminals.add("term_1", { status: "disconnected" })
    await records.markEnding(["term_1"])
    const controller = new AbortController()
    const running = ending.run(controller.signal)
    await vi.advanceTimersByTimeAsync(0)
    controller.abort()
    await running
    await vi.advanceTimersByTimeAsync(600_000)
    expect(countCalls("get")).toBe(1)
  })
})
