// Reads the list of tabs that bb has saved for a thread's panel, by which the server tells whether a terminal tab is open.

import { parseTabId, TERMINAL_TAB_ID } from "../../contracts/tab"
import { hasErrorCode } from "../bb-error"

/** A tab of bb's saved panel, of which only a plugin's tab has the optional fields. */
interface SavedTab {
  kind: string
  pluginId?: string
  actionId?: string
  paramsJson?: string | null
}

/** The bb call that reads a thread's saved panel; `bb.sdk.threads.tabs` satisfies it. */
export interface SavedPanelBackend {
  get(args: { threadId: string }): Promise<{ tabs: SavedTab[] }>
}

/** Reads the tab ID of the params of a saved tab, or null when they are not a terminal tab's. */
function parseSavedTabId(paramsJson: string | null | undefined) {
  if (paramsJson == null) return null
  try {
    return parseTabId(JSON.parse(paramsJson))
  } catch {
    return null
  }
}

/**
 * Resolves to whether bb's saved panel of a thread lists a terminal tab of the plugin `pluginId`.
 * A thread that bb does not know lists none; any other failure to read the panel rejects.
 */
export async function isTabListed(
  panel: SavedPanelBackend,
  pluginId: string,
  { threadId, tabId }: { threadId: string; tabId: string },
) {
  let tabs: SavedTab[]
  try {
    ;({ tabs } = await panel.get({ threadId }))
  } catch (cause) {
    if (hasErrorCode(cause, "thread_not_found")) return false
    throw cause
  }
  return tabs.some(
    tab =>
      tab.kind === "plugin-panel" &&
      tab.pluginId === pluginId &&
      tab.actionId === TERMINAL_TAB_ID &&
      parseSavedTabId(tab.paramsJson) === tabId,
  )
}
