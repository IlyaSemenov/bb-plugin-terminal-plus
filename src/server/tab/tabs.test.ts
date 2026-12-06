import { describe, expect, test, vi } from "vitest"

import { type Layout, listTerminalIds, type PaneNode } from "../../contracts/layout"
import { createShellEnding } from "../shell/ending"
import { createShellRecords } from "../shell/records"
import { createFakeKv } from "../testing/fake-kv"
import { createFakeTerminals } from "../testing/fake-terminals"

import { createTabStore } from "./store"
import { createTabs } from "./tabs"

/**
 * Creates what outlives a server: the stored data, bb's terminals and saved panel, and the clock.
 * New shells get the IDs `term_1`, `term_2`, and so on.
 */
function createWorld() {
  return {
    kv: createFakeKv(),
    terminals: createFakeTerminals(),
    /** The tabs that bb's saved panel lists. */
    listed: new Set<string>(),
    /** When set, reading the saved panel rejects with it. */
    panelFailure: null as unknown,
    now: 1000,
    nextId: 1,
  }
}

/** Starts a server over a world; a second one over the same world plays a restart. */
function startServer(world: ReturnType<typeof createWorld>) {
  const records = createShellRecords(world.kv, () => world.now)
  const ending = createShellEnding({
    terminals: world.terminals,
    records,
    now: () => world.now,
  })
  const tabs = createTabs({
    store: createTabStore(world.kv),
    terminals: world.terminals,
    records,
    ending,
    isTabListed: async ({ tabId }) => {
      if (world.panelFailure !== null) throw world.panelFailure
      return world.listed.has(tabId)
    },
    createTerminalId: () => `term_${world.nextId++}`,
    now: () => world.now,
  })
  return {
    tabs,
    /** Makes one pass of the attempts that the server repeats in the background, and resolves to the shells still delayed. */
    async endRecorded() {
      await tabs.recover()
      return ending.end(await records.listEnding())
    },
  }
}

/** Moves the clock past the pause during which `closeTab` answers that a tab opened just before is open. */
function elapseOpenGrace(world: ReturnType<typeof createWorld>) {
  world.now += 10_000
}

const tab = { tabId: "tab", threadId: "thr", environmentId: "env" as string | null }

/** Opens the tab and splits its first pane, so that it shows `term_1` beside `term_2`. */
async function openTwoPanes(tabs: ReturnType<typeof startServer>["tabs"]) {
  await tabs.openTab(tab)
  const answer = await tabs.splitPane({
    tabId: "tab",
    sourceTerminalId: "term_1",
    direction: "row",
    cols: 40,
    rows: 24,
  })
  if (answer.status !== "split") throw new Error(`Could not split: ${answer.status}`)
  return answer.layout
}

/** Lists the panes of the layout that a call answered, or null for an answer without one. */
function listPanes(answer: object) {
  return "layout" in answer ? listTerminalIds((answer.layout as Layout).root) : null
}

const isRunning = (world: ReturnType<typeof createWorld>, terminalId: string) =>
  world.terminals.sessions.get(terminalId)?.status === "running"

