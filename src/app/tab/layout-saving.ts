import type * as z from "zod"

import type { Layout } from "../../contracts/layout"
import type { serverContract } from "../../contracts/server"
import { toErrorMessage } from "../error-message"

import { getCachedLayout, isUnsaved, markUnsaved, setSaveWarning } from "./layout-cache"
import { queueTabCall } from "./tab-calls"

/** Saves local divider and focus changes, applying a response only while its layout is still current. */
export function createLayoutSaving({
  tabId,
  save,
  show,
  adopt,
  reopen,
}: {
  tabId: string
  save(layout: Layout): Promise<z.infer<typeof serverContract.saveLayout.output>>
  show(layout: Layout): void
  adopt(layout: Layout): void
  reopen(): void
}) {
  async function saveCurrent(layout: Layout, onClosed?: () => void) {
    // A queued save may already have been superseded by a split or another local edit.
    if (getCachedLayout(tabId) !== layout) return
    try {
      const answer = await save(layout)
      if (getCachedLayout(tabId) !== layout) return
      if (answer.status === "conflict") adopt(answer.layout)
      else if (answer.status === "closed") onClosed?.()
      else markUnsaved(tabId, false)
    } catch (cause) {
      if (getCachedLayout(tabId) === layout)
        setSaveWarning(
          tabId,
          `Could not save the layout, so reloading bb may lose this change: ${toErrorMessage(cause)}`,
        )
    }
  }

  return {
    /** Shows and queues a local edit, which stays dirty until this revision is saved or replaced. */
    commit(layout: Layout) {
      show(layout)
      markUnsaved(tabId, true)
      void queueTabCall(tabId, () => saveCurrent(layout, reopen))
    },

    /** Retries a dirty layout inside a queued pane command; that command handles a closed tab itself. */
    async saveUnsaved() {
      const layout = getCachedLayout(tabId)
      if (layout !== undefined && isUnsaved(tabId)) await saveCurrent(layout)
    },
  }
}
