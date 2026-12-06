import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createCloseTracker } from "./close-tracker"

describe("createCloseTracker", () => {
  /** The grace that `decisions/tab/close-detection.md` sets. */
  const GRACE_MS = 1500

  /** Creates a tracker over a panel whose open tabs a test changes, and records what the tracker tells. */
  function createPanel(openTabIds: string[]) {
    const panel = { open: [...openTabIds], closed: [] as string[] }
    const tracker = createCloseTracker({
      listOpenTabIds: () => panel.open,
      onClosed: tabId => void panel.closed.push(tabId),
    })
    return { panel, tracker }
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("tells that a tab closed once it has stayed gone for the grace", () => {
    const { panel, tracker } = createPanel(["a", "b"])
    panel.open = ["b"]
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS - 1)
    expect(panel.closed).toEqual([])
    vi.advanceTimersByTime(1)
    expect(panel.closed).toEqual(["a"])
  })

  test("keeps a tab that comes back within the grace", () => {
    const { panel, tracker } = createPanel(["a"])
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS - 1)
    panel.open = ["a"]
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS)
    expect(panel.closed).toEqual([])
  })

  test("waits the full grace again for a tab that comes back and goes again", () => {
    const { panel, tracker } = createPanel(["a"])
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS - 1)
    panel.open = ["a"]
    tracker.update()
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS - 1)
    expect(panel.closed).toEqual([])
    vi.advanceTimersByTime(1)
    expect(panel.closed).toEqual(["a"])
  })

  test("does not restart the grace of a tab that is still gone at a later update", () => {
    const { panel, tracker } = createPanel(["a", "b"])
    panel.open = ["b"]
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS - 1)
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(1)
    expect(panel.closed).toEqual(["a"])
    vi.advanceTimersByTime(GRACE_MS)
    expect(panel.closed).toEqual(["a", "b"])
  })

  test("tells that a tab closed again after it came back", () => {
    const { panel, tracker } = createPanel(["a"])
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS)
    panel.open = ["a"]
    tracker.update()
    panel.open = []
    tracker.update()
    vi.advanceTimersByTime(GRACE_MS)
    expect(panel.closed).toEqual(["a", "a"])
  })

  test("closes no tab that goes as the user leaves the thread", () => {
    const { panel, tracker } = createPanel(["a"])
    panel.open = []
    tracker.update()
    tracker.dispose()
    vi.advanceTimersByTime(GRACE_MS)
    expect(panel.closed).toEqual([])
  })
})
