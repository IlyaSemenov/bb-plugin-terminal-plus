/** The action to retry or dismiss, scoped to the terminal ID for a failed pane close. */
type ErrorSource = { source: "open" | "command" } | { source: "close"; terminalId: string }

/** A failure the tab can show to the user. */
type TabError = ErrorSource & { message: string }

const errorsByTab = new Map<string, TabError[]>()
const changes = new EventTarget()
const empty: TabError[] = []

/** Returns this window's errors for a tab, latest first. */
export function getTabErrors(tabId: string): readonly TabError[] {
  return errorsByTab.get(tabId) ?? empty
}

/** Subscribes a view to failures, including those received after the initiating view unmounted. */
export function onTabErrors(tabId: string, notify: () => void) {
  changes.addEventListener(tabId, notify)
  return () => changes.removeEventListener(tabId, notify)
}

function setTabErrors(tabId: string, errors: TabError[]) {
  if (errors.length) errorsByTab.set(tabId, errors)
  else errorsByTab.delete(tabId)
  changes.dispatchEvent(new Event(tabId))
}

/** Drops errors for actions that are no longer relevant to the view or its panes. */
export function clearTabErrors(tabId: string, matches: (error: TabError) => boolean) {
  const errors = getTabErrors(tabId)
  const kept = errors.filter(error => !matches(error))
  if (kept.length !== errors.length) setTabErrors(tabId, kept)
}

/** Shows the latest failure first, or clears just its action when no message is given. */
export function updateTabError(tabId: string, update: ErrorSource & { message?: string }) {
  const matches = (error: TabError) =>
    error.source === "close" && update.source === "close"
      ? error.terminalId === update.terminalId
      : error.source === update.source
  if (update.message === undefined) return clearTabErrors(tabId, matches)
  setTabErrors(tabId, [
    { ...update, message: update.message },
    ...getTabErrors(tabId).filter(error => !matches(error)),
  ])
}
