// The operations on a terminal tab, whose layout and shells the server owns: a window asks for a change and shows the layout that the server answers.

import {
  haveSameStructure,
  type Layout,
  layoutSchema,
  listTerminalIds,
  type PaneSplit,
} from "../../contracts/layout"
import type { ShellsBackend } from "../shell/backend"
import { hasShellEnded } from "../shell/end"
import type { ShellEnding } from "../shell/ending"
import type { ShellRecords } from "../shell/records"
import { startShell } from "../shell/start"

import type { TabStore } from "./store"
import { removePaneFromLayout, splitPane } from "./tree"

/**
 * How long a reported close waits after a window opens the tab before the server may check the saved panel; a tab that this server has not seen opened counts as opened when the server started.
 * bb saves a window's panel some time after the window changes it, so until then the saved panel may not list a tab that the user has just opened again, and a late close of the tab would end its new shells.
 */
const JUST_OPENED_MS = 10_000

/** How long bb's saved panel may lag behind a reported close before a listed tab counts as still open. */
const PANEL_SAVE_MS = 8 * 60_000

/** What the operations on tabs read and do. */
export interface TabsOptions {
  store: TabStore
  terminals: ShellsBackend
  records: ShellRecords
  ending: Pick<ShellEnding, "end" | "wake">
  /** Resolves to whether bb's saved panel of a thread lists a tab. */
  isTabListed(tab: { threadId: string; tabId: string }): Promise<boolean>
  createTerminalId(): string
  /** Reads the clock in milliseconds. */
  now(): number
}

/** The answer to an operation that failed, with the message of the failure's cause. */
function toFailedAnswer(cause: unknown) {
  return {
    status: "failed" as const,
    message: cause instanceof Error ? cause.message : String(cause),
  }
}

/**
 * Creates the operations on terminal tabs.
 * The operations on one tab run one at a time, in the order of their calls, so that each reads the record that the one before it wrote.
 */
