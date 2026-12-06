import type * as z from "zod"

import type { serverContract } from "../../contracts/server"
import { toErrorMessage } from "../error-message"

import { queueTabCall } from "./tab-calls"
import { clearTabErrors, updateTabError } from "./tab-errors"

type CloseAnswer = z.infer<typeof serverContract.closePane.output>

/** Panel instances that may have lost their last pane and must check before starting a shell. */
const deferredCloses = new Map<string, string | undefined>()

/** Remembers which bb tab still needs closing, so a returning view can finish the close and a deliberately reopened instance can start normally. */
export function createPanelClose(
  tabId: string,
  getKey: () => string | undefined,
  close: (key: string) => boolean,
) {
  return {
    /** Whether opening this instance may only attach to a layout that still exists on the server. */
    isPending() {
      if (!deferredCloses.has(tabId)) return false
      const key = getKey()
      const pending = deferredCloses.get(tabId)
      return key === undefined || pending === undefined || key === pending
    },

    /** Closes the original panel instance if this view still owns it, or leaves its close for the next view. */
    finish(key = deferredCloses.get(tabId) ?? getKey()) {
      clearTabErrors(tabId, error => error.source === "close")
      if (key !== undefined && getKey() === key && close(key)) {
        deferredCloses.delete(tabId)
        return true
      }
      deferredCloses.set(tabId, key)
      return false
    },

    /** Forgets the deferred close after a window opens a live layout for this tab again. */
    clear() {
      deferredCloses.delete(tabId)
    },
  }
}

/** Coalesces a pane's close key and socket end notification and retries a lost reply in the same position in the tab's queue. */
export function createPaneCloser(
  tabId: string,
  saveUnsaved: () => Promise<void>,
  close: (terminalId: string) => Promise<CloseAnswer>,
  isOpened: () => boolean,
) {
  const closing = new Set<string>()
  return async (
    terminalId: string,
    key: string | undefined,
    source: "user" | "socket",
    receive: (answer: CloseAnswer) => void,
  ) => {
    // A cached pane can receive a close key even when opening failed, but its socket may report an earlier shell's end.
    const canClose = () => source === "user" || isOpened()
    if (!canClose() || closing.has(terminalId)) return
    closing.add(terminalId)
    try {
      return await queueTabCall(tabId, async () => {
        let answer: CloseAnswer
        try {
          await saveUnsaved()
          // Removing the same terminal ID again returns the surviving layout, including when the last pane is gone.
          answer = await close(terminalId).catch(() => close(terminalId))
        } catch (cause) {
          // Either call may have removed the last pane before its reply was lost.
          deferredCloses.set(tabId, key)
          updateTabError(tabId, {
            source: "close",
            terminalId,
            message: `Could not confirm that the terminal closed: ${toErrorMessage(cause)}`,
          })
          return
        }
        // A surviving layout resolves any earlier doubt about whether the last pane closed.
        if (answer.status === "open") deferredCloses.delete(tabId)
        // Deliver a confirmed close before a remount can open the same tab.
        if (answer.status !== "closed" || canClose()) receive(answer)
      })
    } finally {
      closing.delete(terminalId)
    }
  }
}
