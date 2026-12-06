# Starting shells in the thread's workspace

A thread's terminal tab starts its shells with the scope of the thread's environment, `{ kind: "environment" }`, rather than of the thread.

## Chosen design

- A tab of a thread starts its shells in the thread's environment, which the server records with the tab, so that its later panes start there too.
- A new pane starts in its environment's directory: bb's SDK cannot start a shell of an environment in another directory.

## Alternatives

- **The thread's scope, `{ kind: "thread" }`.**
  It is what bb's own terminal uses for a thread, but bb lists every terminal of a thread's scope as a native tab of its panel, so each pane would show a second time as a tab of its own.
- **The directory of the focused pane's shell, `{ kind: "host_path" }`, as iTerm2's "reuse previous session's directory" does.**
  A new pane would start where the user works, but it needs the shell to report its directory with OSC 7, which few shells do without configuration.
  Worse, such a shell no longer runs in the environment, only at a path of its machine: in an environment whose workspace is not a plain directory of the host, such as a container, the same path may not exist or may hold other files.