describe("openTab", () => {
  test("starts a shell for a new tab in the thread's environment", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    expect(await tabs.openTab(tab)).toEqual({
      status: "open",
      layout: { root: { type: "leaf", terminalId: "term_1" }, focusedTerminalId: "term_1" },
      startedTerminalId: "term_1",
    })
    expect(world.terminals.created).toEqual([
      { id: "term_1", environmentId: "env", cols: 80, rows: 24 },
    ])
    expect([...world.kv.data.keys()]).toEqual(["tab:tab"])
  })

  test("checks a deferred panel close without starting a shell, and recognizes a reopened tab", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    await tabs.closePane({ tabId: tab.tabId, terminalId: "term_1" })
    expect(await tabs.openTab({ ...tab, existingOnly: true })).toEqual({ status: "closed" })
    expect(world.terminals.created).toHaveLength(1)
    const reopened = await tabs.openTab(tab)
    expect(await tabs.openTab({ ...tab, existingOnly: true })).toEqual({
      ...reopened,
      startedTerminalId: null,
    })
  })

  test("answers the layout of an open tab without starting a shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const layout = await openTwoPanes(tabs)
    expect(await tabs.openTab({ ...tab, environmentId: null })).toEqual({
      status: "open",
      layout,
      startedTerminalId: null,
    })
    expect(world.terminals.created).toHaveLength(2)
  })

  test("answers that a thread without a workspace cannot start a shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    expect(await tabs.openTab({ ...tab, environmentId: null })).toEqual({ status: "no-workspace" })
    expect(world.kv.data.size).toBe(0)
  })

  test("drops the panes whose shells exited or that bb does not know", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    await tabs.splitPane({
      tabId: "tab",
      sourceTerminalId: "term_2",
      direction: "column",
      cols: 40,
      rows: 12,
    })
    world.terminals.add("term_1", { status: "exited" })
    world.terminals.sessions.delete("term_3")
    const answer = await tabs.openTab(tab)
    expect(answer).toMatchObject({ status: "open", startedTerminalId: null })
    expect(listPanes(answer)).toEqual(["term_2"])
    // The record is rewritten, so the next call reads the same.
    expect(listPanes(await tabs.openTab(tab))).toEqual(["term_2"])
  })

  test("keeps the pane of a shell that bb cannot tell about", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    world.terminals.getFailure = new Error("Could not reach the server")
    expect(listPanes(await tabs.openTab(tab))).toEqual(["term_1", "term_2"])
  })

  test("starts a new shell in the thread's current environment for a tab whose shells have all ended", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    world.terminals.sessions.clear()
    const answer = await tabs.openTab({ ...tab, environmentId: "env-2" })
    expect(answer).toMatchObject({ status: "open", startedTerminalId: "term_3" })
    expect(listPanes(answer)).toEqual(["term_3"])
    expect(world.terminals.created.at(-1)).toMatchObject({ id: "term_3", environmentId: "env-2" })
  })

  test("starts over where the tab's shells ran when the thread has no workspace now", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    world.terminals.sessions.clear()
    await tabs.openTab({ ...tab, environmentId: null })
    expect(world.terminals.created.at(-1)).toMatchObject({ id: "term_2", environmentId: "env" })
  })

  test("answers bb's failure to start the shell, which it leaves to be ended", async () => {
    const world = createWorld()
    const server = startServer(world)
    world.terminals.createFailure = new Error("The host is offline")
    world.terminals.createsBeforeFailing = true
    expect(await server.tabs.openTab(tab)).toEqual({
      status: "failed",
      message: "The host is offline",
    })
    expect(await server.endRecorded()).toEqual([])
    expect(isRunning(world, "term_1")).toBe(false)
  })
})

describe("saveLayout", () => {
  test("saves the sizes and the focused pane", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const layout = await openTwoPanes(tabs)
    const resized: Layout = {
      root: { ...layout.root, ratio: 0.3 } as PaneNode,
      focusedTerminalId: "term_1",
    }
    expect(await tabs.saveLayout({ tabId: "tab", layout: resized })).toEqual({ status: "saved" })
    expect(await tabs.openTab(tab)).toMatchObject({ layout: resized })
  })

  test("answers the tab's layout to a layout of other panes", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const layout = await openTwoPanes(tabs)
    const stale: Layout = {
      root: { type: "leaf", terminalId: "term_1" },
      focusedTerminalId: "term_1",
    }
    expect(await tabs.saveLayout({ tabId: "tab", layout: stale })).toEqual({
      status: "conflict",
      layout,
    })
    expect(await tabs.openTab(tab)).toMatchObject({ layout })
  })

  test("answers that a tab without a layout is closed", async () => {
    const { tabs } = startServer(createWorld())
    const layout: Layout = {
      root: { type: "leaf", terminalId: "term_1" },
      focusedTerminalId: "term_1",
    }
    expect(await tabs.saveLayout({ tabId: "tab", layout })).toEqual({ status: "closed" })
  })
})

