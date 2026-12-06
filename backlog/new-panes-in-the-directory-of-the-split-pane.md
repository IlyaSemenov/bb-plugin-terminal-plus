# New panes in the directory of the split pane

A new pane starts in the thread's workspace, not in the directory of the pane being split.
In iTerm2, a profile can use "Reuse previous session's directory" for new split panes.
Two things are missing in bb 0.51:

- the current directory of a shell: a terminal session reports only `initialCwd`, and neither its PID nor its current directory;
- a directory to start a shell in: `sdk.terminals.create` takes `cwd` only in the `host_path` scope, whose shell does not belong to the thread's environment.

## Preliminary decisions

- Learn a pane's directory from OSC 7: register an OSC 7 handler in xterm and keep the path of the last OSC 7 that each pane received.
- Start the new shell in the last directory that the pane being split reported; when that pane has reported none, start it in the workspace.
- Start it in the environment's scope with `start: { mode: "command" }` that changes to the directory and executes the user's shell, until bb takes `cwd` for the environment's scope.
- Ask bb to take `cwd` in the environment's scope and to report a session's current directory, which would work without OSC 7 for every shell.
- Update the README's line about where a new pane starts, and tell users how to enable OSC 7 in zsh.

## Open questions

- Whether `start: { mode: "command" }` runs its command through the user's shell, whether `exec` of an interactive login shell from it behaves like bb's own shell, and how bb titles and restarts such a session.
- Which paths to accept: the host part of OSC 7 can only filter out a message that names another host itself, since it comes from the terminal's output as the path does, and two machines may share a name.
- How to pass the path into the start command as data, so that no path can run code of its own.
- Whether a pane's path needs persisting: after a reload, bb's replay of the buffered output brings the last OSC 7 back, unless the 512 KB bound has dropped it.
