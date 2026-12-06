import { expect, test } from "vitest"

import { createFakeKv } from "../testing/fake-kv"

import { createTabStore, type TabRecord } from "./store"

const record: TabRecord = {
  threadId: "thr",
  environmentId: "env",
  layout: { root: { type: "leaf", terminalId: "term_1" }, focusedTerminalId: "term_1" },
}

test("reads the record that it wrote, and none once it is deleted", async () => {
  const store = createTabStore(createFakeKv())
  expect(await store.read("tab")).toBeNull()
  await store.write("tab", record)
  expect(await store.read("tab")).toEqual(record)
  expect(await store.read("other")).toBeNull()
  await store.delete("tab")
  expect(await store.read("tab")).toBeNull()
})

test("reads a record of another shape as none", async () => {
  const kv = createFakeKv()
  const store = createTabStore(kv)
  await kv.set("tab:tab", { ...record, layout: { ...record.layout, focusedTerminalId: "term_2" } })
  expect(await store.read("tab")).toBeNull()
})