describe("splitPane", () => {
  const split = {
    tabId: "tab",
    sourceTerminalId: "term_1",
    direction: "column" as const,
    cols: 100,
    rows: 20,
  }

  test("starts a shell of the given size where the tab's shells run, and focuses its pane", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    expect(await tabs.splitPane(split)).toEqual({
      status: "split",
      terminalId: "term_2",
      layout: {
        root: {
          type: "split",
          direction: "column",
          ratio: 0.5,
          first: { type: "leaf", terminalId: "term_1" },
          second: { type: "leaf", terminalId: "term_2" },
        },
        focusedTerminalId: "term_2",
      },
    })
    expect(world.terminals.created.at(-1)).toEqual({
      id: "term_2",
      environmentId: "env",
      cols: 100,
      rows: 20,
    })
    expect([...world.kv.data.keys()]).toEqual(["tab:tab"])
  })

  test("answers the tab's layout when it has no such pane", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const { layout } = (await tabs.openTab(tab)) as { layout: Layout }
    expect(await tabs.splitPane({ ...split, sourceTerminalId: "term_9" })).toEqual({
      status: "source-gone",
      layout,
    })
    expect(world.terminals.created).toHaveLength(1)
  })

  test("refuses a pane whose close was recorded but whose removal failed to save", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    world.terminals.add("term_1", { status: "disconnected" })
    world.kv.writesLeft = 1
    await expect(tabs.closePane({ tabId: "tab", terminalId: "term_1" })).rejects.toThrow()
    world.kv.writesLeft = Infinity
    world.terminals.add("term_1", { status: "running" })
    const answer = await tabs.splitPane(split)
    expect(answer.status).toBe("source-gone")
    expect(listPanes(answer)).toEqual(["term_2"])
    expect(world.terminals.created).toHaveLength(2)
  })

  test("answers that a tab without a layout is closed", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    expect(await tabs.splitPane(split)).toEqual({ status: "closed" })
    expect(world.terminals.created).toEqual([])
  })

  test("starts no shell when the splits cannot nest further", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    // Each split of the newest pane nests one level deeper.
    let answer = await tabs.splitPane(split)
    while (answer.status === "split")
      answer = await tabs.splitPane({ ...split, sourceTerminalId: answer.terminalId })
    expect(answer).toEqual({ status: "too-deep" })
    const created = world.terminals.created.length
    // The layout that reached the limit still reads.
    expect(listPanes(await tabs.openTab(tab))).toHaveLength(created)
    expect(world.terminals.created).toHaveLength(created)
  })

  test("answers bb's failure to start the shell and keeps the layout", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    world.terminals.createFailure = new Error("The host is offline")
    expect(await tabs.splitPane(split)).toEqual({
      status: "failed",
      message: "The host is offline",
    })
    world.terminals.createFailure = null
    expect(listPanes(await tabs.openTab(tab))).toEqual(["term_1"])
  })

  test("runs the calls on one tab one after another", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    const answers = await Promise.all([tabs.splitPane(split), tabs.splitPane(split)])
    expect(answers.map(answer => answer.status)).toEqual(["split", "split"])
    expect(listPanes(await tabs.openTab(tab))).toEqual(["term_1", "term_3", "term_2"])
  })
})

describe("closePane", () => {
  test("removes the pane and ends its shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    expect(await tabs.closePane({ tabId: "tab", terminalId: "term_2" })).toEqual({
      status: "open",
      layout: { root: { type: "leaf", terminalId: "term_1" }, focusedTerminalId: "term_1" },
      delayed: false,
    })
    expect(isRunning(world, "term_2")).toBe(false)
    expect(isRunning(world, "term_1")).toBe(true)
    expect(world.kv.data.get("ending")).toEqual([])
  })

  test("closes the tab with its last pane, and answers a repeated call that the tab has no layout", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    expect(await tabs.closePane({ tabId: "tab", terminalId: "term_1" })).toEqual({
      status: "tab-closed",
      delayed: false,
    })
    expect(world.kv.data.has("tab:tab")).toBe(false)
    expect(await tabs.closePane({ tabId: "tab", terminalId: "term_1" })).toEqual({
      status: "closed",
    })
  })

  test("answers the tab's layout for a pane that it does not have", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const layout = await openTwoPanes(tabs)
    expect(await tabs.closePane({ tabId: "tab", terminalId: "term_9" })).toEqual({
      status: "open",
      layout,
      delayed: false,
    })
    expect(world.terminals.calls).not.toContain("close term_9")
  })

  test("removes the pane of a shell that has exited by itself", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    world.terminals.add("term_2", { status: "exited" })
    const answer = await tabs.closePane({ tabId: "tab", terminalId: "term_2" })
    expect(listPanes(answer)).toEqual(["term_1"])
    expect(world.terminals.calls).not.toContain("close term_2")
  })

  test("removes the pane of a shell whose host is disconnected, and ends the shell once the host is back", async () => {
    const world = createWorld()
    const server = startServer(world)
    await openTwoPanes(server.tabs)
    world.terminals.add("term_2", { status: "disconnected" })
    const answer = await server.tabs.closePane({ tabId: "tab", terminalId: "term_2" })
    expect(answer).toMatchObject({ status: "open", delayed: true })
    expect(listPanes(answer)).toEqual(["term_1"])
    expect(world.terminals.calls).not.toContain("close term_2")
    world.terminals.add("term_2", { status: "running" })
    expect(await server.endRecorded()).toEqual([])
    expect(isRunning(world, "term_2")).toBe(false)
  })
})

