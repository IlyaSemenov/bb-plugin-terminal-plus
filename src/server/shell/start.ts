// Starts a shell through bb under an ID of the server's own, so that a shell whose start bb did not answer can still be ended.

import { hasErrorCode } from "../bb-error"

import type { ShellsBackend } from "./backend"
import type { ShellRecords } from "./records"

/** The characters of the random part of a bb terminal ID. */
const ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz"

/** Creates a random terminal ID of the only form bb accepts: `term_` and 10 characters of its alphabet. */
export function createTerminalId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return `term_${Array.from(bytes, byte => ID_ALPHABET[byte % ID_ALPHABET.length]).join("")}`
}

/** How many IDs a start tries when bb already has a terminal under one. */
const START_ATTEMPTS = 3

/** What a start of a shell reads and does. */
export interface StartShellOptions {
  terminals: Pick<ShellsBackend, "create">
  records: Pick<ShellRecords, "markStarting" | "forgetStarting" | "abandonStarting">
  createTerminalId(): string
  /** Tells that a shell was recorded as one to end. */
  onAbandoned(): void
}

/**
 * Starts a shell in an environment for a pane of the tab `tabId`, hands its terminal ID to `adopt`, which saves the pane, and resolves to the ID.
 * The environment rather than the thread is the shell's scope: bb lists a thread's own terminals as native tabs of its panel, which would show every shell twice.
 * The shell is recorded until `adopt` resolves, so that a server that stops meanwhile ends it when it loads again, unless the pane was saved.
 * When bb fails the start or `adopt` rejects, the shell is recorded as one to end before the failure is passed on: bb may have started it and lost the answer.
 * When bb already has a terminal under the ID, which is another party's and is left alone, the start tries another ID, and after `START_ATTEMPTS` passes bb's failure on.
 */
export async function startShell(
  { terminals, records, createTerminalId, onAbandoned }: StartShellOptions,
  {
    tabId,
    environmentId,
    cols,
    rows,
  }: { tabId: string; environmentId: string; cols: number; rows: number },
  adopt: (terminalId: string) => Promise<void>,
) {
  for (let attempt = 1; ; attempt += 1) {
    const terminalId = createTerminalId()
    await records.markStarting(terminalId, tabId)
    try {
      await terminals.create({
        id: terminalId,
        scope: { kind: "environment", environmentId },
        cols,
        rows,
      })
    } catch (cause) {
      if (hasErrorCode(cause, "terminal_id_conflict")) {
        await records.forgetStarting(terminalId)
        if (attempt < START_ATTEMPTS) continue
        throw cause
      }
      await records.abandonStarting(terminalId, false)
      onAbandoned()
      throw cause
    }
    try {
      await adopt(terminalId)
    } catch (cause) {
      await records.abandonStarting(terminalId, true)
      onAbandoned()
      throw cause
    }
    // The pane is saved, so a record that stays does no harm: the server that loads next forgets it.
    await records.forgetStarting(terminalId).catch(() => undefined)
    return terminalId
  }
}
