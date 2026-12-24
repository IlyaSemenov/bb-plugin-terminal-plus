// Every pane's xterm instance, kept for the life of the window rather than of the panel, so that hiding the panel or switching threads keeps scrollback and the socket.

import "@xterm/xterm/css/xterm.css"
import "./live-terminal.css"

import { experimental_copyToClipboard } from "@get-bb/plugin-sdk/app"
import { FitAddon } from "@xterm/addon-fit"
import { WebglAddon } from "@xterm/addon-webgl"
import { Terminal } from "@xterm/xterm"

import { MAX_COLS, MAX_ROWS } from "../../contracts/terminal-size"
import { isXtermMac } from "../platform"

import { type ConnectionState, TerminalConnection } from "./connection"
import { watchCopyOnSelect } from "./copy-on-select"
import { writeGapNotice } from "./gap-notice"
import { takeNewTerminal } from "./new-terminals"
import { FONT_SIZE, readFontFamily, readTheme } from "./theme"

/** The bb terminal calls a pane makes itself; `useSdk().terminals` satisfies it. */
export interface TerminalsBackend {
  resize(args: { terminalId: string; cols: number; rows: number }): Promise<unknown>
}

/** A pane's terminal: an xterm view attached to a bb terminal session. */
export interface LiveTerminal {
  readonly state: ConnectionState
  /** The size the view has now. */
  readonly size: { cols: number; rows: number }
  /** Shows the view inside `parent`. */
  attach(parent: HTMLElement): void
  /** Takes the view out of `parent`, unless it has moved elsewhere since; it keeps drawing what the shell prints. */
  detach(parent: HTMLElement): void
  /** Fits the view to its parent and gives the shell that size. */
  fit(): void
  focus(): void
  /** Sets the handler of keys pressed in the view; it returns true for a key it handled, which the shell then does not get. */
  setKeyHandler(handler: ((event: KeyboardEvent) => boolean) | null): void
  /** Calls `listener` when the view gets focus; returns the unsubscribe. */
  onFocus(listener: () => void): () => void
  /** Calls `listener` when the connection state changes; returns the unsubscribe. */
  onState(listener: () => void): () => void
  applyTheme(): void
  dispose(): void
}

/** Brings a size within bb's limits for a terminal. */
function clampSize(cols: number, rows: number) {
  return {
    cols: Math.max(2, Math.min(MAX_COLS, Math.floor(cols))),
    rows: Math.max(1, Math.min(MAX_ROWS, Math.floor(rows))),
  }
}

/** Whether selecting text in a terminal copies it, as the plugin's settings tell. */
let copyOnSelect = false

/** Sets whether selecting text in a terminal copies it. */
export function setCopyOnSelect(enabled: boolean) {
  copyOnSelect = enabled
}

