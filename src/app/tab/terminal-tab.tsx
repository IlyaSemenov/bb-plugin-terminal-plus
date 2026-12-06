// A terminal tab of a thread's side panel: split panes whose layout and shells the server owns.

import {
  experimental_useAppPanel,
  experimental_useTabVisible,
  type ExperimentalThreadTabProps,
  type JsonValue,
  useRpc,
} from "@get-bb/plugin-sdk/app"
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { haveSameStructure, type Layout, listTerminalIds } from "../../contracts/layout"
import type { serverContract } from "../../contracts/server"
import { parseTabId } from "../../contracts/tab"
import { toErrorMessage } from "../error-message"
import type { PaneCommand } from "../split/keys"
import { findNeighbor, type PaneRect } from "../split/neighbor"
import { type PaneContext, PaneTree, StatusBadge } from "../split/panes"
import { setRatio } from "../split/tree"
import { findLiveTerminal } from "../terminal/live-terminal"
import { markNewTerminal } from "../terminal/new-terminals"
import { reportDelayedShells } from "../terminal/shell-notice"

import {
  keepsFocusRequest,
  onTabFocusRequest,
  rememberFocusedTab,
  takeTabFocusRequest,
} from "./focus"
import {
  cacheLayout,
  getCachedLayout,
  getSaveWarning,
  isUnsaved,
  markUnsaved,
  markViewOpened,
  onSaveWarning,
  setSaveWarning,
} from "./layout-cache"
import { createLayoutSaving } from "./layout-saving"
import { createPaneCloser, createPanelClose } from "./pane-close"
import { listTerminalTabs, TAB_ATTRIBUTE } from "./panel"
import { queueTabCall } from "./tab-calls"
import { clearTabErrors, getTabErrors, onTabErrors, updateTabError } from "./tab-errors"

/** A terminal tab of a thread, whose shells run in the thread's workspace. */
export function ThreadTerminalTab({
  threadId,
  environment,
  params,
}: ExperimentalThreadTabProps & { params: JsonValue | null }) {
  const tabId = parseTabId(params)
  if (tabId === null)
    return <Message>This terminal tab could not be restored. Open a new terminal tab.</Message>
  return (
    <TerminalTab
      key={tabId}
      tabId={tabId}
      threadId={threadId}
      environmentId={environment?.id ?? null}
    />
  )
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
      {children}
    </div>
  )
}