describe("closeTab", () => {
  test("ends the shells of a tab that the saved panel no longer lists", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({
      status: "closed",
      delayedTerminalIds: [],
    })
    expect(isRunning(world, "term_1")).toBe(false)
    expect(isRunning(world, "term_2")).toBe(false)
    expect(world.kv.data.has("tab:tab")).toBe(false)
  })

  test("leaves a tab that the saved panel still lists as it is", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    const layout = await openTwoPanes(tabs)
    elapseOpenGrace(world)
    world.listed.add("tab")
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    expect(isRunning(world, "term_1")).toBe(true)
    expect(await tabs.openTab(tab)).toMatchObject({ layout, startedTerminalId: null })
  })

  test("answers that a tab without a layout is not open", async () => {
    const { tabs } = startServer(createWorld())
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "not-open" })
  })

  test("keeps a reported close when the saved panel cannot be read", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    world.panelFailure = new Error("Could not reach the server")
    using warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Could not reach the server"))
    expect(isRunning(world, "term_1")).toBe(true)
    world.panelFailure = null
    await tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(false)
  })

  test("names the shells whose end is delayed, and ends them once their host is back", async () => {
    const world = createWorld()
    const server = startServer(world)
    await openTwoPanes(server.tabs)
    elapseOpenGrace(world)
    world.terminals.add("term_1", { status: "disconnected" })
    expect(await server.tabs.closeTab({ tabId: "tab" })).toEqual({
      status: "closed",
      delayedTerminalIds: ["term_1"],
    })
    expect(isRunning(world, "term_2")).toBe(false)
    world.terminals.add("term_1", { status: "running" })
    expect(await server.endRecorded()).toEqual([])
    expect(isRunning(world, "term_1")).toBe(false)
    expect(world.kv.data.get("ending")).toEqual([])
  })

  test("finishes a close reported during the opening grace without another window call", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    await tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(true)
    elapseOpenGrace(world)
    await tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(false)
    expect(world.kv.data.has("tab:tab")).toBe(false)
  })

  test("continues past an unreadable tab on startup and retries it on the next pass", async () => {
    const world = createWorld()
    const before = startServer(world)
    for (const tabId of ["unreadable", "readable"]) {
      await before.tabs.openTab({ ...tab, tabId })
      await before.tabs.closeTab({ tabId })
    }
    const after = startServer(world)
    elapseOpenGrace(world)
    const get = world.kv.get
    world.kv.get = async key => {
      if (key === "tab:unreadable") throw new Error("Read failed")
      return get(key)
    }
    using warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    await after.tabs.retryPendingCloses()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("unreadable"))
    expect(isRunning(world, "term_1")).toBe(true)
    expect(isRunning(world, "term_2")).toBe(false)
    world.kv.get = get
    await after.tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(false)
  })

  test("recovers a reported close after a restart and waits for the new server's grace", async () => {
    const world = createWorld()
    const before = startServer(world)
    await before.tabs.openTab(tab)
    await before.tabs.closeTab({ tabId: "tab" })
    world.now += 3_600_000
    const after = startServer(world)
    await after.tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(true)
    elapseOpenGrace(world)
    await after.tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(false)
  })

  test("forgets a close once the saved panel keeps listing the tab, even if a window checks again", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    await tabs.closeTab({ tabId: "tab" })
    world.listed.add("tab")
    world.now += 8 * 60_000
    await tabs.retryPendingCloses()
    world.listed.delete("tab")
    expect(await tabs.closeTab({ tabId: "tab", pendingOnly: true })).toEqual({
      status: "open",
      delayedTerminalIds: [],
    })
    await tabs.retryPendingCloses()
    expect(isRunning(world, "term_1")).toBe(true)
    expect(await tabs.closeTab({ tabId: "tab" })).toMatchObject({ status: "closed" })
  })

  test("reports shells delayed by a background close, including after the tab starts over", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    await tabs.closeTab({ tabId: "tab" })
    world.terminals.add("term_1", { status: "disconnected" })
    elapseOpenGrace(world)
    await tabs.retryPendingCloses()
    const check = { tabId: "tab", pendingOnly: true }
    expect(await tabs.closeTab(check)).toEqual({ status: "closed", delayedTerminalIds: ["term_1"] })
    await tabs.openTab(tab)
    expect(await tabs.closeTab(check)).toEqual({ status: "open", delayedTerminalIds: ["term_1"] })
    expect(isRunning(world, "term_2")).toBe(true)
  })

  test("keeps a tab that a window opened moments ago, whose panel bb may yet be saving", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    elapseOpenGrace(world)
    // The tab closes, and another window's word of that close is still on its way.
    await tabs.closeTab({ tabId: "tab" })
    // The user opens the tab again, which bb's saved panel does not list yet.
    await tabs.openTab(tab)
    world.now += 9999
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    expect(isRunning(world, "term_2")).toBe(true)
    // By the time the close repeats, bb has saved the panel.
    world.now += 1
    world.listed.add("tab")
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    expect(isRunning(world, "term_2")).toBe(true)
  })

  test("keeps a tab that a window showed again moments ago", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    elapseOpenGrace(world)
    await tabs.openTab(tab)
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    elapseOpenGrace(world)
    expect(await tabs.closeTab({ tabId: "tab" })).toMatchObject({ status: "closed" })
  })

  test("keeps a tab for moments after the server starts, when a window may have just opened it", async () => {
    const world = createWorld()
    await startServer(world).tabs.openTab(tab)
    world.now += 500
    const { tabs } = startServer(world)
    world.now += 9999
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({ status: "pending" })
    expect(isRunning(world, "term_1")).toBe(true)
    world.now += 1
    expect(await tabs.closeTab({ tabId: "tab" })).toMatchObject({ status: "closed" })
  })

  test("ends the shells of a tab whose layout the storage fails to forget", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    // After the close request and the shells are recorded and the two ended shells are forgotten, deleting the tab fails.
    world.kv.writesLeft = 4
    await expect(tabs.closeTab({ tabId: "tab" })).rejects.toThrow()
    expect(isRunning(world, "term_1")).toBe(false)
    expect(isRunning(world, "term_2")).toBe(false)

    world.kv.writesLeft = Infinity
    expect(await tabs.closeTab({ tabId: "tab" })).toEqual({
      status: "closed",
      delayedTerminalIds: [],
    })
  })
})

