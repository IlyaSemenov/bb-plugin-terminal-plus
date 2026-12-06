// Tells the server that the user closed a terminal tab, so that it ends the tab's shells, as closing a native terminal tab does.

import {
  experimental_useAppPanel,
  experimental_usePanelTabs,
  type ExperimentalThreadHeaderRowProps,
  useRpc,
} from "@get-bb/plugin-sdk/app"
import { useEffect, useRef } from "react"

import type { serverContract } from "../../contracts/server"
import { reportDelayedShells } from "../terminal/shell-notice"

import { createCloseDelivery } from "./close-delivery"
import { type CloseTracker, createCloseTracker } from "./close-tracker"
import { forgetClosedTab } from "./layout-cache"
import { listTerminalTabs } from "./panel"

/** This window's delivery of closes, which outlives the watcher of the thread whose tab closed. */
const closeDelivery = createCloseDelivery({
  // Read on each use, inside the delivery's handling of a storage that fails, rather than as this module loads.
  storage: {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key),
    key: index => localStorage.key(index),
    get length() {
      return localStorage.length
    },
  },
  onClosed: forgetClosedTab,
  onDelayed: reportDelayedShells,
})

/**
 * Connects this window's delivery of closes to the server for as long as this copy of the app is loaded, and renders nothing.
 * It mounts apart from any thread, so that a close goes on being delivered after the user leaves its thread, and one that a reload of the window interrupted is delivered when the window loads.
 */
export function TabCloseDelivery() {
  const rpc = useRpc<typeof serverContract>()
  // bb's handle is read through a ref, so that a new handle does not restart the deliveries under way.
  const rpcRef = useRef(rpc)
  rpcRef.current = rpc
  useEffect(() => {
    closeDelivery.connect((tabId, pendingOnly) =>
      rpcRef.current.call("closeTab", { tabId, pendingOnly }),
    )
    return () => closeDelivery.disconnect()
  }, [])
  return null
}

/**
 * Watches the side panel of a thread from its header, where it mounts once per visible thread and takes no space.
 * A tab counts as closed only when it disappears while the watcher stays on the same thread, so that leaving the thread or loading its panel never closes it.
 */
export function TabCloseWatcher({ threadId }: ExperimentalThreadHeaderRowProps) {
  return <ThreadTabCloseWatcher key={threadId} />
}

function ThreadTabCloseWatcher() {
  const panel = experimental_useAppPanel()
  const panelTabs = experimental_usePanelTabs()
  const tracker = useRef<CloseTracker | null>(null)
  // bb's handle is read through a ref, so that a new handle does not recreate the tracker and cancel the graces under way.
  const panelRef = useRef(panel)
  panelRef.current = panel

  // Leaving the thread is not closing its tabs: disposing the tracker cancels the graces under way.
  useEffect(() => {
    const created = createCloseTracker({
      // Not panelTabs: right after a switch of threads it may still list the previous thread's tabs, which getTabs no longer does.
      listOpenTabIds: () => listTerminalTabs(panelRef.current.getTabs()).map(({ tabId }) => tabId),
      onClosed: tabId => closeDelivery.add(tabId),
    })
    tracker.current = created
    return () => {
      created.dispose()
      tracker.current = null
    }
  }, [])

  // panelTabs only signals a change.
  useEffect(() => {
    tracker.current?.update()
  }, [panelTabs])

  return null
}