/** A tab's split panes, which show the layout that the server answers. */
function TerminalTab({
  tabId,
  threadId,
  environmentId,
}: {
  tabId: string
  threadId: string
  /** The thread's environment, where the tab's first shell starts; null for a thread without a workspace. */
  environmentId: string | null
}) {
  const rpc = useRpc<typeof serverContract>()
  // bb's handles are read through refs, so that a new handle does not open the tab again.
  const rpcRef = useRef(rpc)
  rpcRef.current = rpc
  const panel = experimental_useAppPanel()
  const panelRef = useRef(panel)
  panelRef.current = panel
  const visible = experimental_useTabVisible()
  const [layout, setLayout] = useState(() => getCachedLayout(tabId))
  const errors = useSyncExternalStore(
    useCallback(notify => onTabErrors(tabId, notify), [tabId]),
    () => getTabErrors(tabId),
  )
  const saveWarning = useSyncExternalStore(
    useCallback(notify => onSaveWarning(tabId, notify), [tabId]),
    () => getSaveWarning(tabId),
  )
  /** Bumped to open the tab again: after its opening failed, or to read its layout again. */
  const [openAttempt, setOpenAttempt] = useState(0)
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const paneElements = useRef(new Map<string, HTMLElement>())
  const isFocusInPanes = () =>
    [...paneElements.current.values()].some(element => element.contains(document.activeElement))
  const creating = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTabErrors(tabId, error => error.source !== "close")
    }
  }, [tabId])
  // Bumped to focus the focused pane after the render that mounts it.
  const [focusTick, setFocusTick] = useState(0)
  const wantsFocus = useRef(false)
  const requestFocus = useCallback(() => {
    wantsFocus.current = true
    setFocusTick(tick => tick + 1)
  }, [])

  useEffect(
    () => onTabFocusRequest(tabId, () => takeTabFocusRequest(tabId) && requestFocus()),
    [tabId, requestFocus],
  )
  useEffect(() => {
    if (takeTabFocusRequest(tabId)) requestFocus()
  }, [tabId, requestFocus])
  // Runs after the panes' layout effects, so a pane mounted by this render is attached already; a hidden tab focuses once it shows.
  useEffect(() => {
    if (!wantsFocus.current || !visible || layout === undefined) return
    wantsFocus.current = false
    findLiveTerminal(layout.focusedTerminalId)?.focus()
  }, [focusTick, visible, layout])
  // While the tab opens, a click decides whether its pane takes the focus once it opens, which it does after a click into the tab, and a key press that `keepsFocusRequest` rejects, such as Tab or typing into the composer, cancels it.
  const isOpening = layout === undefined
  const openingArea = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isOpening) return
    const updateFocusRequest = (event: PointerEvent) => {
      wantsFocus.current = openingArea.current?.contains(event.target as Node) ?? false
    }
    const cancelFocusRequest = (event: KeyboardEvent) => {
      const focused = document.activeElement
      if (!keepsFocusRequest(event, focused !== null && focused !== document.body))
        wantsFocus.current = false
    }
    document.addEventListener("pointerdown", updateFocusRequest, true)
    document.addEventListener("keydown", cancelFocusRequest, true)
    return () => {
      document.removeEventListener("pointerdown", updateFocusRequest, true)
      document.removeEventListener("keydown", cancelFocusRequest, true)
    }
  }, [isOpening])

  /** Shows a layout without saving it, such as one that the server answers or while a divider is dragged; null shows none. */
  const show = useCallback(
    (next: Layout | null) => {
      layoutRef.current = next ?? undefined
      cacheLayout(tabId, next)
      setLayout(next ?? undefined)
    },
    [tabId],
  )

  /**
   * Takes a layout that the server answers, in place of the one shown and of any change of it that is yet to be saved.
   * A view that unmounted meanwhile only keeps it for the tab's next view.
   */
  const adopt = useCallback(
    (next: Layout) => {
      markUnsaved(tabId, false)
      if (!mounted.current) return cacheLayout(tabId, next)
      show(next)
    },
    [show, tabId],
  )

  /** Drops the layout shown and opens the tab again, as when the server has none of it any more. */
  const reopen = useCallback(() => {
    if (!mounted.current) return cacheLayout(tabId, null)
    show(null)
    setOpenAttempt(attempt => attempt + 1)
  }, [show, tabId])

  const { commit, saveUnsaved } = useMemo(
    () =>
      createLayoutSaving({
        tabId,
        save: next => rpcRef.current.call("saveLayout", { tabId, layout: next }),
        show,
        adopt,
        reopen,
      }),
    [adopt, reopen, show, tabId],
  )

  /** Whether the server has answered this view's opening of the tab: until then, the layout shown is this window's copy, whose shells may have ended with a tab that closed since. */
  const opened = useRef(false)

  const getPanelKey = useCallback(
    () =>
      mounted.current
        ? listTerminalTabs(panelRef.current.getTabs()).find(entry => entry.tabId === tabId)?.tab.key
        : undefined,
    [tabId],
  )
  const panelClose = useMemo(
    () => createPanelClose(tabId, getPanelKey, key => panelRef.current.closeTab(key)),
    [tabId, getPanelKey],
  )
  const finishClose = useCallback(
    (key?: string) => {
      if (mounted.current) show(null)
      else cacheLayout(tabId, null)
      if (!panelClose.finish(key) && mounted.current)
        updateTabError(tabId, {
          source: "open",
          message: "Could not close the empty terminal tab.",
        })
    },
    [panelClose, show, tabId],
  )

  const removePane = useMemo(
    () =>
      createPaneCloser(
        tabId,
        saveUnsaved,
        terminalId => rpcRef.current.call("closePane", { tabId, terminalId }),
        () => opened.current,
      ),
    [tabId, saveUnsaved],
  )

  /**
   * Asks the server to remove a pane and end its shell; the last pane takes the tab with it.
   * A socket notification from a cached pane waits for this view to open the tab.
   */
  const closePane = useCallback(
    async (terminalId: string, source: "user" | "socket") => {
      const key = getPanelKey()
      await removePane(terminalId, key, source, answer => {
        if (answer.status !== "closed" && answer.delayed) reportDelayedShells([terminalId])
        if (answer.status !== "open") return finishClose(key)
        // Collapsing a split can remount the pane that has the keyboard, which loses it, so the tab takes it back only when it had it.
        const hadFocus = isFocusInPanes()
        adopt(answer.layout)
        if (hadFocus && mounted.current) requestFocus()
      })
    },
    [adopt, finishClose, getPanelKey, removePane, requestFocus],
  )

  // Open the tab on every mount: a layout that this window has shown before draws at once, and the server's answer replaces it, unless it holds a change of this window that is yet to be saved and has the server's panes.
  useEffect(() => {
    let cancelled = false
    opened.current = false
    queueTabCall(tabId, async () =>
      // An opening that waited for earlier calls until its view was gone is not made: its tab may be closed by now.
      cancelled
        ? null
        : rpcRef.current.call("openTab", {
            tabId,
            threadId,
            environmentId,
            existingOnly: panelClose.isPending(),
          }),
    ).then(
      answer => {
        if (cancelled || answer === null) return
        if (answer.status === "closed") return finishClose()
        if (answer.status !== "open") {
          // A failed opening cannot replace a local edit that still needs saving.
          if (!isUnsaved(tabId)) show(null)
          updateTabError(tabId, {
            message:
              answer.status === "no-workspace"
                ? "This thread has no workspace to open a terminal in."
                : `Could not open this terminal tab: ${answer.message}`,
            source: "open",
          })
          return
        }
        panelClose.clear()
        opened.current = true
        markViewOpened(tabId, true)
        updateTabError(tabId, { source: "open" })
        if (answer.startedTerminalId !== null) markNewTerminal(answer.startedTerminalId)
        const current = layoutRef.current
        if (
          current !== undefined &&
          isUnsaved(tabId) &&
          haveSameStructure(current.root, answer.layout.root)
        )
          // A change whose save failed, or is still under way, is saved again rather than lost.
          commit(current)
        else adopt(answer.layout)
        // A pane that this window's copy showed may have reported its shell's end before this answer.
        for (const terminalId of listTerminalIds(answer.layout.root))
          if (findLiveTerminal(terminalId)?.state === "ended") void closePane(terminalId, "socket")
      },
      (cause: unknown) =>
        !cancelled && updateTabError(tabId, { message: toErrorMessage(cause), source: "open" }),
    )
    return () => {
      cancelled = true
      markViewOpened(tabId, false)
    }
  }, [
    tabId,
    threadId,
    environmentId,
    openAttempt,
    adopt,
    closePane,
    commit,
    finishClose,
    panelClose,
    show,
  ])

  const markFocusedPane = useCallback(
    (terminalId: string) => {
      rememberFocusedTab(threadId, tabId)
      const current = layoutRef.current
      if (current === undefined || current.focusedTerminalId === terminalId) return
      commit({ ...current, focusedTerminalId: terminalId })
    },
    [commit, threadId, tabId],
  )

  const runCommand = useCallback(
    async (terminalId: string, command: PaneCommand) => {
      if (layoutRef.current === undefined) return
      if (command.kind === "focus") {
        const rects = [...paneElements.current].map(([id, element]): PaneRect => {
          const { left, top, right, bottom } = element.getBoundingClientRect()
          return { terminalId: id, left, top, right, bottom }
        })
        const from = rects.find(rect => rect.terminalId === terminalId)
        const target = from && findNeighbor(rects, from, command.direction)
        if (target) {
          markFocusedPane(target)
          requestFocus()
        }
        return
      }
      if (command.kind === "close") return closePane(terminalId, "user")
      if (creating.current) return
      creating.current = true
      const fail = (message: string) => {
        if (mounted.current) updateTabError(tabId, { message, source: "command" })
      }
      try {
        const size = findLiveTerminal(terminalId)?.size ?? { cols: 80, rows: 24 }
        // The new pane takes half of the focused one, whose size is within bb's limits; fitting corrects the estimate once it is drawn.
        const newSize =
          command.direction === "row"
            ? { cols: Math.max(2, Math.floor(size.cols / 2)), rows: size.rows }
            : { cols: size.cols, rows: Math.max(1, Math.floor(size.rows / 2)) }
        const answer = await queueTabCall(tabId, async () => {
          await saveUnsaved()
          return rpcRef.current.call("splitPane", {
            tabId,
            sourceTerminalId: terminalId,
            direction: command.direction,
            ...newSize,
          })
        })
        if (answer.status === "failed") return fail(`Could not split the pane: ${answer.message}`)
        // The server has no layout of the tab any more, so the tab starts over.
        if (answer.status === "closed") return reopen()
        if (answer.status === "too-deep") return fail("This pane has reached the split limit.")
        if (mounted.current) updateTabError(tabId, { source: "command" })
        if (answer.status === "source-gone") return adopt(answer.layout)
        markNewTerminal(answer.terminalId)
        // The new pane takes the keyboard only from the pane split, which the user may have left for another pane or the composer while the shell started.
        const follow =
          mounted.current &&
          (paneElements.current.get(terminalId)?.contains(document.activeElement) ?? false)
        const focused = layoutRef.current?.focusedTerminalId
        if (follow) {
          adopt(answer.layout)
          requestFocus()
        } else if (
          mounted.current &&
          focused !== undefined &&
          listTerminalIds(answer.layout.root).includes(focused)
        )
          // The server focuses the new pane, so the pane that the user moved to is saved as the focused one.
          commit({ ...answer.layout, focusedTerminalId: focused })
        else adopt(answer.layout)
      } catch (cause) {
        fail(`Could not confirm the split: ${toErrorMessage(cause)}`)
        // The shell may have started all the same, so the tab reads its layout again.
        setOpenAttempt(attempt => attempt + 1)
      } finally {
        creating.current = false
      }
    },
    [adopt, closePane, commit, markFocusedPane, reopen, requestFocus, saveUnsaved, tabId],
  )

  const error = errors.find(
    failure =>
      failure.source !== "close" ||
      (layout !== undefined && listTerminalIds(layout.root).includes(failure.terminalId)),
  )
  if (error !== undefined && layout === undefined)
    return (
      <Message>
        <div className="flex flex-col items-center gap-2">
          <span role="alert">{error.message}</span>
          <button
            type="button"
            className="hover:underline"
            onClick={() => {
              updateTabError(tabId, { ...error, message: undefined })
              setOpenAttempt(attempt => attempt + 1)
              requestFocus()
            }}
          >
            Retry
          </button>
        </div>
      </Message>
    )
  if (layout === undefined)
    return (
      <div ref={openingArea} className="relative h-full w-full">
        <StatusBadge>Connecting…</StatusBadge>
      </div>
    )

  const alert =
    error ?? (saveWarning === null ? null : { source: "save" as const, message: saveWarning })
  const context: PaneContext = {
    focusedTerminalId: layout.focusedTerminalId,
    multiple: layout.root.type === "split",
    paneElements: paneElements.current,
    onFocus: markFocusedPane,
    onCommand: (terminalId, command) => void runCommand(terminalId, command),
    onEnded: terminalId => void closePane(terminalId, "socket"),
    onRatio: (path, ratio, done) => {
      const current = layoutRef.current
      if (current === undefined) return
      const next = { ...current, root: setRatio(current.root, path, ratio) }
      if (done) commit(next)
      else show(next)
    },
  }
  return (
    <div
      {...{ [TAB_ATTRIBUTE]: tabId }}
      className="relative flex h-full w-full min-h-0 min-w-0"
      style={{ background: "var(--sidebar)" }}
    >
      <PaneTree node={layout.root} path={[]} context={context} />
      {alert !== null && (
        <div className="absolute right-2 bottom-2 left-2 z-30 flex items-center gap-2 rounded bg-muted px-2 py-1 text-xs">
          <span role="alert" className="min-w-0 flex-1 text-destructive">
            {alert.message}
          </span>
          {alert.source !== "command" && (
            <button
              type="button"
              className="shrink-0 text-muted-foreground hover:underline"
              onClick={() => {
                // The warning stays until the retry succeeds.
                if (alert.source === "open") setOpenAttempt(attempt => attempt + 1)
                else if (alert.source === "close") void closePane(alert.terminalId, "user")
                else if (layoutRef.current !== undefined) commit(layoutRef.current)
                requestFocus()
              }}
            >
              Retry
            </button>
          )}
          <button
            type="button"
            className="shrink-0 text-muted-foreground hover:underline"
            onClick={() => {
              if (alert.source === "save") setSaveWarning(tabId, null)
              else updateTabError(tabId, { ...alert, message: undefined })
              requestFocus()
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}
