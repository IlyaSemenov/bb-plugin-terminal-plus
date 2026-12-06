// Delivers to the server the closes of terminal tabs, which then ends their shells, and keeps each close until the server answers it.

import type * as z from "zod"

import type { serverContract } from "../../contracts/server"
import { createRandomId } from "../random-id"

import { queueTabCall } from "./tab-calls"

/** The prefix of the key of each pending close in the browser's storage, which a random ID of the close follows; the item's value is the tab's ID. */
const STORAGE_PREFIX = "terminal-plus:pending-close:"

/** The pause before the first repeat of a close, which doubles with every repeat up to `RETRY_MAX_MS`. */
const RETRY_MIN_MS = 1000
const RETRY_MAX_MS = 30_000

/** The server's answer to the close of a tab. */
export type CloseTabAnswer = z.infer<typeof serverContract.closeTab.output>

/** What the delivery reads and does. */
export interface CloseDeliveryOptions {
  /** Where the pending closes are kept, an item per close, so that a reload of the window does not lose them; the browser's `localStorage` satisfies it. */
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">
  /** Tells that the server has no layout of a tab any more. */
  onClosed(tabId: string): void
  /** Reports the IDs of the shells of a closed tab whose end is delayed. */
  onDelayed(terminalIds: string[]): void
}

/**
 * Creates the delivery of the closes of tabs to the server.
 * Every close is delivered on its own, also when its tab is open again by then: whether the tab still closes is the server's to decide.
 * Every attempt at a close waits for the calls about its tab that this window has queued by then.
 * Once the server records the close, the window forgets the stored request and checks the result for as long as it stays connected.
 * A close whose call fails repeats too, for as long as the delivery is connected; a call that neither answers nor fails is waited for.
 */
export function createCloseDelivery({ storage, onClosed, onDelayed }: CloseDeliveryOptions) {
  let closeTab: ((tabId: string, pendingOnly: boolean) => Promise<CloseTabAnswer>) | null = null

  /** The closes being delivered, by the keys of their items in the storage, each with the timer of its next repeat, if it waits for one. */
  const deliveries = new Map<string, { timer?: ReturnType<typeof setTimeout> }>()

  /** Lists the pending closes that the storage keeps; when the storage fails, those read before the failure. */
  function listPending() {
    const closes: { key: string; tabId: string }[] = []
    try {
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        const tabId = key?.startsWith(STORAGE_PREFIX) ? storage.getItem(key) : null
        if (key != null && tabId !== null) closes.push({ key, tabId })
      }
    } catch (cause) {
      console.warn(`terminal: could not read the pending closes: ${String(cause)}`)
    }
    return closes
  }

  /** Removes a report from storage once the server takes responsibility for it. */
  function forgetStored(key: string, tabId: string) {
    try {
      storage.removeItem(key)
    } catch (cause) {
      console.warn(`terminal: could not forget the pending close of ${tabId}: ${String(cause)}`)
    }
  }

  function deliver(key: string, tabId: string) {
    if (closeTab === null || deliveries.has(key)) return
    const delivery: { timer?: ReturnType<typeof setTimeout> } = {}
    deliveries.set(key, delivery)
    let pendingOnly = false
    let pause = RETRY_MIN_MS
    const attempt = async () => {
      delivery.timer = undefined
      const call = closeTab
      if (call === null) return
      try {
        // Skip a call queued by a delivery that has disconnected.
        const answer = await queueTabCall(tabId, async () =>
          deliveries.get(key) === delivery ? call(tabId, pendingOnly) : null,
        )
        if (answer === null || deliveries.get(key) !== delivery) return
        if (!pendingOnly) forgetStored(key, tabId)
        if (answer.status !== "pending") {
          deliveries.delete(key)
          if (answer.status !== "not-open") onDelayed(answer.delayedTerminalIds)
          if (answer.status !== "open") onClosed(tabId)
          return
        }
        pendingOnly = true
      } catch (cause) {
        console.warn(`terminal: could not close tab ${tabId}: ${String(cause)}`)
      }
      // A disconnected window leaves accepted reports to the server.
      if (deliveries.get(key) !== delivery) return
      delivery.timer = setTimeout(() => void attempt(), pause)
      pause = Math.min(pause * 2, RETRY_MAX_MS)
    }
    void attempt()
  }

  return {
    /** Starts delivering through `call`, beginning with the closes that the storage keeps: those that an earlier load of the window left pending, and those of other windows, which may be gone. */
    connect(call: (tabId: string, pendingOnly: boolean) => Promise<CloseTabAnswer>) {
      closeTab = call
      for (const { key, tabId } of listPending()) deliver(key, tabId)
    },

    /** Stops delivering, as when the plugin's app unloads; undelivered reports stay in storage for the next load. */
    disconnect() {
      closeTab = null
      for (const delivery of deliveries.values()) clearTimeout(delivery.timer)
      deliveries.clear()
    },

    /** Delivers the close of a tab; before `connect`, the close only stays in the storage. */
    add(tabId: string) {
      const key = STORAGE_PREFIX + createRandomId()
      try {
        storage.setItem(key, tabId)
      } catch (cause) {
        // A connected delivery still delivers the close, which only a reload of the window would lose.
        console.warn(`terminal: could not keep the pending close of ${tabId}: ${String(cause)}`)
      }
      deliver(key, tabId)
    },
  }
}
