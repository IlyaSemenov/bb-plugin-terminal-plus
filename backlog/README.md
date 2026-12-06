# Backlog

Work not done yet, ideas, and research, one file per item, in buckets by importance.
Within a bucket, items run roughly from the most important; the order is a loose hint, not a plan.

## Next

- [Ending shells on bb's close of a tab](ending-shells-on-the-close-of-a-tab.md): replacing the watcher in the thread's header once bb tells a plugin that the user closed its tab ([get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942)).
- [New panes in the directory of the split pane](new-panes-in-the-directory-of-the-split-pane.md): as in iTerm2, through the directory that the shell reports with OSC 7, until bb reports it.
- [Testing a tab's calls to the server](testing-a-tabs-calls-to-the-server.md): moving the rules of a tab's calls out of its React component into a module that tests can cover.

## Later

- [Ending the shells of tabs whose close never reaches the server](ending-the-shells-of-unreported-tabs.md): a closed tab can keep its shells when its close report never reaches the server.
- [Terminal tabs on the New thread screen](terminal-tabs-on-the-new-thread-screen.md): a terminal tab in the selected project's directory before the thread exists, blocked by [get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942) and [get-bb/bb#8943](https://github.com/get-bb/bb/issues/8943).

## Keeping the backlog

- Give each item a file of its own with its preliminary decisions and open questions, and list it in this index under the bucket of its importance with a short summary.
- Add a new item where its importance roughly fits, without reordering other items to place it exactly.
- Link the bb issue that an item waits for, both in its file and in its summary here when it blocks the item.
- Delete an item, its file and its line in this index, once it is done, or once it is decided against, moving the decision to [decisions/](../decisions/README.md).
