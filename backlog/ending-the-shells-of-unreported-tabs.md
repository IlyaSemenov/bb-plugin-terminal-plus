# Ending the shells of tabs whose close never reaches the server

The server ends a closed tab's shells when a window tells it of the close and the tab no longer counts as open, as [the close detection decision](../decisions/tab/close-detection.md) records.
A shell can keep running if the user leaves the thread during the watcher's 1.5-second grace, or quits while the report still exists only in that browser.

[get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942) would eliminate the watcher's grace, as [Ending shells on bb's close of a tab](ending-shells-on-the-close-of-a-tab.md) describes.
The server could instead compare its tabs' records with bb's saved panels from time to time, and close a tab that a panel has not listed for two readings in a row.

- Decide whether one source, bb's saved panel, is enough to end shells, with no window to confirm that the tab is gone.
- Decide how often to read the panels, and whether to read only those of the threads that have a tab's record.
