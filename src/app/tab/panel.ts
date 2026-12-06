// The terminal tabs among a side panel's tabs: how bb addresses them and the params that tell them apart.

import type {
  ExperimentalPanelTab,
  ExperimentalPanelTabs,
  ExperimentalTabReference,
} from "@get-bb/plugin-sdk/app"

import { parseTabId, TERMINAL_TAB_ID } from "../../contracts/tab"

declare const __BB_PLUGIN_ID__: string

/** This plugin's ID, which `bb plugin build` defines. */
const PLUGIN_ID = __BB_PLUGIN_ID__

/** The terminal tab of a thread's side panel as bb addresses it. */
export const terminalTabRef = {
  id: TERMINAL_TAB_ID,
  context: { kind: "thread" },
  availability: "action",
} as const satisfies ExperimentalTabReference

/** The attribute that marks the DOM of a terminal tab, so that a command can tell whether focus is in one. */
export const TAB_ATTRIBUTE = "data-terminal-plus-tab"

/** Lists the terminal tabs of this plugin among a panel's tabs, in the strip's order. */
export function listTerminalTabs(tabs: ExperimentalPanelTabs) {
  const result: { tab: ExperimentalPanelTab; tabId: string }[] = []
  for (const tab of tabs.tabs) {
    const { detail } = tab
    if (
      detail.kind !== "plugin" ||
      detail.pluginId !== PLUGIN_ID ||
      detail.tab.id !== terminalTabRef.id
    )
      continue
    const tabId = parseTabId(detail.params)
    if (tabId !== null) result.push({ tab, tabId })
  }
  return result
}
