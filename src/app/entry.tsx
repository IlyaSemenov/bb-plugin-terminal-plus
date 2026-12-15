// The bb frontend entry of Terminal Plus: registers the terminal tab of threads, the commands that open and toggle it, and what lives as long as the window: its terminals and its delivery of closed tabs.

import { definePluginApp } from "@get-bb/plugin-sdk/app"

import { TabCloseDelivery, TabCloseWatcher } from "./tab/close-watcher"
import { isOnThread, openNewTerminalTab, toggleTerminal } from "./tab/commands"
import { terminalTabRef } from "./tab/panel"
import { ThreadTerminalTab } from "./tab/terminal-tab"
import { TerminalsLifetime } from "./terminal/lifetime"

export default definePluginApp(app => {
  app.slots.experimental_tab({
    ...terminalTabRef,
    title: "Terminal Plus",
    icon: "Terminal",
    layout: "flush",
    component: ThreadTerminalTab,
    run: ({ panel }) => openNewTerminalTab(panel),
  })
  app.slots.experimental_threadHeaderRow({ id: "tab-close-watcher", component: TabCloseWatcher })
  app.slots.experimental_appOverlay({ id: "lifetime", component: TerminalsLifetime })
  app.slots.experimental_appOverlay({ id: "close-delivery", component: TabCloseDelivery })

  app.commands.register({
    id: "toggle",
    title: "Toggle terminal",
    isAvailable: isOnThread,
    // Ctrl, not Cmd, on macOS too, as in VS Code: bb takes ⌘T and ⌘⇧T for its panel tabs.
    defaultShortcut: { key: "`", control: true },
    run: toggleTerminal,
  })
  app.commands.register({
    id: "new",
    title: "New terminal",
    isAvailable: isOnThread,
    defaultShortcut: { key: "`", control: true, shift: true },
    run: ({ panel }) => openNewTerminalTab(panel),
  })
})
