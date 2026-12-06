import { describe, expect, test } from "vitest"

import { createFakeBbError } from "../testing/fake-terminals"

import { isTabListed } from "./panel"

describe("isTabListed", () => {
  const tab = { threadId: "thr", tabId: "tab-1" }

  /** A saved tab of this plugin's terminal tab `tab-1`, with `changes`. */
  const toSavedTab = (changes: object = {}) => ({
    kind: "plugin-panel",
    pluginId: "terminal-plus",
    actionId: "terminal",
    paramsJson: JSON.stringify({ id: "tab-1" }),
    ...changes,
  })

  const isListed = (tabs: object[]) =>
    isTabListed({ get: async () => ({ tabs: tabs as never }) }, "terminal-plus", tab)

  test("finds the tab among the thread's saved tabs", async () => {
    expect(await isListed([{ kind: "git-diff" }, toSavedTab()])).toBe(true)
  })

  test.each([
    ["another plugin's tab", { pluginId: "other" }],
    ["another tab of the plugin", { actionId: "settings" }],
    ["another terminal tab", { paramsJson: JSON.stringify({ id: "tab-2" }) }],
    ["a tab without params", { paramsJson: null }],
    ["a tab whose params are not JSON", { paramsJson: "{" }],
    ["a tab of another kind", { kind: "plugin-fixed" }],
  ])("passes over %s", async (_, changes) => {
    expect(await isListed([toSavedTab(changes)])).toBe(false)
  })

  test("reads a thread that bb does not know as listing none", async () => {
    const panel = {
      get: async () => {
        throw createFakeBbError("thread_not_found")
      },
    }
    expect(await isTabListed(panel, "terminal-plus", tab)).toBe(false)
  })

  test("rejects when the panel cannot be read", async () => {
    const failure = new Error("Could not reach the server")
    const panel = {
      get: async () => {
        throw failure
      },
    }
    await expect(isTabListed(panel, "terminal-plus", tab)).rejects.toBe(failure)
  })
})
