// Copying a pane's selection to the clipboard once the user finishes selecting text with the mouse or selects all with ⌘A.

/** The terminal whose selection a pane copies; xterm's `Terminal` satisfies it. */
interface SelectionSource {
  readonly modes: { readonly mouseTrackingMode: string }
  getSelection(): string
  onSelectionChange(listener: () => void): { dispose(): void }
}

/** What `watchCopyOnSelect` watches and how it copies. */
interface CopyOnSelectOptions {
  /** The element that holds the terminal, which gets the key and mouse button presses. */
  element: EventTarget
  /** The window that gets the button's release, wherever the pointer has gone by then. */
  window: EventTarget
  terminal: SelectionSource
  /** Whether xterm treats the window as macOS, where it selects all at ⌘A and a click with Ctrl opens the context menu. */
  isMac: boolean
  /** Whether copy on select is on when the user finishes selecting. */
  isEnabled(): boolean
  copy(text: string): void
}

/**
 * Copies the terminal's selection, unless it has no text, when the user finishes selecting text; returns the unsubscribe.
 * The user finishes at the release of the primary mouse button that they pressed on `element`, and on macOS also at ⌘A, which xterm turns into select all.
 * A right click, and a click with Ctrl on macOS, copies nothing: on macOS, xterm can select the word under it for the context menu, whose Paste must get the clipboard as it was.
 * While an app takes the mouse, only a press that xterm turns into a selection copies: one with Shift, but none on macOS, where xterm needs an option that the plugin leaves off.
 */
export function watchCopyOnSelect(options: CopyOnSelectOptions): () => void {
  const { element, window, terminal, isMac } = options
  let pressed = false
  let selectingAll = false

  /** Copies the selection, unless copy on select is off or the selection has no text; returns whether it copied. */
  function copySelection() {
    if (!options.isEnabled()) return false
    // xterm reports a selection of the empty cells past the end of a line as one of no text.
    const text = terminal.getSelection()
    if (text === "") return false
    options.copy(text)
    return true
  }

  function canSelect(event: MouseEvent) {
    if (event.button !== 0 || (isMac && event.ctrlKey)) return false
    return terminal.modes.mouseTrackingMode === "none" || (!isMac && event.shiftKey)
  }

  function onPress(event: Event) {
    selectingAll = false
    if (canSelect(event as MouseEvent)) pressed = true
  }

  function onRelease(event: Event) {
    if (!pressed || (event as MouseEvent).button !== 0) return
    pressed = false
    copySelection()
  }

  function onKey(event: Event) {
    const { altKey, ctrlKey, shiftKey, metaKey, keyCode } = event as KeyboardEvent
    // The key that xterm reads as select all.
    selectingAll = isMac && metaKey && !altKey && !ctrlKey && !shiftKey && keyCode === 65
  }

  // xterm selects all inside its handler of the key, after it may have cleared the selection for the text that an input method commits.
  const selectionChange = terminal.onSelectionChange(() => {
    if (selectingAll && copySelection()) selectingAll = false
  })
  // Capture, as xterm stops a press that it turns into a selection in an app that takes the mouse, and a key that it handles.
  element.addEventListener("mousedown", onPress, { capture: true })
  element.addEventListener("keydown", onKey, { capture: true })
  // The release rather than xterm's report, which it skips for a selection of the cells it reported last; the window hears it after xterm's listener on the document has ended the selection.
  window.addEventListener("mouseup", onRelease)
  return () => {
    selectionChange.dispose()
    element.removeEventListener("mousedown", onPress, { capture: true })
    element.removeEventListener("keydown", onKey, { capture: true })
    window.removeEventListener("mouseup", onRelease)
  }
}
