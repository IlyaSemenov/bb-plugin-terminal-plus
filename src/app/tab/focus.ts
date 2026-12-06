// Which terminal tab of a thread gets the focus: the one used last, and a request to focus a tab that has yet to show.

/** The tabs of each thread whose terminals had focus, the latest last. */
const focusHistory = new Map<string, string[]>()

/** Remembers that a tab's terminal on a thread has focus. */
export function rememberFocusedTab(threadId: string, tabId: string) {
  const history = (focusHistory.get(threadId) ?? []).filter(entry => entry !== tabId)
  history.push(tabId)
  focusHistory.set(threadId, history)
}

/** Returns the tab among `openTabIds` whose terminal on a thread had focus last, if any of them did. */
export function findLastFocusedTab(threadId: string, openTabIds: readonly string[]) {
  const history = focusHistory.get(threadId) ?? []
  return [...history].reverse().find(tabId => openTabIds.includes(tabId))
}

const pendingFocus = new Set<string>()
const focusListeners = new Map<string, () => void>()

/** Asks a tab to focus its focused pane once it shows, which may be after it mounts. */
export function requestTabFocus(tabId: string) {
  pendingFocus.add(tabId)
  focusListeners.get(tabId)?.()
}

/** Takes a pending focus request of a tab; true when there was one. */
export function takeTabFocusRequest(tabId: string) {
  return pendingFocus.delete(tabId)
}

/** Calls `listener` when a tab gets a focus request; returns the unsubscribe. */
export function onTabFocusRequest(tabId: string, listener: () => void) {
  focusListeners.set(tabId, listener)
  return () => {
    if (focusListeners.get(tabId) === listener) focusListeners.delete(tabId)
  }
}

/** The `key` of a keydown that only presses a modifier. */
const MODIFIER_KEYS = new Set(["Alt", "AltGraph", "Control", "Meta", "Shift"])

/**
 * Returns whether a key pressed while a tab opens leaves the tab's request for focus standing.
 * A modifier alone keeps it.
 * While no element but the page's body has the focus, such as after a click into the opening tab, any other key keeps it too, unless it is Tab or Alt, Ctrl, or Meta is held.
 */
export function keepsFocusRequest(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
  hasFocusedElement: boolean,
) {
  if (MODIFIER_KEYS.has(event.key)) return true
  return (
    !hasFocusedElement && event.key !== "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey
  )
}
