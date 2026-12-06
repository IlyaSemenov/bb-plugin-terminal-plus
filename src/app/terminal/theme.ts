// The terminal's colors and font, read from the CSS variables bb's own terminal reads, so a pane follows bb's theme.
// Adapted from the MIT-licensed Terminals plugin by gpambrozio (https://github.com/gpambrozio/bb-plugins/tree/f3a97ba1edfe99d1959fb14abcafe8d4cc418946/terminals).

import type { ITheme } from "@xterm/xterm"

/** bb's own fallback when the theme sets no `--font-terminal`. */
const FALLBACK_FONT =
  '"JetBrainsMono Nerd Font Mono", "MesloLGS NF", "Symbols Nerd Font Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace'

/** bb's terminal font size. */
export const FONT_SIZE = 12

/** xterm's theme field → the CSS variable bb's terminal fills it from. */
const THEME_VARIABLES: Readonly<Partial<Record<keyof ITheme, string>>> = {
  background: "--sidebar",
  foreground: "--foreground",
  cursor: "--foreground",
  cursorAccent: "--sidebar",
  selectionBackground: "--muted",
  selectionInactiveBackground: "--muted",
  black: "--ansi-0",
  red: "--ansi-1",
  green: "--ansi-2",
  yellow: "--ansi-3",
  blue: "--ansi-4",
  magenta: "--ansi-5",
  cyan: "--ansi-6",
  white: "--ansi-7",
  brightBlack: "--ansi-8",
  brightRed: "--ansi-9",
  brightGreen: "--ansi-10",
  brightYellow: "--ansi-11",
  brightBlue: "--ansi-12",
  brightMagenta: "--ansi-13",
  brightCyan: "--ansi-14",
  brightWhite: "--ansi-15",
}

/** Reads bb's terminal colors from their computed CSS values. */
export function readTheme(): ITheme {
  const probe = document.createElement("span")
  probe.style.position = "absolute"
  probe.style.visibility = "hidden"
  document.body.appendChild(probe)
  try {
    const root = getComputedStyle(document.documentElement)
    const theme: Record<string, string> = {}
    for (const [field, variable] of Object.entries(THEME_VARIABLES)) {
      const value = root.getPropertyValue(variable).trim()
      if (value === "") continue
      probe.style.color = value
      const color = getComputedStyle(probe).color
      if (color) theme[field] = color
    }
    return theme
  } finally {
    probe.remove()
  }
}

/** Reads bb's terminal font family. */
export function readFontFamily(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--font-terminal")
    .trim()
  return value === "" ? FALLBACK_FONT : value
}
