import { expect, test, vi } from "vitest"

import type { Layout } from "../../contracts/layout"
import { createHeld } from "../testing/held"

import {
  cacheLayout,
  getCachedLayout,
  getSaveWarning,
  isUnsaved,
  onSaveWarning,
  setSaveWarning,
} from "./layout-cache"
import { createLayoutSaving } from "./layout-saving"
import { queueTabCall } from "./tab-calls"

vi.mock("../terminal/live-terminal", () => ({ releaseLiveTerminal: vi.fn() }))

const original: Layout = {
  root: { type: "leaf", terminalId: "a" },
  focusedTerminalId: "a",
}
const split = {
  root: {
    type: "split",
    direction: "row",
    ratio: 0.5,
    first: original.root,
    second: { type: "leaf", terminalId: "b" },
  },
  focusedTerminalId: "b",
} satisfies Layout

function createFixture(tabId: string) {
  const show = (next: Layout) => cacheLayout(tabId, next)
  const options = {
    tabId,
    show,
    save: vi.fn<Parameters<typeof createLayoutSaving>[0]["save"]>(),
    adopt: vi.fn(show),
    reopen: vi.fn(),
  }
  return { ...options, ...createLayoutSaving(options) }
}

test("a stale conflict cannot undo the focus or divider of a newer save", async () => {
  const tabId = "stale-conflict"
  const fixture = createFixture(tabId)
  const started = createHeld<void>()
  const reply = createHeld<{ status: "conflict"; layout: Layout }>()
  fixture.save
    .mockImplementationOnce(() => {
      started.resolve()
      return reply.promise
    })
    .mockResolvedValue({ status: "saved" })
  fixture.commit(original)
  await started.promise
  const newer = { root: { ...split.root, ratio: 0.3 }, focusedTerminalId: "a" }
  fixture.commit(newer)
  reply.resolve({ status: "conflict", layout: split })
  await queueTabCall(tabId, async () => {})
  expect(fixture.adopt).not.toHaveBeenCalled()
  expect(fixture.save).toHaveBeenLastCalledWith(newer)
  expect(getCachedLayout(tabId)).toBe(newer)
  expect(isUnsaved(tabId)).toBe(false)
})

test("a failed retry before a pane command restores the save warning and keeps the edit dirty", async () => {
  const tabId = "unsaved-warning"
  const fixture = createFixture(tabId)
  fixture.save.mockRejectedValue(new Error("Offline"))
  fixture.commit(original)
  await queueTabCall(tabId, async () => {})
  setSaveWarning(tabId, null)
  await fixture.saveUnsaved()
  expect(getSaveWarning(tabId)).toContain("Offline")
  expect(isUnsaved(tabId)).toBe(true)
  fixture.save.mockResolvedValue({ status: "saved" })
  await fixture.saveUnsaved()
  expect(getSaveWarning(tabId)).toBeNull()
  expect(isUnsaved(tabId)).toBe(false)
})

test("a save that fails after unmount warns the returning view until its retry succeeds", async () => {
  const tabId = "late-save-warning"
  const leaving = createFixture(tabId)
  const started = createHeld<void>()
  const reply = createHeld<void>()
  leaving.save.mockImplementationOnce(async () => {
    started.resolve()
    await reply.promise
    throw new Error("Offline")
  })
  leaving.commit(original)
  await started.promise
  const returning = createFixture(tabId)
  const warnings: (string | null)[] = []
  const unsubscribe = onSaveWarning(tabId, () => warnings.push(getSaveWarning(tabId)))
  reply.resolve()
  await queueTabCall(tabId, async () => {})
  expect(warnings).toEqual([expect.stringContaining("Offline")])
  returning.save.mockResolvedValue({ status: "saved" })
  await returning.saveUnsaved()
  expect(warnings.at(-1)).toBeNull()
  unsubscribe()
})
