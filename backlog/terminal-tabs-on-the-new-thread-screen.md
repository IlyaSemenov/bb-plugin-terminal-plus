# Terminal tabs on the New thread screen

A terminal tab on the New thread screen, whose shells start in the directory of the selected project's default checkout, `{ kind: "host_path" }` of `sdk.terminals.create`, since the screen has no environment yet.

Blocked by two issues of bb:

- [get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942): bb does not tell a plugin that the user closed its tab, and the screen has no thread header to hold the close watcher, so closing a tab there would leave its shells running.
- [get-bb/bb#8943](https://github.com/get-bb/bb/issues/8943): the screen's panel shows every terminal session in the project's directory as a terminal tab of bb's own, so each pane would show a second time.

Once both are fixed:

- Register the tab with `experimental_newThreadPanelAction`, and add `host_path` back to the scopes of the layout.
- Decide what happens to the tab and its shells when the first message turns the screen into a thread.
- Make Toggle terminal and New terminal available on the screen, whose `threadId` is null, and give the screen a key of its own in Toggle's history of used tabs.
