# Handling the pane keys in the terminal

The keys that split, close, and move between panes are handled by the focused pane's terminal before its shell gets them, rather than registered as bb commands.

## Chosen design

- `src/app/split/keys.ts` reads the pane command of a key, and the pane's xterm key handler runs it and keeps the key from bb and the shell.
- On macOS, the keys are iTerm2's: ⌘D, ⌘⇧D, ⌘W, and ⌘⌥ with an arrow.
- On Windows and Linux, Ctrl+D and Ctrl+W belong to the shell, so the split and close keys are Terminator's: Ctrl+Shift+E, Ctrl+Shift+O, and Ctrl+Shift+W; moving between panes is Ctrl+Alt with an arrow.

## Alternatives

- **bb commands with default shortcuts.**
  Users could rebind them in Settings → Keyboard, but a command does not know which pane has the focus, and bb gives ⌘W to closing its panel: a conflicting default stays unbound, so ⌘W would not work until the user binds it.
- **The macOS keys with Ctrl on Windows and Linux.**
  The keys would read the same on every platform, but Ctrl+D would no longer end input and Ctrl+W would no longer delete a word in the shell.
