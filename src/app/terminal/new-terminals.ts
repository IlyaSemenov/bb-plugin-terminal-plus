// The shells this window has just started, whose panes keep what the user types before the session reports them running.

/** The longest time from marking a new shell to its pane's first connection that still grants type-ahead. */
const NEW_TERMINAL_MS = 5000

/** When this window handed each new shell to its pane, until the pane first connects to it. */
const newTerminals = new Map<string, number>()

/** Marks a shell that this window has just started and handed to its pane, so that the pane's first connection keeps what the user types before the session reports it running. */
export function markNewTerminal(terminalId: string) {
  const now = Date.now()
  for (const [id, markedAt] of newTerminals) {
    if (now - markedAt > NEW_TERMINAL_MS) newTerminals.delete(id)
  }
  newTerminals.set(terminalId, now)
}

/** Whether a pane's first connection is to a shell marked new recently enough; takes the mark. */
export function takeNewTerminal(terminalId: string) {
  const markedAt = newTerminals.get(terminalId)
  newTerminals.delete(terminalId)
  return markedAt !== undefined && Date.now() - markedAt <= NEW_TERMINAL_MS
}
