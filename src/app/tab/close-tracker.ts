// Tells a closed terminal tab from one that is briefly gone.

/** How long a tab must stay gone to count as closed, so that a panel that rebuilds its tabs does not close them. */
const CLOSE_GRACE_MS = 1500

/** What the tracker reads and does for one thread's panel. */
export interface CloseTrackerOptions {
  /** Lists the tab IDs of the thread's open terminal tabs as the panel has them now. */
  listOpenTabIds(): string[]
  /** Tells that a tab has stayed gone for the grace. */
  onClosed(tabId: string): void
}

/** The tracker of one thread's terminal tabs. */
export interface CloseTracker {
  /** Compares the open tabs with those seen before, starting the grace of each tab that went, and cancelling that of each tab that came back. */
  update(): void
  /** Cancels every grace under way, as leaving the thread does. */
  dispose(): void
}

/**
 * Creates the tracker of one thread's terminal tabs.
 * A tab that disappears and stays gone for `CLOSE_GRACE_MS` counts as closed; one that comes back and goes again waits the full grace once more.
 */
export function createCloseTracker(options: CloseTrackerOptions): CloseTracker {
  let seen = new Set(options.listOpenTabIds())
  /** The timer of each tab's grace under way. */
  const graces = new Map<string, ReturnType<typeof setTimeout>>()

  return {
    update() {
      const open = new Set(options.listOpenTabIds())
      for (const tabId of open) {
        if (seen.has(tabId)) continue
        clearTimeout(graces.get(tabId))
        graces.delete(tabId)
      }
      for (const tabId of seen) {
        if (open.has(tabId) || graces.has(tabId)) continue
        graces.set(
          tabId,
          setTimeout(() => {
            graces.delete(tabId)
            options.onClosed(tabId)
          }, CLOSE_GRACE_MS),
        )
      }
      seen = open
    },
    dispose() {
      for (const timer of graces.values()) clearTimeout(timer)
      graces.clear()
    },
  }
}
