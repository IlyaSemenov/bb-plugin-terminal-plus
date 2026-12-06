import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createHeld } from "../testing/held"

import { type CloseTabAnswer, createCloseDelivery } from "./close-delivery"
import { queueTabCall } from "./tab-calls"

describe("createCloseDelivery", () => {
  const closed: CloseTabAnswer = { status: "closed", delayedTerminalIds: [] }

  /** Creates a storage that keeps its items in `items`, which a test hands to a second delivery to play another window or a reload. */
  function createStorage(items = new Map<string, string>()) {
    return {
      items,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
      key: (index: number) => [...items.keys()][index] ?? null,
      get length() {
        return items.size
      },
    }
  }

  const prefix = "terminal-plus:pending-close:"

  /** Creates a delivery whose server answers each call with the next of `answers`, an error among them rejecting the call, and the last one from then on. */
  function createFixture(
    answers: (CloseTabAnswer | Error | Promise<CloseTabAnswer>)[],
    storage = createStorage(),
  ) {
    const fixture = {
      storage,
      calls: [] as string[],
      checks: [] as boolean[],
      closedTabs: [] as string[],
      delayed: [] as string[],
      /** Lists the tabs whose closes the storage keeps, a tab per close. */
      listPending: () =>
        [...storage.items].filter(([key]) => key.startsWith(prefix)).map(([, tabId]) => tabId),
      delivery: createCloseDelivery({
        storage,
        onClosed: tabId => void fixture.closedTabs.push(tabId),
        onDelayed: terminalIds => void fixture.delayed.push(...terminalIds),
      }),
      closeTab: async (tabId: string, pendingOnly: boolean) => {
        fixture.checks.push(pendingOnly)
        fixture.calls.push(tabId)
        const answer = answers.length > 1 ? answers.shift()! : answers[0]!
        if (answer instanceof Error) throw answer
        return answer
      },
    }
    return fixture
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, "warn").mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  test("delivers a close and forgets it once the server closed the tab", async () => {
    const fixture = createFixture([{ status: "closed", delayedTerminalIds: ["term_1"] }])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    expect(fixture.listPending()).toEqual(["tab"])
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual(["tab"])
    expect(fixture.closedTabs).toEqual(["tab"])
    expect(fixture.delayed).toEqual(["term_1"])
    expect(fixture.listPending()).toEqual([])
    await vi.advanceTimersByTimeAsync(600_000)
    expect(fixture.calls).toEqual(["tab"])
  })

  test("delivers a close from a page that has no `crypto.randomUUID`", async () => {
    // A page outside a secure context, as one that bb serves over plain HTTP, has `getRandomValues` alone.
    const getRandomValues = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal("crypto", { getRandomValues })
    const fixture = createFixture([closed])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    expect(fixture.listPending()).toEqual(["tab"])
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual(["tab"])
    expect(fixture.listPending()).toEqual([])
  })

  test("forgets a close of a tab that the server has no layout of", async () => {
    const fixture = createFixture([{ status: "not-open" }])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.closedTabs).toEqual(["tab"])
    expect(fixture.listPending()).toEqual([])
  })

  test("checks a close once the server takes responsibility for it", async () => {
    const fixture = createFixture([{ status: "pending" }, { status: "pending" }, closed])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(999)
    expect(fixture.calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fixture.calls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(2000)
    expect(fixture.checks).toEqual([false, true, true])
    expect(fixture.closedTabs).toEqual(["tab"])
  })

  test("stops checking a reported close once the server confirms the tab is still open", async () => {
    const fixture = createFixture([
      { status: "pending" },
      { status: "open", delayedTerminalIds: [] },
    ])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.listPending()).toEqual([])
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(fixture.checks).toEqual([false, true])
    expect(fixture.closedTabs).toEqual([])
  })

  test("repeats a close whose call fails, for as long as it takes", async () => {
    const fixture = createFixture([new Error("Could not reach the server")])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    // The pauses grow from a second to half a minute.
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 16_000)
    expect(fixture.calls).toHaveLength(6)
    await vi.advanceTimersByTimeAsync(30_000 * 30)
    expect(fixture.calls).toHaveLength(36)
    expect(fixture.listPending()).toEqual(["tab"])
  })

  test("makes a close after this window's earlier calls about its tab", async () => {
    const earlier = createHeld<void>()
    void queueTabCall("tab", () => earlier.promise)
    const fixture = createFixture([closed])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual([])
    earlier.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual(["tab"])
  })

  test("does not make a close that waits for its turn once the delivery disconnects, and keeps it", async () => {
    const earlier = createHeld<void>()
    void queueTabCall("tab", () => earlier.promise)
    const fixture = createFixture([closed])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    fixture.delivery.disconnect()
    earlier.resolve()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(fixture.calls).toEqual([])
    expect(fixture.closedTabs).toEqual([])
    expect(fixture.listPending()).toEqual(["tab"])
  })

  test("delivers a second close of a tab after the first, whose answer does not stand for it", async () => {
    const answer = createHeld<CloseTabAnswer>()
    const fixture = createFixture([answer.promise, closed])
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    // The tab opened again and closed again before the first close was answered.
    fixture.delivery.add("tab")
    expect(fixture.listPending()).toEqual(["tab", "tab"])
    answer.resolve({ status: "not-open" })
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual(["tab", "tab"])
    expect(fixture.listPending()).toEqual([])
  })

  test("delivers a close made before it is connected", async () => {
    const fixture = createFixture([closed])
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual([])
    fixture.delivery.connect(fixture.closeTab)
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.calls).toEqual(["tab"])
  })

  test("delivers a close that the storage fails to keep", async () => {
    const fixture = createFixture([closed])
    fixture.storage.setItem = () => {
      throw new Error("The storage is full")
    }
    fixture.delivery.connect(fixture.closeTab)
    fixture.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    expect(fixture.closedTabs).toEqual(["tab"])
  })

  test("delivers after a reload of the window a close that it interrupted", async () => {
    const before = createFixture([new Error("Could not reach the server")])
    before.delivery.connect(before.closeTab)
    before.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    before.delivery.disconnect()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(before.calls).toHaveLength(1)

    const after = createFixture([closed], before.storage)
    after.delivery.connect(after.closeTab)
    await vi.advanceTimersByTimeAsync(0)
    expect(after.calls).toEqual(["tab"])
    expect(after.listPending()).toEqual([])
  })

  test("delivers after a reload every close of a tab that the storage keeps, and forgets them all", async () => {
    const before = createFixture([closed])
    before.delivery.add("tab")
    before.delivery.add("tab")

    const after = createFixture([closed, { status: "not-open" }], before.storage)
    after.delivery.connect(after.closeTab)
    await vi.advanceTimersByTimeAsync(0)
    expect(after.calls).toEqual(["tab", "tab"])
    expect(after.listPending()).toEqual([])

    const next = createFixture([closed], before.storage)
    next.delivery.connect(next.closeTab)
    await vi.advanceTimersByTimeAsync(0)
    expect(next.calls).toEqual([])
  })

  test("keeps the closes of two windows that share the storage apart, and the items of other code", async () => {
    const one = createFixture([new Error("Could not reach the server")])
    one.storage.items.set("theme", "dark")
    const other = createFixture([closed], one.storage)
    one.delivery.connect(one.closeTab)
    other.delivery.connect(other.closeTab)
    one.delivery.add("tab-1")
    other.delivery.add("tab-2")
    await vi.advanceTimersByTimeAsync(0)
    // The other window's answered close leaves this window's pending one.
    expect(one.listPending()).toEqual(["tab-1"])
    expect(one.calls).toEqual(["tab-1"])
    expect(other.calls).toEqual(["tab-2"])
    expect(one.storage.items.get("theme")).toBe("dark")
  })

  test("delivers both windows' reports of the same close", async () => {
    const one = createFixture([closed])
    const other = createFixture([{ status: "not-open" }], one.storage)
    one.delivery.connect(one.closeTab)
    other.delivery.connect(other.closeTab)
    one.delivery.add("tab")
    other.delivery.add("tab")
    expect(one.listPending()).toEqual(["tab", "tab"])
    await vi.advanceTimersByTimeAsync(0)
    // Each window learns that the tab is closed, and so forgets what it kept of it.
    expect(one.closedTabs).toEqual(["tab"])
    expect(other.closedTabs).toEqual(["tab"])
    expect(one.listPending()).toEqual([])
  })

  test("continues delivering after the other reporting window disconnects", async () => {
    const one = createFixture([{ status: "pending" }, closed])
    const other = createFixture([{ status: "pending" }], one.storage)
    one.delivery.connect(one.closeTab)
    other.delivery.connect(other.closeTab)
    one.delivery.add("tab")
    other.delivery.add("tab")
    await vi.advanceTimersByTimeAsync(0)
    other.delivery.disconnect()
    await vi.advanceTimersByTimeAsync(1000)
    expect(one.calls).toEqual(["tab", "tab"])
    expect(one.closedTabs).toEqual(["tab"])
    // Both reports reached the server before the window disconnected.
    expect(one.listPending()).toEqual([])
  })
})
