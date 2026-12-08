# Copying a pane's selection when the user finishes selecting text

When copy on select is on, a pane copies its selection to the clipboard when the user finishes selecting text: at the release of the primary mouse button that they pressed in the pane, and on macOS at ⌘A, which xterm turns into select all.

## Chosen design

- The pane listens for the press of the primary button in its element, in the capture phase, and for the release of that button in the window, which hears it after xterm has ended the selection.
- At the release, it copies the selection unless the selection has no text.
- A right click, and a click with Ctrl on macOS, copies nothing.
  On macOS, xterm can select the word under it for the context menu, and the menu's Paste must get the clipboard as it was.
- While an app in the pane takes the mouse, only a press with Shift copies, and none on macOS: these are the presses that xterm turns into a selection, as the plugin leaves off its option for one with ⌥ on macOS.
  Any other press of the primary button goes to the app and selects nothing, though it can leave an earlier selection in place.
- ⌘A on macOS, the key that xterm reads as select all, makes the pane copy at the next change of the selection that leaves text selected, which xterm reports inside its handler of the key.
  A change that leaves nothing selected comes first when xterm clears the selection for the text that an input method commits with the key.
  Any other key or button press cancels it.
- The pane reads the setting when the user finishes selecting, so a change in the plugin's settings applies to open panes at once.

```ts
element.addEventListener("mousedown", onPress, { capture: true })
element.addEventListener("keydown", onKey, { capture: true })
window.addEventListener("mouseup", onRelease)
terminal.onSelectionChange(onSelectAll)
```

## Alternatives

- **xterm's `onSelectionChange` alone.**
  It is shorter, and it covers ⌘A and any other way to select without the mouse.
  xterm 6 fires it for a selection that the primary button drags only at the release, so a drag copies once, as with the chosen design.
  But it does not fire when the user selects the same cells as the selection it last reported, such as after typing cleared that selection, so the second selection copies nothing.
  And on macOS it fires for the word that a right click can select, so the context menu's Paste would paste that word instead of the clipboard.
