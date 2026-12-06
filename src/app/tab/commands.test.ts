import type { ExperimentalPanelController } from "@get-bb/plugin-sdk/app"
import { afterEach, expect, test, vi } from "vitest"

import { parseTabId } from "../../contracts/tab"

import { openNewTerminalTab } from "./commands"

// bb's build defines the plugin's ID, which the panel's module reads as it loads.
vi.hoisted(() => {
  ;(globalThis as { __BB_PLUGIN_ID__?: string }).__BB_PLUGIN_ID__ = "terminal-plus"
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test("opens a tab with an ID of its own on a page that has no `crypto.randomUUID`", () => {
  // A page outside a secure context, as one that bb serves over plain HTTP, has `getRandomValues` alone.
  let fill = 0x11
  vi.stubGlobal("crypto", {
    getRandomValues(bytes: Uint8Array) {
      bytes.fill(fill)
      fill += 0x11
      return bytes
    },
  })
  const opened: { params?: unknown }[] = []
  const panel = {
    getTabs: () => ({ tabs: [] }),
    openTab: (tab: { params?: unknown }) => opened.push(tab) > 0,
  } as unknown as ExperimentalPanelController
  openNewTerminalTab(panel)
  openNewTerminalTab(panel)
  expect(opened.map(tab => parseTabId(tab.params))).toEqual(["11".repeat(16), "22".repeat(16)])
})
