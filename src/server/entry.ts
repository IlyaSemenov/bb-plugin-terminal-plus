// The bb server entry of Terminal Plus: defines its settings, owns each terminal tab's layout and shells, and ends the shells of closed panes and tabs.

import type { BbPluginApi } from "@get-bb/plugin-sdk"

import { serverContract } from "../contracts/server"
import { settingDescriptors } from "../contracts/settings"

import type { ShellsBackend } from "./shell/backend"
import { createShellEnding } from "./shell/ending"
import { createShellRecords } from "./shell/records"
import { createTerminalId } from "./shell/start"
import { isTabListed } from "./tab/panel"
import { createTabStore } from "./tab/store"
import { createTabs } from "./tab/tabs"

/** The bb server factory of Terminal Plus. */
export default function plugin(bb: BbPluginApi) {
  bb.settings.define(settingDescriptors)
  const records = createShellRecords(bb.storage.kv, Date.now)
  // The SDK is read on each call rather than here: bb may bind it only after this factory returns.
  const terminals: ShellsBackend = {
    create: args => bb.sdk.terminals.create(args),
    get: args => bb.sdk.terminals.get(args),
    close: args => bb.sdk.terminals.close(args),
  }
  const ending = createShellEnding({ terminals, records, now: Date.now })
  const tabs = createTabs({
    store: createTabStore(bb.storage.kv),
    terminals,
    records,
    ending,
    isTabListed: tab =>
      isTabListed({ get: args => bb.sdk.threads.tabs.get(args) }, bb.pluginId, tab),
    createTerminalId,
    now: Date.now,
  })

  bb.rpc.register(serverContract, {
    openTab: input => tabs.openTab(input),
    saveLayout: input => tabs.saveLayout(input),
    splitPane: input => tabs.splitPane(input),
    closePane: input => tabs.closePane(input),
    closeTab: input => tabs.closeTab(input),
  })
  bb.background.schedule("pending-tab-closes", "* * * * *", tabs.retryPendingCloses)
  bb.background.service("shell-ending", {
    // A recovery that fails rejects the start, and bb starts the service again.
    async start(signal) {
      await tabs.recover()
      await ending.run(signal)
    },
  })
}
