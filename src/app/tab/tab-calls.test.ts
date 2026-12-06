import { expect, test } from "vitest"

import { queueTabCall } from "./tab-calls"

test("makes a tab's calls one after another, in the order they were made", async () => {
  const events: string[] = []
  let answerFirst!: () => void
  const first = queueTabCall("tab", async () => {
    events.push("first starts")
    await new Promise<void>(resolve => (answerFirst = resolve))
    events.push("first ends")
    return 1
  })
  const second = queueTabCall("tab", async () => {
    events.push("second starts")
    return 2
  })
  const other = queueTabCall("other", async () => void events.push("other tab starts"))
  await other
  expect(events).toEqual(["first starts", "other tab starts"])
  answerFirst()
  expect(await Promise.all([first, second])).toEqual([1, 2])
  expect(events).toEqual(["first starts", "other tab starts", "first ends", "second starts"])
})

test("runs the next call after one that rejects", async () => {
  const failure = new Error("Could not reach the server")
  const failed = queueTabCall("tab", async () => {
    throw failure
  })
  const next = queueTabCall("tab", async () => "answered")
  await expect(failed).rejects.toBe(failure)
  expect(await next).toBe("answered")
})
