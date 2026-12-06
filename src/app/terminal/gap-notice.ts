// What a pane's view does after output that bb no longer has.

import type { Terminal } from "@xterm/xterm"

/** The line a pane prints after output that bb no longer has. */
const GAP_NOTICE = "Some terminal output was unavailable"

/** The bytes that reset the view and print the notice. */
const GAP_RESET = new TextEncoder().encode(`\x18\x1bc\x1b[2m${GAP_NOTICE}\x1b[0m\r\n`)

/**
 * Resets the view and prints a notice into its output stream, as bb's own terminal view does after a gap: the missing output may have changed modes, colors, or the screen.
 * CAN first cancels a control sequence that the gap cut short, which RIS alone would complete, so that xterm would answer a cut-short query to the shell.
 * The reset goes into the stream rather than through `term.reset()`, so that it follows the output still queued.
 * It goes as bytes, as the output comes, so that xterm's UTF-8 decoder drops a character that the gap cut short rather than join it with the output after the gap.
 */
export function writeGapNotice(term: Pick<Terminal, "write">) {
  term.write(GAP_RESET)
}
