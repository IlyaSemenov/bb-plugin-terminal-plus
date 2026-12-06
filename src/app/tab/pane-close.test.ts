import { expect, test, vi } from "vitest"

import { createHeld } from "../testing/held"

import { cacheLayout, getCachedLayout } from "./layout-cache"
import { createPaneCloser, createPanelClose } from "./pane-close"
import { queueTabCall } from "./tab-calls"
import { getTabErrors } from "./tab-errors"

const saveUnsaved = async () => {}

test("coalesces a socket end with the close key and retries a lost reply on the same terminal", async () => {
  const started = createHeld<void>()
  const reply = createHeld<void>()
  const close = vi.fn(async (_id: string) => ({ status: "closed" as const }))
  close.mockImplementationOnce(async () => {
    started.resolve()
    await reply.promise
    throw new Error("Lost response after removing the last pane")
  })
  const remove = createPaneCloser("tab", saveUnsaved, close, () => true)
  const received = vi.fn()
  const key = remove("term_1", "panel-key", "user", received)
  await started.promise
  await remove("term_1", "panel-key", "socket", received)
  expect(received).not.toHaveBeenCalled()
  reply.resolve()
  await key
  expect(received).toHaveBeenCalledExactlyOnceWith({ status: "closed" })
  expect(close.mock.calls).toEqual([["term_1"], ["term_1"]])
})

test("the close key closes a cached pane after opening fails and the first close reply is lost", async () => {
  const tabId = "failed-open"
  const terminalId = "term_cached"
  cacheLayout(tabId, { root: { type: "leaf", terminalId }, focusedTerminalId: terminalId })
  const openTab = vi.fn().mockRejectedValue(new Error("Offline"))
  let opened = false
  await expect(
    queueTabCall(tabId, async () => {
      await openTab()
      opened = true
    }),
  ).rejects.toThrow("Offline")

  const cached = getCachedLayout(tabId)!.focusedTerminalId
  const close = vi
    .fn()
    .mockRejectedValueOnce(new Error("Lost reply"))
    .mockResolvedValue({ status: "closed" })
  const remove = createPaneCloser(tabId, saveUnsaved, close, () => opened)
  const closePanel = vi.fn(() => true)
  const panel = createPanelClose(tabId, () => "panel-key", closePanel)
  const receive = (answer: { status: string }) => {
    if (answer.status === "closed") panel.finish()
  }
  await remove(cached, "panel-key", "socket", receive)
  expect(close).not.toHaveBeenCalled()
  await remove(cached, "panel-key", "user", receive)
  expect(close.mock.calls).toEqual([[terminalId], [terminalId]])
  expect(closePanel).toHaveBeenCalledExactlyOnceWith("panel-key")
})

test.each(["received", "lost"])(
  "a queued remount checks for an existing layout after the last pane is removed and its reply is %s",
  async delivery => {
    const tabId = `tab-close-${delivery}`
    const key = "panel-key"
    let mounted = true
    const closePanel = vi.fn(() => true)
    const leaving = createPanelClose(tabId, () => (mounted ? key : undefined), closePanel)
    const reply = createHeld<void>()
    const close = vi.fn(async () => {
      await reply.promise
      if (delivery === "lost") throw new Error("Lost close response")
      return { status: "tab-closed" as const, delayed: false }
    })
    const remove = createPaneCloser(tabId, saveUnsaved, close, () => true)
    const closing = remove("term_1", key, "user", () => leaving.finish(key))
    mounted = false
    const returning = createPanelClose(tabId, () => key, closePanel)
    const opening = queueTabCall(tabId, async () => {
      expect(returning.isPending()).toBe(true)
      expect(closePanel).not.toHaveBeenCalled()
      returning.finish()
    })
    reply.resolve()
    await Promise.all([closing, opening])
    expect(close).toHaveBeenCalledTimes(delivery === "lost" ? 2 : 1)
    expect(closePanel).toHaveBeenCalledExactlyOnceWith(key)
    expect(returning.isPending()).toBe(false)
    expect(getTabErrors(tabId)).toEqual([])
  },
)

test("a remount keeps the failed pane's retry when both close attempts missed the server", async () => {
  const tabId = "close-never-delivered"
  const key = "panel-key"
  const target = "term_target"
  const other = "term_surviving"
  const close = vi.fn().mockRejectedValue(new Error("Offline"))
  const remove = createPaneCloser(tabId, saveUnsaved, close, () => true)
  await remove(target, key, "user", vi.fn())
  expect(close.mock.calls).toEqual([[target], [target]])

  const returning = createPanelClose(tabId, () => key, vi.fn())
  expect(returning.isPending()).toBe(true)
  returning.clear()
  cacheLayout(tabId, {
    root: {
      type: "split",
      direction: "row",
      ratio: 0.5,
      first: { type: "leaf", terminalId: target },
      second: { type: "leaf", terminalId: other },
    },
    focusedTerminalId: other,
  })
  const [retry] = getTabErrors(tabId)
  expect(retry).toEqual({
    source: "close",
    terminalId: target,
    message: "Could not confirm that the terminal closed: Offline",
  })
  const surviving = { root: { type: "leaf", terminalId: other }, focusedTerminalId: other } as const
  close.mockResolvedValue({ status: "open", delayed: false, layout: surviving })
  const retryClose = createPaneCloser(tabId, saveUnsaved, close, () => true)
  if (retry?.source !== "close") throw new Error("Missing pane retry")
  await retryClose(retry.terminalId, key, "user", answer => {
    if (answer.status === "open") cacheLayout(tabId, answer.layout)
  })
  expect(close).toHaveBeenLastCalledWith(target)
  expect(getTabErrors(tabId)).toEqual([])
})

test("a deferred close belongs only to its original bb tab instance", () => {
  const tabId = "reopened-tab"
  const close = vi.fn(() => true)
  createPanelClose(tabId, () => undefined, close).finish("original-key")
  const reopened = createPanelClose(tabId, () => "reopened-key", close)
  expect(reopened.isPending()).toBe(false)
  expect(close).not.toHaveBeenCalled()
  reopened.clear()
})
