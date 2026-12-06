import { expect, test } from "vitest"

import { createFakeKv } from "../testing/fake-kv"

import { createShellRecords } from "./records"

/** Creates the records over a clock that a test moves. */
function createRecords() {
  const clock = { now: 1000 }
  const kv = createFakeKv()
  return { clock, kv, records: createShellRecords(kv, () => clock.now) }
}

test("lists the shells of panes recorded as ones to end, until they are forgotten", async () => {
  const { records } = createRecords()
  const shells = await records.markEnding(["term_1", "term_2"])
  expect(shells).toEqual([
    { terminalId: "term_1", since: 1000, created: true },
    { terminalId: "term_2", since: 1000, created: true },
  ])
  expect(await records.listEnding()).toEqual(shells)
  await records.forgetEnding("term_1")
  expect(await records.listEnding()).toEqual([shells[1]])
})

test("records the shells of a closed tab in one write", async () => {
  const { kv, records } = createRecords()
  kv.writesLeft = 1
  await records.markEnding(["term_1", "term_2", "term_3"])
  expect(await records.listEnding()).toHaveLength(3)
})

test("keeps concurrent additions and removals of shells to end", async () => {
  const { records } = createRecords()
  await records.markEnding(["term_1"])
  await Promise.all([
    records.markEnding(["term_2"]),
    records.forgetEnding("term_1"),
    records.markEnding(["term_3"]),
  ])
  expect((await records.listEnding()).map(shell => shell.terminalId)).toEqual(["term_2", "term_3"])
})

test("keeps the earlier record of a shell recorded twice", async () => {
  const { clock, records } = createRecords()
  await records.markEnding(["term_1"])
  clock.now = 5000
  await records.markEnding(["term_1"])
  expect(await records.listEnding()).toEqual([{ terminalId: "term_1", since: 1000, created: true }])
})

test("lists a starting shell with its tab until it is forgotten", async () => {
  const { records } = createRecords()
  await records.markStarting("term_1", "tab-a")
  await records.markStarting("term_2", "tab-b")
  expect(await records.listStarting()).toEqual([
    { terminalId: "term_1", tabId: "tab-a", since: 1000 },
    { terminalId: "term_2", tabId: "tab-b", since: 1000 },
  ])
  await records.forgetStarting("term_1")
  expect((await records.listStarting()).map(shell => shell.terminalId)).toEqual(["term_2"])
  expect(await records.listEnding()).toEqual([])
})

test("records an abandoned starting shell as one to end since its start", async () => {
  const { clock, records } = createRecords()
  await records.markStarting("term_1", "tab")
  await records.markStarting("term_2", "tab")
  clock.now = 5000
  await records.abandonStarting("term_1", true)
  await records.abandonStarting("term_2", false)
  expect(await records.listStarting()).toEqual([])
  expect(await records.listEnding()).toEqual([
    { terminalId: "term_1", since: 1000, created: true },
    { terminalId: "term_2", since: 1000, created: false },
  ])
})