export function createTabs({
  store,
  terminals,
  records,
  ending,
  isTabListed,
  createTerminalId,
  now,
}: TabsOptions) {
  /** Settles the shells that an earlier server left recorded as starting: one that its tab's record names is a pane, and the others are to end. */
  async function settleStartingShells() {
    for (const { terminalId, tabId } of await records.listStarting()) {
      const tab = await store.read(tabId)
      if (tab !== null && listTerminalIds(tab.layout.root).includes(terminalId))
        await records.forgetStarting(terminalId)
      else await records.abandonStarting(terminalId, false)
    }
    ending.wake()
  }

  const pendingCloses = new Set<string>()
  let restoredCloses = false

  let recovery: Promise<void> | null = null

  /** Resolves once the shells that an earlier server left starting are settled; a pass that failed runs again at the next call. */
  function recover() {
    recovery ??= settleStartingShells().catch((cause: unknown) => {
      recovery = null
      throw cause
    })
    return recovery
  }

  /** The last operation on each tab, which the next one waits for. */
  const queues = new Map<string, Promise<unknown>>()

  /** Runs an operation on a tab after the tab's earlier ones, and not before the recovery: until then, a shell recorded as starting is an earlier server's. */
  function run<T>(tabId: string, operation: () => Promise<T>): Promise<T> {
    const earlier = queues.get(tabId) ?? Promise.resolve()
    const current = earlier
      .catch(() => undefined)
      .then(recover)
      .then(operation)
    queues.set(tabId, current)
    const settle = () => {
      if (queues.get(tabId) === current) queues.delete(tabId)
    }
    current.then(settle, settle)
    return current
  }

  const startOptions = { terminals, records, createTerminalId, onAbandoned: ending.wake }

  /** When a window last opened each tab, kept only for the life of the server. */
  const lastOpened = new Map<string, number>()

  /** When this server started, which stands for the last opening of a tab that it has not seen opened: a window may have opened the tab moments before, with the server before this one. */
  const startedAt = now()

  /**
   * Removes from a layout the panes whose shells have ended; null when none is left.
   * A shell recorded as one to end counts as ended: a close that the server did not finish leaves its pane in the layout.
   */
  async function dropEndedPanes(layout: Layout) {
    const terminalIds = listTerminalIds(layout.root)
    const toEnd = new Set((await records.listEnding()).map(shell => shell.terminalId))
    const ended = await Promise.all(
      terminalIds.map(
        async terminalId => toEnd.has(terminalId) || hasShellEnded(terminals, terminalId),
      ),
    )
    let rest: Layout | null = layout
    terminalIds.forEach((terminalId, index) => {
      if (ended[index] && rest !== null) rest = removePaneFromLayout(rest, terminalId)
    })
    return rest
  }

  /** Forgets a tab and its in-memory opening and close records. */
  async function forgetTab(tabId: string) {
    await store.delete(tabId)
    pendingCloses.delete(tabId)
    lastOpened.delete(tabId)
  }

  /** Checks a reported close under the tab's queue, after the report is durable; only a new report starts the waiting period again. */
  function closeTab({ tabId, pendingOnly = false }: { tabId: string; pendingOnly?: boolean }) {
    return run(tabId, async () => {
      const tab = await store.read(tabId)
      const since = pendingOnly ? tab?.closeRequestedAt : now()
      if (tab === null || since === undefined) {
        pendingCloses.delete(tabId)
        // The background check may have finished first, and the tab may even have opened again since.
        const delayedTerminalIds = (await records.listEnding())
          .filter(shell => shell.closedTabId === tabId)
          .map(shell => shell.terminalId)
        if (tab !== null) return { status: "open" as const, delayedTerminalIds }
        return delayedTerminalIds.length > 0
          ? { status: "closed" as const, delayedTerminalIds }
          : { status: "not-open" as const }
      }
      if (!pendingOnly) {
        await store.write(tabId, { ...tab, closeRequestedAt: since })
        pendingCloses.add(tabId)
      }
      if (now() - (lastOpened.get(tabId) ?? startedAt) < JUST_OPENED_MS)
        return { status: "pending" as const }
      let listed: boolean
      try {
        listed = await isTabListed({ threadId: tab.threadId, tabId })
      } catch (cause) {
        console.warn(`terminal: could not check the saved panel for ${tabId}: ${String(cause)}`)
        return { status: "pending" as const }
      }
      if (listed) {
        if (now() - since < PANEL_SAVE_MS) return { status: "pending" as const }
        const { closeRequestedAt: _, ...open } = tab
        await store.write(tabId, open)
        pendingCloses.delete(tabId)
        return { status: "open" as const, delayedTerminalIds: [] }
      }
      // Record all the shells in one write before removing the layout, so a stop cannot leave one unaccounted for.
      const shells = await records.markEnding(listTerminalIds(tab.layout.root), tabId)
      const delayedTerminalIds = await ending.end(shells)
      await forgetTab(tabId)
      return { status: "closed" as const, delayedTerminalIds }
    })
  }

  return {
    recover,

    openTab({
      tabId,
      threadId,
      environmentId,
      existingOnly,
    }: {
      tabId: string
      threadId: string
      /** The thread's environment, where a new tab's shells start; null for a thread without a workspace. */
      environmentId: string | null
      existingOnly?: boolean
    }) {
      return run(tabId, async () => {
        const tab = await store.read(tabId)
        if (tab !== null) {
          const layout = await dropEndedPanes(tab.layout)
          if (layout !== null) {
            if (layout !== tab.layout) await store.write(tabId, { ...tab, layout })
            lastOpened.set(tabId, now())
            return { status: "open" as const, layout, startedTerminalId: null }
          }
        }
        if (existingOnly) return { status: "closed" as const }
        // A tab whose shells have all ended starts over rather than closing as its panes drop.
        const startEnvironmentId = environmentId ?? tab?.environmentId ?? null
        if (startEnvironmentId === null) return { status: "no-workspace" as const }
        try {
          let layout!: Layout
          const terminalId = await startShell(
            startOptions,
            { tabId, environmentId: startEnvironmentId, cols: 80, rows: 24 },
            async started => {
              layout = { root: { type: "leaf", terminalId: started }, focusedTerminalId: started }
              await store.write(tabId, { threadId, environmentId: startEnvironmentId, layout })
              pendingCloses.delete(tabId)
            },
          )
          lastOpened.set(tabId, now())
          return { status: "open" as const, layout, startedTerminalId: terminalId }
        } catch (cause) {
          return toFailedAnswer(cause)
        }
      })
    },

    saveLayout({ tabId, layout }: { tabId: string; layout: Layout }) {
      return run(tabId, async () => {
        const tab = await store.read(tabId)
        if (tab === null) return { status: "closed" as const }
        // A layout of other panes comes from a window that has yet to see a split or a close.
        if (!haveSameStructure(tab.layout.root, layout.root))
          return { status: "conflict" as const, layout: tab.layout }
        await store.write(tabId, { ...tab, layout })
        return { status: "saved" as const }
      })
    },

    splitPane({
      tabId,
      sourceTerminalId,
      direction,
      cols,
      rows,
    }: {
      tabId: string
      sourceTerminalId: string
      direction: PaneSplit["direction"]
      cols: number
      rows: number
    }) {
      return run(tabId, async () => {
        const tab = await store.read(tabId)
        if (tab === null) return { status: "closed" as const }
        // A close can have recorded or ended the source shell even when saving the reduced layout failed.
        const current = await dropEndedPanes(tab.layout)
        if (current === null) {
          await forgetTab(tabId)
          return { status: "closed" as const }
        }
        if (current !== tab.layout) await store.write(tabId, { ...tab, layout: current })
        if (!listTerminalIds(current.root).includes(sourceTerminalId))
          return { status: "source-gone" as const, layout: current }
        const split = (terminalId: string): Layout => ({
          root: splitPane(current.root, sourceTerminalId, terminalId, direction),
          focusedTerminalId: terminalId,
        })
        // Checked before the shell starts: a layout that the schema refuses would read as none.
        if (!layoutSchema.safeParse(split("probe")).success) return { status: "too-deep" as const }
        try {
          let layout!: Layout
          const terminalId = await startShell(
            startOptions,
            { tabId, environmentId: tab.environmentId, cols, rows },
            async started => {
              layout = split(started)
              await store.write(tabId, { ...tab, layout })
            },
          )
          return { status: "split" as const, layout, terminalId }
        } catch (cause) {
          return toFailedAnswer(cause)
        }
      })
    },

    closePane({ tabId, terminalId }: { tabId: string; terminalId: string }) {
      return run(tabId, async () => {
        const tab = await store.read(tabId)
        if (tab === null || !listTerminalIds(tab.layout.root).includes(terminalId)) {
          // A repeat after a lost reply still reports a shell waiting for its host.
          const delayed = (await records.listEnding()).some(
            shell => shell.terminalId === terminalId,
          )
          if (tab !== null) return { status: "open" as const, layout: tab.layout, delayed }
          return delayed
            ? { status: "tab-closed" as const, delayed }
            : { status: "closed" as const }
        }
        // Recorded as one to end, with a first attempt to end it, before the layout that names it changes: a server that stops meanwhile still tries to end it, and a layout that fails to save does not leave it running.
        const shells = await records.markEnding([terminalId])
        const delayed = (await ending.end(shells)).length > 0
        const layout = removePaneFromLayout(tab.layout, terminalId)
        if (layout === null) await forgetTab(tabId)
        else await store.write(tabId, { ...tab, layout })
        return layout === null
          ? { status: "tab-closed" as const, delayed }
          : { status: "open" as const, layout, delayed }
      })
    },

    closeTab,

    /** Rechecks reported closes even after the reporting window goes away. */
    async retryPendingCloses() {
      if (!restoredCloses) {
        // Check the stored tabs once after startup, so a failed read is retried alongside the other pending closes.
        for (const tabId of await store.listIds()) pendingCloses.add(tabId)
        restoredCloses = true
      }
      // A copy, as closes that windows report while the loop waits add tabs to the set and remove them.
      // oxlint-disable-next-line unicorn/no-useless-spread
      for (const tabId of [...pendingCloses]) {
        try {
          await closeTab({ tabId, pendingOnly: true })
        } catch (cause) {
          console.warn(`terminal: could not finish closing tab ${tabId}: ${String(cause)}`)
        }
      }
    },
  }
}
