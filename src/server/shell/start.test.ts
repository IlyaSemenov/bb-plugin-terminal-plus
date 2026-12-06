import { describe, expect, test, vi } from "vitest"

import { createFakeKv } from "../testing/fake-kv"
import { createFakeTerminals } from "../testing/fake-terminals"

import { createShellRecords } from "./records"
import { createTerminalId, startShell } from "./start"

describe("startShell", () => {
  const args = { tabId: "tab", environmentId: "env", cols: 120, rows: 30 }

  /** Creates what a start needs, with terminal IDs `term_1`, `term_2`, and so on. */
  function createFixture() {
    const kv = createFakeKv()
    const terminals = createFakeTerminals()
    const records = createShellRecords(kv, () => 1000)
    const fixture = {
      kv,
      terminals,
      records,
      abandoned: 0,
      options: {
        terminals,
        records,
        createTerminalId: () => `term_${(nextId += 1)}`,
        onAbandoned: () => void (fixture.abandoned += 1),
      },
    }
    let nextId = 0
    return fixture
  }

  test("starts a shell in the environment and hands its ID to the pane's save", async () => {
    const { kv, terminals, records, options } = createFixture()
    const recordedAtSave: string[][] = []
    const terminalId = await startShell(options, args, async started => {
      recordedAtSave.push([started, ...kv.data.keys()])
    })
    expect(terminalId).toBe("term_1")
    expect(terminals.created).toEqual([{ id: "term_1", environmentId: "env", cols: 120, rows: 30 }])
    expect(await records.listStarting()).toEqual([])
    // The shell is recorded until its pane is saved.
    expect(recordedAtSave).toEqual([["term_1", "starting:term_1"]])
    expect([...kv.data.keys()]).toEqual([])
    expect(await records.listEnding()).toEqual([])
  })

  test("records the shell before bb is asked to start it", async () => {
    const { kv, terminals, options } = createFixture()
    const create = terminals.create
    let recordedAtCreate: string[] = []
    terminals.create = async createArgs => {
      recordedAtCreate = [...kv.data.keys()]
      return create(createArgs)
    }
    await startShell(options, args, async () => undefined)
    expect(recordedAtCreate).toEqual(["starting:term_1"])
    expect(kv.data.size).toBe(0)
  })

  test("tries another ID when bb has a terminal under one, which it leaves alone", async () => {
    const fixture = createFixture()
    const { kv, terminals, options } = fixture
    terminals.add("term_1")
    expect(await startShell(options, args, async () => undefined)).toBe("term_2")
    expect(terminals.calls).toEqual(["create term_1", "create term_2"])
    expect(terminals.sessions.get("term_1")).toMatchObject({ status: "running" })
    expect([...kv.data.keys()]).toEqual([])
    expect(fixture.abandoned).toBe(0)
  })

  test("passes bb's failure on after three IDs that bb already has", async () => {
    const { kv, terminals, options } = createFixture()
    for (const terminalId of ["term_1", "term_2", "term_3"]) terminals.add(terminalId)
    await expect(startShell(options, args, async () => undefined)).rejects.toMatchObject({
      code: "terminal_id_conflict",
    })
    expect(terminals.calls).toEqual(["create term_1", "create term_2", "create term_3"])
    expect([...kv.data.keys()]).toEqual([])
  })

  test("records a shell whose start bb failed as one to end, since bb may have started it", async () => {
    const fixture = createFixture()
    const { terminals, records, options } = fixture
    terminals.createFailure = new Error("Could not reach the server")
    let adopted = false
    await expect(startShell(options, args, async () => void (adopted = true))).rejects.toBe(
      terminals.createFailure,
    )
    expect(adopted).toBe(false)
    expect(await records.listEnding()).toEqual([
      { terminalId: "term_1", since: 1000, created: false },
    ])
    expect(fixture.abandoned).toBe(1)
  })

  test("records a shell whose pane fails to save as one to end", async () => {
    const fixture = createFixture()
    const { records, options } = fixture
    const failure = new Error("Could not save")
    await expect(
      startShell(options, args, async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
    expect(await records.listEnding()).toEqual([
      { terminalId: "term_1", since: 1000, created: true },
    ])
    expect(fixture.abandoned).toBe(1)
  })

  test("starts the shell of a saved pane whose record the storage fails to forget", async () => {
    const { kv, records, options } = createFixture()
    // The record's write lands, and its removal does not.
    kv.writesLeft = 1
    expect(await startShell(options, args, async () => undefined)).toBe("term_1")
    expect((await records.listStarting()).map(shell => shell.terminalId)).toEqual(["term_1"])
    expect(await records.listEnding()).toEqual([])
  })
})

describe("createTerminalId", () => {
  test("creates an ID of the only form that bb accepts from any bytes", () => {
    // Every value of a byte, 10 a call, rather than the bytes that a run happens to draw.
    const bytes = Array.from({ length: 260 }, (_, index) => index % 256)
    const random = vi.spyOn(crypto, "getRandomValues").mockImplementation(array => {
      ;(array as Uint8Array).set(bytes.splice(0, 10))
      return array
    })
    const ids = Array.from({ length: 26 }, createTerminalId)
    random.mockRestore()
    for (const id of ids) expect(id).toMatch(/^term_[23456789abcdefghijkmnpqrstuvwxyz]{10}$/)
    // bb's alphabet has 32 characters, and the bytes reach each of them.
    expect(new Set(ids.map(id => id.slice("term_".length)).join("")).size).toBe(32)
  })
})
