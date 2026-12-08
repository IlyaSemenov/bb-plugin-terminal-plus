// The split panes of a terminal tab: the tree of panes and its draggable dividers.

import { useSdk } from "@get-bb/plugin-sdk/app"
import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { PaneNode, PaneSplit } from "../../contracts/layout"
import { getLiveTerminal, type LiveTerminal } from "../terminal/live-terminal"

import { type PaneCommand, toPaneCommand } from "./keys"
import { createMiddleSnap } from "./snap"
import type { SplitPath } from "./tree"

/** What every pane of a tab shares. */
export interface PaneContext {
  focusedTerminalId: string
  /** Whether there is more than one pane, when the others are dimmed. */
  multiple: boolean
  paneElements: Map<string, HTMLElement>
  onFocus(terminalId: string): void
  onCommand(terminalId: string, command: PaneCommand): void
  onEnded(terminalId: string): void
  onRatio(path: SplitPath, ratio: number, done: boolean): void
}

/** The panes of a layout tree. */
export function PaneTree({
  node,
  path,
  context,
}: {
  node: PaneNode
  path: SplitPath
  context: PaneContext
}) {
  if (node.type === "leaf")
    return <Pane key={node.terminalId} terminalId={node.terminalId} context={context} />
  return <Split node={node} path={path} context={context} />
}

function Split({
  node,
  path,
  context,
}: {
  node: PaneSplit
  path: SplitPath
  context: PaneContext
}) {
  const container = useRef<HTMLDivElement>(null)
  const row = node.direction === "row"

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    const divider = event.currentTarget
    const pointerId = event.pointerId
    divider.setPointerCapture(pointerId)
    divider.dataset.dragging = "true"
    const snap = createMiddleSnap()
    const ratioAt = (pointer: PointerEvent) => {
      const rect = container.current!.getBoundingClientRect()
      const extent = row ? rect.width : rect.height
      const offset = row ? pointer.clientX - rect.left : pointer.clientY - rect.top
      return snap(offset / extent, extent)
    }
    const onMove = (pointer: PointerEvent) => context.onRatio(path, ratioAt(pointer), false)
    const onUp = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      divider.removeEventListener("pointermove", onMove)
      divider.removeEventListener("pointerup", onUp)
      divider.removeEventListener("pointercancel", onUp)
      delete divider.dataset.dragging
      context.onRatio(path, ratioAt(pointer), true)
    }
    divider.addEventListener("pointermove", onMove)
    divider.addEventListener("pointerup", onUp)
    divider.addEventListener("pointercancel", onUp)
  }

  return (
    <div
      ref={container}
      className={`flex min-h-0 min-w-0 ${row ? "flex-row" : "flex-col"}`}
      style={{ flex: "1 1 0" }}
    >
      <div className="flex min-h-0 min-w-0" style={{ flex: `${node.ratio} 1 0` }}>
        <PaneTree node={node.first} path={[...path, "first"]} context={context} />
      </div>
      {/* bb's own split divider: a seam line, its hit area wider than the line. */}
      <div
        role="separator"
        aria-orientation={row ? "vertical" : "horizontal"}
        className={`relative z-[25] shrink-0 bg-border-seam transition-colors hover:bg-ring/40 data-[dragging]:bg-ring/40 ${row ? "w-px cursor-col-resize" : "h-px cursor-row-resize"}`}
        onPointerDown={onPointerDown}
        onDoubleClick={() => context.onRatio(path, 0.5, true)}
      >
        <div
          aria-hidden
          className={`absolute z-10 touch-none bg-transparent ${row ? "top-0 -left-1.5 h-full w-3 cursor-col-resize" : "-top-1.5 left-0 h-3 w-full cursor-row-resize"}`}
        />
      </div>
      <div className="flex min-h-0 min-w-0" style={{ flex: `${1 - node.ratio} 1 0` }}>
        <PaneTree node={node.second} path={[...path, "second"]} context={context} />
      </div>
    </div>
  )
}

function Pane({ terminalId, context }: { terminalId: string; context: PaneContext }) {
  const sdk = useSdk()
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<LiveTerminal["state"]>("connecting")
  const focused = context.focusedTerminalId === terminalId
  const contextRef = useRef(context)
  contextRef.current = context

  useLayoutEffect(() => {
    const element = host.current!
    const live = getLiveTerminal(terminalId, sdk.terminals)
    context.paneElements.set(terminalId, element)
    live.attach(element)
    live.setKeyHandler(event => {
      const command = toPaneCommand(event)
      if (command === null) return false
      if (event.type === "keydown" && !event.repeat)
        contextRef.current.onCommand(terminalId, command)
      return true
    })
    const stopFocus = live.onFocus(() => contextRef.current.onFocus(terminalId))
    const update = () => {
      setState(live.state)
      // A shell that ended takes its pane with it, as in iTerm2.
      if (live.state === "ended") contextRef.current.onEnded(terminalId)
    }
    const stopState = live.onState(update)
    update()
    const observer = new ResizeObserver(() => live.fit())
    observer.observe(element)
    live.fit()
    return () => {
      observer.disconnect()
      stopState()
      stopFocus()
      live.setKeyHandler(null)
      if (context.paneElements.get(terminalId) === element) context.paneElements.delete(terminalId)
      live.detach(element)
    }
    // The context's callbacks are read through contextRef, and its map is the same for the life of the tab.
  }, [terminalId, sdk])

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      {/* `bg-sidebar` is the terminal's background, which `readTheme` gives xterm too, as bb's own terminal does; the panel's background differs from it in some themes. */}
      {/* The padding leaves out the right side, so that xterm's scrollbar lies at the pane's edge. */}
      <div ref={host} className="min-h-0 min-w-0 flex-1 overflow-hidden bg-sidebar py-2 pl-2" />
      {/* bb's scrim over the panes of a split that do not have the focus. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 z-20 transition-colors ${context.multiple && !focused ? "bg-background/30" : "bg-transparent"}`}
      />
      {state !== "live" && (
        <StatusBadge>
          {state === "connecting" ? "Connecting…" : state === "offline" ? "Offline" : "Ended"}
        </StatusBadge>
      )}
    </div>
  )
}

/** The badge in the corner of a pane, or of a tab that is opening, that shows the state of its line to its shell when it is not live. */
export function StatusBadge({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-1 right-2 z-20 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
    >
      {children}
    </div>
  )
}
