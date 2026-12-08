import { describe, expect, test } from "vitest"

import { watchCopyOnSelect } from "./copy-on-select"

/** A pane whose selection and mouse mode the test sets, and the texts that its watcher copied. */
function createPane(options: { isMac?: boolean; isEnabled?: () => boolean } = {}) {
  const element = new EventTarget()
  const window = new EventTarget()
  const modes = { mouseTrackingMode: "none" }
  const selectionListeners = new Set<() => void>()
  let selection = ""
  const copied: string[] = []
  const unsubscribe = watchCopyOnSelect({
    element,
    window,
    terminal: {
      modes,
      getSelection: () => selection,
      onSelectionChange(listener) {
        selectionListeners.add(listener)
        return { dispose: () => selectionListeners.delete(listener) }
      },
    },
    isMac: options.isMac ?? false,
    isEnabled: options.isEnabled ?? (() => true),
    copy: text => copied.push(text),
  })
  return {
    copied,
    modes,
    unsubscribe,
    press(init: { button?: number; ctrlKey?: boolean; shiftKey?: boolean } = {}) {
      element.dispatchEvent(
        Object.assign(new Event("mousedown"), {
          button: 0,
          ctrlKey: false,
          shiftKey: false,
          ...init,
        }),
      )
    },
    release(init: { button?: number } = {}) {
      window.dispatchEvent(Object.assign(new Event("mouseup"), { button: 0, ...init }))
    },
    /** Sets the selection without the report of its change, which xterm skips for a selection of the cells it reported last. */
    select(text: string) {
      selection = text
    },
    /** Sets the selection and reports its change, as xterm does for a new selection. */
    selectAndReport(text: string) {
      selection = text
      for (const listener of selectionListeners) listener()
    },
    key(init: { keyCode: number; metaKey?: boolean; shiftKey?: boolean }) {
      element.dispatchEvent(
        Object.assign(new Event("keydown"), {
          altKey: false,
          ctrlKey: false,
          shiftKey: false,
          metaKey: false,
          ...init,
        }),
      )
    },
  }
}

const KEY_A = 65
const KEY_B = 66

describe("a mouse selection", () => {
  test("copies once at the release of the button", () => {
    const pane = createPane()
    pane.press()
    pane.select("echo hi")
    expect(pane.copied).toEqual([])
    pane.selectAndReport("echo hi")
    pane.release()
    pane.release()
    expect(pane.copied).toEqual(["echo hi"])
  })

  test("copies a selection of the same cells again, which xterm does not report", () => {
    const pane = createPane()
    pane.press()
    pane.selectAndReport("echo hi")
    pane.release()
    pane.select("")
    pane.press()
    pane.select("echo hi")
    pane.release()
    expect(pane.copied).toEqual(["echo hi", "echo hi"])
  })

  test("waits until the primary button is released", () => {
    const pane = createPane()
    pane.press()
    pane.select("echo hi")
    pane.release({ button: 1 })
    expect(pane.copied).toEqual([])
    pane.release()
    expect(pane.copied).toEqual(["echo hi"])
  })

  test("copies nothing for a selection of no text", () => {
    const pane = createPane()
    pane.press()
    pane.release()
    // xterm reports a selection past the end of a line as one of no text.
    pane.press()
    pane.select("")
    pane.release()
    expect(pane.copied).toEqual([])
  })

  test("copies nothing for a right click", () => {
    const pane = createPane({ isMac: true })
    pane.press({ button: 2 })
    pane.selectAndReport("word")
    pane.release({ button: 2 })
    expect(pane.copied).toEqual([])
  })

  test("copies nothing for a click with Ctrl on macOS", () => {
    const pane = createPane({ isMac: true })
    pane.press({ ctrlKey: true })
    pane.select("word")
    pane.release()
    expect(pane.copied).toEqual([])
  })

  test("copies a selection made with Ctrl outside macOS", () => {
    const pane = createPane()
    pane.press({ ctrlKey: true })
    pane.select("word")
    pane.release()
    expect(pane.copied).toEqual(["word"])
  })

  test("copies nothing while copy on select is off at the release", () => {
    let enabled = true
    const pane = createPane({ isEnabled: () => enabled })
    pane.press()
    pane.select("echo hi")
    enabled = false
    pane.release()
    expect(pane.copied).toEqual([])
  })

  describe("while an app takes the mouse", () => {
    test("copies a selection made with Shift", () => {
      const pane = createPane()
      pane.modes.mouseTrackingMode = "vt200"
      pane.press({ shiftKey: true })
      pane.select("echo hi")
      pane.release()
      expect(pane.copied).toEqual(["echo hi"])
    })

    test("copies nothing for a click that the app gets, which keeps the selection", () => {
      const pane = createPane()
      pane.modes.mouseTrackingMode = "vt200"
      pane.select("echo hi")
      pane.press()
      pane.release()
      expect(pane.copied).toEqual([])
    })

    test("copies nothing for a click with Shift on macOS, which the app gets too", () => {
      const pane = createPane({ isMac: true })
      pane.modes.mouseTrackingMode = "vt200"
      pane.select("echo hi")
      pane.press({ shiftKey: true })
      pane.release()
      expect(pane.copied).toEqual([])
    })
  })
})

describe("select all", () => {
  test("copies at ⌘A on macOS", () => {
    const pane = createPane({ isMac: true })
    pane.key({ keyCode: KEY_A, metaKey: true })
    pane.selectAndReport("all of it")
    expect(pane.copied).toEqual(["all of it"])
  })

  test("copies all once an input method's text has cleared the selection", () => {
    const pane = createPane({ isMac: true })
    pane.select("word")
    pane.key({ keyCode: KEY_A, metaKey: true })
    pane.selectAndReport("")
    pane.selectAndReport("all of it")
    expect(pane.copied).toEqual(["all of it"])
  })

  test("copies nothing for a later change of the selection", () => {
    const pane = createPane({ isMac: true })
    pane.key({ keyCode: KEY_A, metaKey: true })
    pane.selectAndReport("all of it")
    pane.selectAndReport("")
    pane.selectAndReport("word")
    expect(pane.copied).toEqual(["all of it"])
  })

  test("copies nothing for a change of the selection after another key or a click", () => {
    const pane = createPane({ isMac: true })
    pane.key({ keyCode: KEY_A, metaKey: true })
    pane.key({ keyCode: KEY_B, metaKey: true })
    pane.selectAndReport("word")
    pane.key({ keyCode: KEY_A, metaKey: true })
    pane.press({ button: 2 })
    pane.selectAndReport("word")
    expect(pane.copied).toEqual([])
  })

  test("copies nothing for ⌘⇧A, or for the key elsewhere than macOS", () => {
    const mac = createPane({ isMac: true })
    mac.key({ keyCode: KEY_A, metaKey: true, shiftKey: true })
    mac.selectAndReport("all of it")
    const other = createPane()
    other.key({ keyCode: KEY_A, metaKey: true })
    other.selectAndReport("all of it")
    expect([...mac.copied, ...other.copied]).toEqual([])
  })
})

test("copies nothing after the unsubscribe, even during a drag", () => {
  const pane = createPane({ isMac: true })
  pane.press()
  pane.select("echo hi")
  pane.unsubscribe()
  pane.release()
  pane.key({ keyCode: KEY_A, metaKey: true })
  pane.selectAndReport("all of it")
  expect(pane.copied).toEqual([])
})
