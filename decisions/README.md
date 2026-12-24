# Decisions

## Split

- [Handling the pane keys in the terminal](split/pane-keys.md): the focused pane's key handler, with iTerm2's keys on macOS and Terminator's elsewhere, rather than bb commands.
- [Showing the panes and the focused one](split/pane-focus.md): bb's thin divider with a grip and a thin accent bar in the pane that has the keyboard, rather than dimmed panes, a wide divider, a gray bar without the keyboard, an outline, or title bars.

## Tab

- [Ending a tab's shells when the user closes it](tab/close-detection.md): a watcher in the thread's header whose word the server checks against bb's saved panel, rather than leaving the shells, ending them when the view unmounts, or trusting the window alone.
- [Owning a tab's layout and shells on the bb server](tab/server-ownership.md): one key-value record per tab that only the server changes, rather than shells that the windows start and end, a database with transactions, or the tab's params.

## Terminal

- [Copying a pane's selection when the user finishes selecting text](terminal/copy-on-select.md): at the release of the primary button that the user pressed in the pane and at ⌘A, rather than at xterm's selection event alone, which skips a repeated selection and reports the word of a right click.
- [Ending a shell whose host is disconnected](terminal/disconnected-host.md): leaving it recorded and trying again once the host is back, rather than a close that bb would only mark as done.
- [Starting shells in the thread's workspace](terminal/environment-scope.md): the environment's scope, rather than the thread's, which bb lists as native tabs, or the focused shell's directory.
- [Drawing a pane with WebGL](terminal/renderer.md): xterm's WebGL renderer, as in bb's own terminal, rather than the DOM renderer, which draws text wider.
- [Slimming a pane's scrollbar](terminal/scrollbar.md): a thumb drawn like the thin native scrollbars in the rest of bb, in the 14px strip that xterm keeps, rather than 8px wide or a narrower strip through xterm's overview ruler.
- [Streaming a pane through bb's terminal socket](terminal/socket-transport.md): the socket of bb's own terminal view, rather than polling the SDK or a terminal of the plugin's own.

## Writing a decision

- Write each decision in a file of its own under its topic directory, such as `decisions/terminal/`, and list it in that topic's section of this index, above this one; add a topic only when none fits.
- Write in it the chosen design, the alternatives it weighs, and their costs.
- Mention another project only when its design is an alternative that the decision weighs.
- Add readable code examples where they make the designs easier to compare.
- In a comment beside the code of a decision, state its reason in one clause; do not link the decision from the code.
