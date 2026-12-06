import { Terminal } from "@xterm/xterm"
import { expect, test } from "vitest"

import { writeGapNotice } from "./gap-notice"

/** Writes output bytes to `term`, as a pane does, and resolves once xterm has processed them. */
function write(term: Terminal, bytes: number[] | string) {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : Uint8Array.from(bytes)
  return new Promise<void>(resolve => term.write(data, resolve))
}

// Each case cuts its sequence short before the gap; the character case's output after the gap starts with the rest of a euro sign.
test.each([
  ["a query", "\x1bP$qm", "after"],
  ["a title", "\x1b]0;cut", "after"],
  ["a CSI sequence", "\x1b[3", "after"],
  ["a character", [0xe2], [0x82, 0xac, ...new TextEncoder().encode("after")]],
])(
  "processes the queued output, drops %s that the gap cut short, and shows the notice before the output resumes",
  async (_, cut, after) => {
    const term = new Terminal()
    const replies: string[] = []
    const titles: string[] = []
    term.onData(data => replies.push(data))
    term.onTitleChange(title => titles.push(title))
    // Not awaited: the reset must follow the output that xterm has yet to process.
    void write(term, "before\r\n")
    void write(term, cut)
    writeGapNotice(term)
    await write(term, after)
    const lines = [0, 1, 2].map(row => term.buffer.active.getLine(row)?.translateToString(true))
    expect(lines).toEqual(["Some terminal output was unavailable", "after", ""])
    expect(replies).toEqual([])
    expect(titles).toEqual([])
    term.dispose()
  },
)
