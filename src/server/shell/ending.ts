// Ends the shells recorded as ones to end: at once when their pane or tab closes, and again later for those whose end is delayed.

import type { ShellsBackend } from "./backend"
import { type EndOutcome, tryEndShell } from "./end"
import type { EndingShell, ShellRecords } from "./records"

/** How long bb may take to record a shell whose start it did not answer; until then, a shell that bb does not know may still appear. */
const START_ANSWER_MS = 60_000

/** The pause before the first repeated attempt to end delayed shells, which doubles with every attempt up to `RETRY_MAX_MS`. */
const RETRY_MIN_MS = 1000
const RETRY_MAX_MS = 60_000

/** How long `run` waits before it reads the records again when no shell's end is delayed, so that a shell recorded without a wake, as when a write after its record failed, still ends. */
const IDLE_MS = 60_000

/** What the ending of shells reads and does. */
export interface ShellEndingOptions {
  terminals: Pick<ShellsBackend, "get" | "close">
  records: Pick<ShellRecords, "forgetEnding" | "listEnding">
  /** Reads the clock in milliseconds. */
  now(): number
}

/** The ending of the shells recorded as ones to end. */
export type ShellEnding = ReturnType<typeof createShellEnding>

/** Creates the ending of the shells recorded as ones to end. */
export function createShellEnding({ terminals, records, now }: ShellEndingOptions) {
  /** The attempts under way, so that a tab's close and the repeated attempts end a shell once. */
  const attempts = new Map<string, Promise<EndOutcome>>()

  async function attemptEnd({ terminalId, since, created }: EndingShell): Promise<EndOutcome> {
    let outcome = await tryEndShell(terminals, terminalId)
    if (outcome === "unknown")
      // bb can no longer close a shell that it has no record of, but may not have one yet of a shell whose start it did not answer.
      outcome = !created && now() - since < START_ANSWER_MS ? "delayed" : "ended"
    if (outcome === "ended") await records.forgetEnding(terminalId)
    return outcome
  }

  /** Tries to end a recorded shell, and forgets its record unless the end is delayed. */
  function settle(shell: EndingShell) {
    let attempt = attempts.get(shell.terminalId)
    if (attempt === undefined) {
      attempt = attemptEnd(shell).finally(() => attempts.delete(shell.terminalId))
      attempts.set(shell.terminalId, attempt)
    }
    return attempt
  }

  /** Whether `wake` was called since the last pause ended. */
  let woken = false
  let endPause: (() => void) | null = null

  /**
   * Waits for `ms`, or less when `wake` is called or `signal` aborts meanwhile.
   * Resolves to whether `wake` was called.
   */
  async function pause(ms: number, signal: AbortSignal) {
    if (!woken && !signal.aborted)
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, ms)
        endPause = () => {
          clearTimeout(timer)
          resolve()
        }
        signal.addEventListener("abort", endPause, { once: true })
      })
    if (endPause !== null) signal.removeEventListener("abort", endPause)
    endPause = null
    const wasWoken = woken
    woken = false
    return wasWoken
  }

  /** Tells `run` that a shell was recorded as one to end. */
  function wake() {
    woken = true
    endPause?.()
  }

  return {
    wake,

    /** Tries to end shells just recorded as ones to end, and resolves to the IDs of those whose end is delayed, which `run` keeps trying to end. */
    async end(shells: EndingShell[]) {
      const outcomes = await Promise.all(shells.map(settle))
      const delayedTerminalIds = shells
        .filter((_, index) => outcomes[index] === "delayed")
        .map(shell => shell.terminalId)
      if (delayedTerminalIds.length > 0) wake()
      return delayedTerminalIds
    },

    /**
     * Ends the recorded shells until `signal` aborts: those that a server before this one left, then those recorded since.
     * It repeats the attempts for the delayed ones, such as those of a disconnected host, with a pause that grows up to `RETRY_MAX_MS`.
     */
    async run(signal: AbortSignal) {
      let delay = RETRY_MIN_MS
      while (!signal.aborted) {
        const outcomes = await Promise.all((await records.listEnding()).map(settle))
        const delayed = outcomes.includes("delayed")
        const wasWoken = await pause(delayed ? delay : IDLE_MS, signal)
        delay = delayed && !wasWoken ? Math.min(delay * 2, RETRY_MAX_MS) : RETRY_MIN_MS
      }
    },
  }
}
