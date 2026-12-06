// The records of the shells that bb may be starting and of those to end, kept apart from the tabs' layouts so that a server that stops leaves a record of every shell that it has yet to place in a layout or to end.

import type { KeyValueStorage } from "../storage"

/** A shell that bb may be starting for a tab. */
interface StartingShell {
  terminalId: string
  /** The tab whose pane the shell is for. */
  tabId: string
  /** When the shell was recorded, in milliseconds since the epoch. */
  since: number
}

/** A shell to end. */
export interface EndingShell {
  /** The closed tab, when its window may still ask which of its shells are delayed. */
  closedTabId?: string
  terminalId: string
  /** When the shell was first recorded, in milliseconds since the epoch. */
  since: number
  /** Whether bb is known to have created the shell; false for one whose start bb did not answer. */
  created: boolean
}

const STARTING_PREFIX = "starting:"

/**
 * The key of the list of the shells to end, which one write changes as a whole, so that the shells of a closed tab are recorded together or not at all.
 * A value of bb's storage holds at most 256 KiB, which the shells of all tabs that wait to end share.
 */
const ENDING_KEY = "ending"

/** The records of the starting shells and of the shells to end. */
export type ShellRecords = ReturnType<typeof createShellRecords>

/** Creates the records of the starting shells and of the shells to end, over the plugin's key-value storage; `now` reads the clock in milliseconds. */
export function createShellRecords(kv: KeyValueStorage, now: () => number) {
  /** The last change of the list of shells to end, which the next one waits for, so that each reads what the one before it wrote. */
  let lastChange: Promise<unknown> = Promise.resolve()

  async function listEnding() {
    return (await kv.get<EndingShell[]>(ENDING_KEY)) ?? []
  }

  /** Writes the list of shells to end that `change` makes of the current one. */
  function changeEnding(change: (shells: EndingShell[]) => EndingShell[]) {
    const current = lastChange
      .catch(() => undefined)
      .then(async () => kv.set(ENDING_KEY, change(await listEnding())))
    lastChange = current
    return current
  }

  /** Adds shells to those to end, keeping the earlier record of one that is among them already. */
  async function addEnding(added: EndingShell[]) {
    await changeEnding(shells => {
      const byId = new Map(shells.map(shell => [shell.terminalId, shell]))
      for (const shell of added) {
        const earlier = byId.get(shell.terminalId)
        if (earlier === undefined) byId.set(shell.terminalId, shell)
        else if (shell.closedTabId !== undefined)
          byId.set(shell.terminalId, { ...earlier, closedTabId: shell.closedTabId })
      }
      return [...byId.values()]
    })
  }

  return {
    /** Records a shell for a tab's pane before bb is asked to start it. */
    async markStarting(terminalId: string, tabId: string) {
      await kv.set(STARTING_PREFIX + terminalId, { tabId, since: now() })
    },

    /** Forgets a starting shell: one that a pane has taken, or that bb did not start. */
    async forgetStarting(terminalId: string) {
      await kv.delete(STARTING_PREFIX + terminalId)
    },

    /** Lists the shells recorded as starting. */
    async listStarting() {
      const shells: StartingShell[] = []
      for (const key of await kv.list(STARTING_PREFIX)) {
        const stored = await kv.get<Omit<StartingShell, "terminalId">>(key)
        if (stored !== undefined)
          shells.push({ terminalId: key.slice(STARTING_PREFIX.length), ...stored })
      }
      return shells
    },

    /** Records a starting shell as one to end, whether or not bb created it. */
    async abandonStarting(terminalId: string, created: boolean) {
      const stored = await kv.get<{ since: number }>(STARTING_PREFIX + terminalId)
      await addEnding([{ terminalId, since: stored?.since ?? now(), created }])
      await kv.delete(STARTING_PREFIX + terminalId)
    },

    /**
     * Records the shells of panes as ones to end, all in one write; a shell recorded already keeps its earlier record.
     * Returns a record of each for the attempt to end it that follows, new also for a shell recorded already.
     */
    async markEnding(terminalIds: string[], closedTabId?: string) {
      const shells = terminalIds.map((terminalId): EndingShell => ({
        terminalId,
        since: now(),
        created: true,
        ...(closedTabId === undefined ? {} : { closedTabId }),
      }))
      await addEnding(shells)
      return shells
    },

    /** Forgets a shell to end, once it has ended. */
    async forgetEnding(terminalId: string) {
      await changeEnding(shells => shells.filter(shell => shell.terminalId !== terminalId))
    },

    listEnding,
  }
}
