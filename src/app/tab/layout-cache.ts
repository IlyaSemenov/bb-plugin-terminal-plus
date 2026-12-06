// This window's copy of the layout of each terminal tab it has shown, kept for the life of the window rather than of a tab's view, so that showing a tab again draws at once.

import { type Layout, listTerminalIds } from "../../contracts/layout"
import { releaseLiveTerminal } from "../terminal/live-terminal"

import { clearTabErrors } from "./tab-errors"

const layouts = new Map<string, Layout>()

/** The tabs whose copy holds a change of this window that the server has yet to save. */
const unsavedTabs = new Map<string, string | null>()
const warningChanges = new EventTarget()

/** The last save failure of this window's layout, including one received while the tab was unmounted. */
export function getSaveWarning(tabId: string) {
  return unsavedTabs.get(tabId) ?? null
}

/** Records or dismisses the warning for a dirty layout, notifying any view that now shows it. */
export function setSaveWarning(tabId: string, message: string | null) {
  if (!unsavedTabs.has(tabId) || getSaveWarning(tabId) === message) return
  unsavedTabs.set(tabId, message)
  warningChanges.dispatchEvent(new Event(tabId))
}

/** Subscribes a mounted view to changes of its layout's save warning. */
export function onSaveWarning(tabId: string, notify: () => void) {
  warningChanges.addEventListener(tabId, notify)
  return () => warningChanges.removeEventListener(tabId, notify)
}

/** The tabs whose view, mounted now, the server has answered the opening of. */
const openedViews = new Set<string>()

/** The tabs that the server closed while such a view showed them, each with the terminals of its copy then: once the view goes, a copy that still shows any of them is forgotten. */
const closedUnderView = new Map<string, string[]>()

/** Returns this window's copy of a tab's layout, if any. */
export function getCachedLayout(tabId: string) {
  return layouts.get(tabId)
}

/**
 * Keeps a tab's layout as this window's copy; null forgets it, as for a closed tab.
 * It releases this window's terminals of the shells that the tab no longer shows: unlike those of a hidden panel, their panes are gone for good.
 */
export function cacheLayout(tabId: string, layout: Layout | null) {
  const previous = layouts.get(tabId)
  if (layout === null) {
    layouts.delete(tabId)
    markUnsaved(tabId, false)
    closedUnderView.delete(tabId)
  } else layouts.set(tabId, layout)
  if (previous?.root === layout?.root) return
  const shown = new Set(layout === null ? [] : listTerminalIds(layout.root))
  // Only a layout can rule out a retry: an opening failure may also clear the cached layout.
  if (layout !== null)
    clearTabErrors(tabId, error => error.source === "close" && !shown.has(error.terminalId))
  if (previous === undefined) return
  for (const terminalId of listTerminalIds(previous.root))
    if (!shown.has(terminalId)) releaseLiveTerminal(terminalId)
}

/**
 * Marks whether a view of a tab, mounted now, has had its opening answered by the server.
 * A view that goes after the server closed its tab takes this window's copy of the tab with it, unless the copy is by then the layout of a tab opened again, with other shells.
 */
export function markViewOpened(tabId: string, opened: boolean) {
  if (opened) return void openedViews.add(tabId)
  openedViews.delete(tabId)
  const closed = closedUnderView.get(tabId)
  closedUnderView.delete(tabId)
  const copy = layouts.get(tabId)
  if (closed === undefined || copy === undefined) return
  if (listTerminalIds(copy.root).some(terminalId => closed.includes(terminalId)))
    cacheLayout(tabId, null)
}

/**
 * Forgets this window's copy of a tab that the server closed, which releases the tab's terminals.
 * A view whose opening the server answered keeps both until it goes or starts the tab over: it learns of the close from the end of its shells or from the answer to its next command, and its terminals are what takes that command from the keyboard.
 */
export function forgetClosedTab(tabId: string) {
  clearTabErrors(tabId, error => error.source === "close")
  const copy = layouts.get(tabId)
  if (copy !== undefined && openedViews.has(tabId))
    closedUnderView.set(tabId, listTerminalIds(copy.root))
  else cacheLayout(tabId, null)
}

/** Marks whether this window's copy of a tab's layout holds a change that the server has yet to save. */
export function markUnsaved(tabId: string, unsaved: boolean) {
  if (unsaved) {
    if (!unsavedTabs.has(tabId)) unsavedTabs.set(tabId, null)
  } else {
    setSaveWarning(tabId, null)
    unsavedTabs.delete(tabId)
  }
}

/** Whether this window's copy of a tab's layout holds a change of sizes or focus that the server has yet to save, which the tab saves again when it opens with the same panes, rather than take the server's layout. */
export function isUnsaved(tabId: string) {
  return unsavedTabs.has(tabId)
}
