# bb Plugin SDK

- Look up SDK signatures in `node_modules/@get-bb/plugin-sdk/bundled-types/` using the file that matches the import path: `bb-plugin-sdk.d.ts` for `@get-bb/plugin-sdk` and `bb-plugin-sdk-app.d.ts` for `@get-bb/plugin-sdk/app`.
- Keep `@get-bb/plugin-sdk` pinned to an exact version: run `bb plugin types` to pin it to the version of the running bb and to move it between `dependencies` and `devDependencies` as the entries' imports require, and `npm install` after it.
- Keep `@types/better-sqlite3` and `hono` in `devDependencies`: the SDK declarations import their types.
- Raise `engines.bb` and `engines.bbPluginSdk` of `package.json` to the versions that first provide every SDK API the plugin uses; bb refuses to install or update the plugin outside these ranges.
- Read a side panel's tabs with `getTabs()` of `experimental_useAppPanel()` before acting on them, and use `experimental_usePanelTabs()` only to rerun on a change: right after a switch of threads, the hook may still return the previous thread's tabs ([get-bb/bb#8946](https://github.com/get-bb/bb/issues/8946)).
- Keep every package that `bb plugin build` bundles, such as xterm.js, in `dependencies`: bb installs the plugin from Git with `npm install --omit=dev --ignore-scripts` and builds it on the user's machine.
- Import `src/contracts/server.ts` into the app as a type only: its value needs `@get-bb/plugin-sdk`, a dev dependency that an installed plugin does not have, and bb's build of the app provides only `@get-bb/plugin-sdk/app`.

## Terminal sessions and saved panels

The server relies on behavior of bb's server that the SDK does not document, as [the decision on disconnected hosts](../decisions/terminal/disconnected-host.md) and [the close detection decision](../decisions/tab/close-detection.md) record.
Before raising `engines.bb`, check in the server of the new bb that:

- a close with `mode: "force"`, the only mode that the plugin uses, of a session whose status is `disconnected` answers success, marks the session as exited, and tells the host nothing, also once it reconnects;
- such a close of a session whose status is `starting` or `running`, when it succeeds, answers the session as exited;
- bb's cleanup of old sessions deletes only exited ones, and `terminals.get` fails with `terminal_not_found` for a session that bb has deleted;
- `terminals.create` with an ID that a session already has fails with `terminal_id_conflict`, a terminal ID is `term_` and 10 characters of the alphabet in `src/server/shell/start.ts`, and a terminal has at most the columns and rows of `MAX_COLS` and `MAX_ROWS` in `src/contracts/terminal-size.ts`;
- `threads.tabs.get` lists a terminal tab as `kind: "plugin-panel"` with the plugin's ID, `actionId: "terminal"`, and the tab's params in `paramsJson`, and fails with `thread_not_found` for a thread that bb does not know.

Check in a running bb that `threads.tabs.get`, such as through `bb thread tabs show <thread> --json`, lists a terminal tab before `JUST_OPENED_MS` of `src/server/tab/tabs.ts` has passed since the tab opened.

## Terminal socket

The SDK creates, resizes, and closes terminals but cannot stream them, so panes use the socket of bb's own terminal view, `/ws/terminals/<id>`, as [the terminal transport decision](../decisions/terminal/socket-transport.md) records.
bb does not document this protocol and may change it in any release.

- Before raising `engines.bb`, check the protocol that `src/app/terminal/connection.ts` describes against the server of the new bb: the socket's URL and query, its message types, and their fields.
- Check it in a running bb too: open a tab, split it, and in each pane print a different marker and the shell's PID with `echo $$` in a POSIX shell.
  Reload bb, find each pane's marker, then run `echo $$` again in each pane and compare it with the PID printed before the reload.