describe("a server that stops", () => {
  const split = {
    tabId: "tab",
    sourceTerminalId: "term_1",
    direction: "row" as const,
    cols: 40,
    rows: 24,
  }

  /** Lets `writes` more writes land, then makes the server's later ones fail, as those of a server that stopped. */
  const stopAfter = (world: ReturnType<typeof createWorld>, writes: number) => {
    world.kv.writesLeft = writes
  }

  /** Starts the server again over what the stopped one left. */
  function restart(world: ReturnType<typeof createWorld>) {
    world.kv.writesLeft = Infinity
    return startServer(world)
  }

  /** Lists the shells that the stored data records as ones to end. */
  const listEnding = (world: ReturnType<typeof createWorld>) =>
    ((world.kv.data.get("ending") ?? []) as { terminalId: string }[]).map(shell => shell.terminalId)

  test("before bb starts a recorded shell, forgets the record a minute later", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    stopAfter(world, 1)
    world.terminals.createFailure = new Error("The server stopped")
    await tabs.splitPane(split)
    expect([...world.kv.data.keys()]).toEqual(["tab:tab", "starting:term_2"])

    const server = restart(world)
    // bb may still be starting the shell.
    expect(await server.endRecorded()).toEqual(["term_2"])
    world.now += 60_000
    expect(await server.endRecorded()).toEqual([])
    expect(listEnding(world)).toEqual([])
  })

  test("after bb starts a shell and before its pane is saved, ends the shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    stopAfter(world, 1)
    await tabs.splitPane(split)
    expect(isRunning(world, "term_2")).toBe(true)

    const server = restart(world)
    await server.endRecorded()
    expect(isRunning(world, "term_2")).toBe(false)
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1"])
    expect(listEnding(world)).toEqual([])
  })

  test("after a new tab's shell starts and before the tab is saved, ends the shell and starts over", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    stopAfter(world, 1)
    await tabs.openTab(tab)
    expect(isRunning(world, "term_1")).toBe(true)

    const server = restart(world)
    await server.endRecorded()
    expect(isRunning(world, "term_1")).toBe(false)
    expect(await server.tabs.openTab(tab)).toMatchObject({ startedTerminalId: "term_2" })
  })

  test("after a pane is saved and before its shell's record goes, keeps the shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    stopAfter(world, 2)
    await tabs.splitPane(split)
    expect([...world.kv.data.keys()]).toEqual(["tab:tab", "starting:term_2"])

    const server = restart(world)
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1", "term_2"])
    await server.endRecorded()
    expect(isRunning(world, "term_2")).toBe(true)
    expect([...world.kv.data.keys()]).toEqual(["tab:tab"])
  })

  test("before recording a closed pane's shell, keeps the pane", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    stopAfter(world, 0)
    await expect(tabs.closePane({ tabId: "tab", terminalId: "term_2" })).rejects.toThrow()

    const server = restart(world)
    await server.endRecorded()
    expect(isRunning(world, "term_2")).toBe(true)
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1", "term_2"])
  })

  test("after recording a closed pane's shell and before ending it, drops the pane and ends the shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    stopAfter(world, 1)
    world.terminals.closeFailure = new Error("The server stopped")
    await tabs.closePane({ tabId: "tab", terminalId: "term_2" }).catch(() => undefined)
    expect(isRunning(world, "term_2")).toBe(true)

    world.terminals.closeFailure = null
    const server = restart(world)
    // A window shows the tab before the server gets to the shell.
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1"])
    await server.endRecorded()
    expect(isRunning(world, "term_2")).toBe(false)
  })

  test("after ending a closed pane's shell and before saving the layout, drops the pane", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    stopAfter(world, 2)
    await expect(tabs.closePane({ tabId: "tab", terminalId: "term_2" })).rejects.toThrow()
    expect(isRunning(world, "term_2")).toBe(false)

    const server = restart(world)
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1"])
  })

  test("after recording a closed tab's shells and before ending them, ends them all with no further call", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    stopAfter(world, 2)
    world.terminals.closeFailure = new Error("The server stopped")
    await tabs.closeTab({ tabId: "tab" }).catch(() => undefined)
    expect(listEnding(world)).toEqual(["term_1", "term_2"])
    expect(isRunning(world, "term_1")).toBe(true)

    world.terminals.closeFailure = null
    const server = restart(world)
    await server.endRecorded()
    expect(isRunning(world, "term_1")).toBe(false)
    expect(isRunning(world, "term_2")).toBe(false)
  })

  test("after recording a closed tab's shells and before ending them, opens the tab again with a fresh shell", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    stopAfter(world, 2)
    world.terminals.closeFailure = new Error("The server stopped")
    await tabs.closeTab({ tabId: "tab" }).catch(() => undefined)

    world.terminals.closeFailure = null
    const server = restart(world)
    // The shells of the closed tab are not shown again: they are to end.
    expect(await server.tabs.openTab(tab)).toMatchObject({
      layout: { root: { type: "leaf", terminalId: "term_3" } },
      startedTerminalId: "term_3",
    })
    await server.endRecorded()
    expect(isRunning(world, "term_1")).toBe(false)
    expect(isRunning(world, "term_2")).toBe(false)
    expect(isRunning(world, "term_3")).toBe(true)
  })

  test("after a closed tab's shells are delayed and its layout is forgotten, ends them", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await openTwoPanes(tabs)
    elapseOpenGrace(world)
    stopAfter(world, 3)
    world.terminals.closeFailure = new Error("Could not reach the host")
    await tabs.closeTab({ tabId: "tab" })
    expect([...world.kv.data.keys()]).toEqual(["ending"])
    expect(isRunning(world, "term_1")).toBe(true)

    world.terminals.closeFailure = null
    const server = restart(world)
    expect(await server.endRecorded()).toEqual([])
    expect(isRunning(world, "term_1")).toBe(false)
    expect(isRunning(world, "term_2")).toBe(false)
  })

  test("settles the shells left starting once its storage works again", async () => {
    const world = createWorld()
    const { tabs } = startServer(world)
    await tabs.openTab(tab)
    stopAfter(world, 1)
    await tabs.splitPane(split)

    const server = startServer(world)
    stopAfter(world, 0)
    await expect(server.tabs.openTab(tab)).rejects.toThrow()
    await expect(server.tabs.recover()).rejects.toThrow()
    expect(isRunning(world, "term_2")).toBe(true)

    world.kv.writesLeft = Infinity
    expect(listPanes(await server.tabs.openTab(tab))).toEqual(["term_1"])
    await server.endRecorded()
    expect(isRunning(world, "term_2")).toBe(false)
  })
})
