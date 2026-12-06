// The keys that split, close and move between the panes of a tab, which a pane's terminal handles before its shell gets them.

import { experimental_matchesShortcutKey } from "@get-bb/plugin-sdk/app"

import type { PaneSplit } from "../../contracts/layout"

import type { Direction } from "./neighbor"

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

/** A pane command that a key in a terminal triggers. */
export type PaneCommand =
  | { kind: "split"; direction: PaneSplit["direction"] }
  | { kind: "close" }
  | { kind: "focus"; direction: Direction }

const ARROW_DIRECTIONS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
}

/**
 * Reads the pane command of a key.
 * On macOS: ⌘D, ⌘⇧D, ⌘W, and ⌘⌥ with an arrow.
 * Elsewhere, where Ctrl+D and Ctrl+W belong to the shell: Ctrl+Shift+E, Ctrl+Shift+O, Ctrl+Shift+W, as in Terminator, and Ctrl+Alt with an arrow.
 */
export function toPaneCommand(event: KeyboardEvent): PaneCommand | null {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!mod) return null
  if (event.altKey) {
    const direction = ARROW_DIRECTIONS[event.key]
    return direction !== undefined && !event.shiftKey ? { kind: "focus", direction } : null
  }
  if (isMac) {
    if (experimental_matchesShortcutKey(event, "d")) {
      return { kind: "split", direction: event.shiftKey ? "column" : "row" }
    }
    if (!event.shiftKey && experimental_matchesShortcutKey(event, "w")) return { kind: "close" }
    return null
  }
  if (!event.shiftKey) return null
  if (experimental_matchesShortcutKey(event, "e")) return { kind: "split", direction: "row" }
  if (experimental_matchesShortcutKey(event, "o")) return { kind: "split", direction: "column" }
  if (experimental_matchesShortcutKey(event, "w")) return { kind: "close" }
  return null
}
