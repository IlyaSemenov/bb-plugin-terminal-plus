// The commands that open a new terminal tab and toggle the terminal of a thread.

import type { ExperimentalPanelController, PluginCommandContext } from "@get-bb/plugin-sdk/app"

import { createRandomId } from "../random-id"

import { findLastFocusedTab, requestTabFocus, takeTabFocusRequest } from "./focus"
import { listTerminalTabs, TAB_ATTRIBUTE, terminalTabRef } from "./panel"
import { toTabTitle } from "./title"

/** Whether a command runs on a thread, the only surface with terminal tabs. */
export function isOnThread(context: PluginCommandContext) {
  return context.threadId !== null
}

/** Opens a new terminal tab with a shell of its own and focuses it. */
export function openNewTerminalTab(panel: ExperimentalPanelController) {
  const tabId = createRandomId()
  const openTitles = new Set(listTerminalTabs(panel.getTabs()).map(({ tab }) => tab.title))
  requestTabFocus(tabId)
  const opened = panel.openTab({
    tab: terminalTabRef,
    params: { id: tabId },
    title: toTabTitle(openTitles),
  })
  if (!opened) takeTabFocusRequest(tabId)
}

/** Whether keyboard focus is inside a terminal tab of this plugin. */
function isFocusInTerminal() {
  return document.activeElement?.closest(`[${TAB_ATTRIBUTE}]`) != null
}

/**
 * Toggles the terminal of the thread the command runs on.
 * With focus in a terminal, it hides the side panel and focuses the composer; otherwise it shows and focuses the open terminal tab used last, then the first one, and opens one when there is none.
 */
export function toggleTerminal(context: PluginCommandContext) {
  const { panel, threadId } = context
  if (threadId === null) return
  if (isFocusInTerminal()) {
    panel.close()
    context.composer?.focus()
    return
  }
  const tabs = listTerminalTabs(panel.getTabs())
  const last = findLastFocusedTab(
    threadId,
    tabs.map(({ tabId }) => tabId),
  )
  const target = tabs.find(({ tabId }) => tabId === last) ?? tabs[0]
  if (target === undefined) return openNewTerminalTab(panel)
  requestTabFocus(target.tabId)
  if (!panel.selectTab(target.tab.key)) takeTabFocusRequest(target.tabId)
}
