# Owning a tab's layout and shells on the bb server

The plugin's server keeps each terminal tab's layout, and starts and ends its shells; a window only asks for a change and shows the layout that the server answers.

## Chosen design

- The tab's persisted params, which bb keeps with the panel, carry only a random tab ID.
- The server keeps one record per tab in the plugin's key-value storage, under the tab's ID: the tab's thread, the environment of its shells, its layout, and the time of any pending close report.
  Every change of a tab writes that one record, so a stop of the server leaves either the record of before or that of after.
- A window calls `openTab` every time it shows a tab, `splitPane` and `closePane` for the pane keys, `saveLayout` for a divider or the focused pane, and `closeTab` once the tab is closed.
  If the last pane closed while its thread was away, the returning view asks for an existing layout only.
  It shows a layout that another window has opened in the meantime, or closes the empty bb tab.
  The server runs the calls on one tab one at a time, and a call that changes the tab's panes, or finds that the window's panes are not the tab's, answers the tab's layout, which the window shows.
- A shell is recorded on its own, with its tab, from before the server asks bb to start it until the tab's record names it.
  The shell of a closed pane, and the shells of a closed tab in one write, are recorded as ones to end, and the server tries to end them, before the tab's record changes; a tab that opens meanwhile leaves out the panes of such shells.
  A server that loads tries to end the shells that the one before it left recorded, except a starting one that its tab's record already names.
  bb can identify a random terminal ID collision only after the start request.
  A crash before the server processes that refusal leaves recovery unable to distinguish the pre-existing shell from one it started.
  A starting shell whose record the storage fails to change waits for that load.
- A shell that cannot end for now, such as one of a disconnected host, stays recorded, and a background service repeats the attempt with a growing pause, as [the decision on disconnected hosts](../terminal/disconnected-host.md) records.
- The window that asked for a close shows the IDs of the shells whose end is delayed.

## Alternatives

- **The windows start and end the shells, and the server only stores the layout.**
  It needs no server logic, but a close then lives in one window: reloading or closing the window while a tab closes leaves its shells running, and a shell whose host is disconnected has nothing to try again later.
- **A SQLite database of tabs, shells, split commands, and notices, changed in transactions.**
  It makes every change of several rows atomic, and lets a repeated call be answered from a record of the first one, but it is a schema, migrations, and a protocol of command IDs for a handful of small records that need no query.
  One record per tab, with writes ordered so that a stop leaves no shell unrecorded, covers what matters: a stop may still leave a layout that names an ended shell, whose pane goes when the tab opens or the pane reports the end.
- **Notices kept on the server until a window acknowledges them.**
  A notice about a shell whose end is delayed would survive a lost answer or a closed window, but it needs storage, claims between windows, and a signal to them, for a message that asks nothing of the user.
- **The layout in the tab's params.**
  It would keep the layout with the tab and leave nothing behind when the tab closes, but bb sets a tab's params only when the tab opens: the SDK cannot update them.
- **The browser's local storage.**
  It needs no server code, but every client of the bb server shows the same tabs and needs the same shells' IDs: another browser or the bb app would find a tab with no layout, and start a new shell beside the old ones.