function createLiveTerminal(
  terminalId: string,
  backend: TerminalsBackend,
  typeAhead: boolean,
): LiveTerminal {
  const element = document.createElement("div")
  element.className = "terminal-plus-view"
  element.style.width = "100%"
  element.style.height = "100%"
  const term = new Terminal({
    scrollback: 10_000,
    fontFamily: readFontFamily(),
    fontSize: FONT_SIZE,
    cursorBlink: true,
    theme: readTheme(),
  })
  const fitAddon = new FitAddon()
  term.loadAddon(fitAddon)

  let opened = false
  let state: ConnectionState = "connecting"
  let keyHandler: ((event: KeyboardEvent) => boolean) | null = null
  const stateListeners = new Set<() => void>()
  const focusListeners = new Set<() => void>()

  term.attachCustomKeyEventHandler(event => {
    if (keyHandler === null || !keyHandler(event)) return true
    // Keep the key from bb's own shortcuts and from the browser.
    event.preventDefault()
    event.stopPropagation()
    return false
  })

  const connection = new TerminalConnection({
    terminalId,
    typeAhead,
    write: (bytes, processed) => term.write(bytes, processed),
    onGap: () => writeGapNotice(term),
    onState: next => {
      // A resize that failed while the line was down left bb at another size.
      const back = next === "live" && state !== "live"
      state = next
      for (const listener of stateListeners) listener()
      if (back) self.fit()
    },
  })
  const unwatchCopyOnSelect = watchCopyOnSelect({
    element,
    window,
    terminal: term,
    isMac: isXtermMac,
    isEnabled: () => copyOnSelect,
    copy(text) {
      // bb's clipboard writes through the native one in bb Desktop, which needs no focus or secure origin.
      void experimental_copyToClipboard({ text }).then(copied => {
        if (!copied) console.warn(`terminal: could not copy the selection of ${terminalId}`)
      })
    },
  })
  term.onData(data => connection.sendInput(data))
  term.onBinary(data => {
    const bytes = new Uint8Array(data.length)
    for (let index = 0; index < data.length; index += 1)
      bytes[index] = data.charCodeAt(index) & 0xff
    connection.sendBytes(bytes)
  })

  // The size bb has, or is about to get; resizes coalesce so that a dragged divider sends at most one request at a time.
  let sentSize: { cols: number; rows: number } | null = null
  let wantedSize: { cols: number; rows: number } | null = null
  let resizing = false
  async function sendResize() {
    if (resizing) return
    resizing = true
    try {
      while (wantedSize !== null) {
        const size = wantedSize
        wantedSize = null
        try {
          await backend.resize({ terminalId, ...size })
          sentSize = size
        } catch (error) {
          // bb may have taken the size despite the error, so the next fit sends its size whatever it is.
          sentSize = null
          console.warn(`terminal: could not resize ${terminalId}: ${String(error)}`)
        }
      }
    } finally {
      resizing = false
    }
  }

  connection.connect()

  const self: LiveTerminal = {
    get state() {
      return state
    },
    get size() {
      return { cols: term.cols, rows: term.rows }
    },
    attach(parent) {
      if (element.parentElement !== parent) parent.appendChild(element)
      if (!opened) {
        term.open(element)
        // The DOM renderer's cells are wider, so the view fits anew once it takes over.
        loadWebgl(term, () => self.fit())
        term.textarea?.addEventListener("focus", () => {
          for (const listener of focusListeners) listener()
        })
        opened = true
      }
      term.refresh(0, term.rows - 1)
    },
    detach(parent) {
      if (element.parentElement === parent) element.remove()
    },
    fit() {
      if (!opened || element.clientWidth === 0 || element.clientHeight === 0) return
      const proposed = fitAddon.proposeDimensions()
      if (
        proposed === undefined ||
        !Number.isFinite(proposed.cols) ||
        !Number.isFinite(proposed.rows)
      )
        return
      const size = clampSize(proposed.cols, proposed.rows)
      if (size.cols !== term.cols || size.rows !== term.rows) term.resize(size.cols, size.rows)
      // While a request is in flight, bb may end at its size rather than at the one it had.
      if (!resizing && sentSize?.cols === size.cols && sentSize.rows === size.rows) return
      wantedSize = size
      void sendResize()
    },
    focus: () => term.focus(),
    setKeyHandler(handler) {
      keyHandler = handler
    },
    onFocus(listener) {
      focusListeners.add(listener)
      return () => focusListeners.delete(listener)
    },
    onState(listener) {
      stateListeners.add(listener)
      return () => stateListeners.delete(listener)
    },
    applyTheme() {
      term.options.theme = readTheme()
      term.options.fontFamily = readFontFamily()
      // Another font changes the cell size but not the element's, which its resize observer would miss.
      self.fit()
    },
    dispose() {
      wantedSize = null
      unwatchCopyOnSelect()
      stateListeners.clear()
      focusListeners.clear()
      connection.dispose()
      term.dispose()
      element.remove()
    },
  }
  return self
}

/**
 * Draws a terminal with WebGL, as bb's own terminal does, which also gives it bb's cell width, rounded to whole device pixels.
 * Without WebGL, the terminal draws with xterm's DOM renderer from the start.
 * When the browser takes a working context back and does not restore it within the addon's 3 seconds, such as when too many panes hold one, the terminal switches to the DOM renderer and `onFallback` runs.
 */
function loadWebgl(term: Terminal, onFallback: () => void) {
  try {
    const webgl = new WebglAddon()
    webgl.onContextLoss(() => {
      webgl.dispose()
      onFallback()
    })
    term.loadAddon(webgl)
  } catch (error) {
    console.warn(`terminal: drawing without WebGL: ${String(error)}`)
  }
}

const live = new Map<string, LiveTerminal>()

/** Returns the pane's terminal, starting it the first time it is asked for. */
export function getLiveTerminal(terminalId: string, backend: TerminalsBackend): LiveTerminal {
  let entry = live.get(terminalId)
  if (entry === undefined) {
    entry = createLiveTerminal(terminalId, backend, takeNewTerminal(terminalId))
    live.set(terminalId, entry)
  }
  return entry
}

/** Returns the pane's terminal if this window has started it. */
export function findLiveTerminal(terminalId: string): LiveTerminal | undefined {
  return live.get(terminalId)
}

/** Lets go of a pane's terminal in this window; its shell keeps running unless closed through bb. */
export function releaseLiveTerminal(terminalId: string) {
  live.get(terminalId)?.dispose()
  live.delete(terminalId)
}

/** Lets go of every terminal, for when bb unloads this copy of the plugin; the next copy reattaches to the shells. */
export function releaseAllLiveTerminals() {
  for (const entry of live.values()) entry.dispose()
  live.clear()
}

/** Re-reads bb's theme into every terminal. */
export function applyThemeToAll() {
  for (const entry of live.values()) entry.applyTheme()
}
