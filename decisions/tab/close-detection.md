# Ending a tab's shells when the user closes it

bb tells a plugin's tab nothing when the user closes it ([get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942)), so a watcher in the thread's header notices that a terminal tab is gone and tells the server, which ends the tab's shells once bb's saved panel confirms the close.

## Chosen design

- `src/app/tab/close-watcher.tsx` mounts in the header of every visible thread, renders nothing, and connects the thread's panel to `src/app/tab/close-tracker.ts`.
  A tab that disappears while the watcher stays on the same thread counts as closed once it is still gone 1.5 seconds later, so that a panel that rebuilds its tabs closes none.
  A tab that comes back and goes again waits the full 1.5 seconds once more.
- Leaving the thread unmounts the watcher and cancels the graces under way, so leaving a thread never ends shells, and a tab closed less than 1.5 seconds before leaving its thread keeps them, unless the server already has a close report for the tab.
- `src/app/tab/close-delivery.ts` delivers each close to the server's `closeTab`, and keeps it in the browser's local storage, an item per close, until the server accepts it, so that a reload of the window does not lose it.
  It goes on after the user leaves the thread, repeats a call that fails, and starts again when the window loads, with every close that the storage keeps, since the windows that recorded those closes may have closed.
  Every attempt waits for the calls about the tab that the window has queued by then.
- A window does not take a close back when its tab comes back, such as through bb's Reopen closed panel tab: whether the tab still closes is the server's to decide.
  A tab that the user closed and opened again starts with a new shell when the server took the close before it learnt of the opening.
- The server ends the tab's shells only when bb's saved panel of the thread no longer lists the tab.
  A window's word may be late: by the time it arrives, the tab may be open again, in that window or another, and its shells of now must stay.
- bb saves a window's panel some time after the window changes it, so the saved panel may not yet list a tab that the user has just opened again.
  The server waits at least 10 seconds after the last opening before checking bb's panel, or after startup for tabs it has yet to see opened.
  Past that pause the server goes by the saved panel alone, so a late close ends the shells of a tab whose reopening bb takes longer to save.
  The pause applies to `closeTab` alone.
- The server writes the time of the close report into the tab's record before answering the window.
  Once a minute it rechecks the pending tabs, including reports recovered from storage after a restart.
  If the panel still lists a tab eight minutes after its latest report, the server drops that report.
  A failure to read the panel leaves the report pending.
- While connected, the window can check the pending close sooner and show the IDs of any shells still waiting for their host.
  These checks leave the original report time intact and cannot start another close after the tab starts over.

## Alternatives

- **Keeping a pending close only in the reporting browser.**
  This saves a server write and a background check, but quitting bb during the opening grace can leave the shell running indefinitely.
- **Never ending shells on a tab's close, only on ⌘W in a pane.**
  It needs no watcher, but every closed tab would leave shells running out of sight, which bb's own terminal tabs do not do.
- **Ending the shells when the tab's view unmounts.**
  It needs no watcher, but bb may unmount a tab's view when the panel hides, and does when the user switches threads, which must keep the shells.
- **Ending the shells on the window's word alone.**
  It needs no call to bb, but a close that a slow connection delays, or that one of two windows sends late, would end the shells of a tab that is open again.
- **A close that names the shells it is for, which the server compares with the tab's shells of now.**
  It would tell a late close of a tab that has started over since from a close of the tab as it is, with no pause, but not a late close of a tab that the user opened again with the same shells, which only the saved panel or the pause protects.
- **A window that takes its close back when the tab comes back.**
  A tab opened again before its close reached the server would keep its shells more often, as when a slow call holds the close back.
  But what tells a window that a close is pending lives in the watcher of one visit to the thread, the delivery, the browser's storage, and other windows, which must all stay in step: out of step, they take back a real close or deliver one that was taken back.
  Only the windows of one browser share its storage at all, not bb's app and a browser.
- **The server compares its tabs with bb's saved panels on its own, with no watcher.**
  It would also end the shells of a tab whose window never reported the close, but it polls every thread that has a terminal tab, and trusts one reading of bb's panel with nothing in a window to confirm it.
