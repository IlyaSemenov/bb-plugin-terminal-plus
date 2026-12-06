# Streaming a pane through bb's terminal socket

Each pane draws its shell with xterm.js, and its input and output go through the socket of bb's own terminal view.

## Chosen design

- `src/app/terminal/connection.ts` opens `/ws/terminals/<id>` on the page's origin, as bb's terminal view does, and keeps the protocol to itself.
- The SDK's `terminals` calls still create, resize, and close the shells, which are bb's own terminal sessions: bb runs them on the machine of the workspace and keeps them running without the plugin.
- After a lost connection, the socket resumes after the last chunk the pane received, and the pane keeps its scrollback when bb still has every chunk since.
- When bb no longer has some of the output after the pane has received some, such as when a replay after a lost connection starts past the last chunk the pane received, the pane clears its screen and scrollback and prints a notice, as bb's terminal view does: the missing output may have changed modes, colors, or the screen.
- After a reload of bb, a new pane gets the output that bb still buffers, at most its last 512 KB in bb 0.51.

bb does not document the socket, so a bb release may change it; [the bb SDK guide](../../development/bb-sdk.md#terminal-socket) says how to check it before raising the supported bb version.

## Alternatives

- **Polling the SDK: `terminals.output` with `sinceSeq`, and `terminals.input`.**
  It uses only the public API, but every keystroke and every poll is a request to the bb server: typing lags by the request's round trip, output arrives at the polling rate, and an idle pane keeps polling.
- **bb's native terminal tabs, one per pane.**
  They need no transport of the plugin's own, but bb shows them only as whole tabs of the panel, which cannot be split.
- **Reconnecting when a chunk skips output.**
  It looks like it would fetch the missing chunks, but bb skips output only when it is beyond the most bb replays, such as after its host reconnects, so a new replay starts past it as well.
- **A terminal of the plugin's own, such as a PTY in a host entry.**
  It needs no private protocol, but the plugin would reimplement what bb's sessions do: running on the workspace's machine, surviving reloads, and replaying output.
