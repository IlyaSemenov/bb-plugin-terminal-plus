# User documentation

## Content

- Write user documentation as a guide to using the plugin in plain terms: what to do and what happens, not how it is implemented.
- Start each section from what users want to achieve, such as running a dev server beside an agent's thread, rather than from a description of the plugin or its concepts.
  Name only a task that users really have; when none fits, state plainly what the plugin does instead of inventing a task for a "To …" opening.
  Open with a short statement of the common case, and put details, alternatives, and edge cases after it.
- Open `README.md` and the `description` of `package.json`, which the GitHub repository's About repeats, with what Terminal Plus is, a plugin for bb, for readers who do not know bb; `PLUGIN_OVERVIEW.md` and `bb.description`, read inside bb, start from the task.
- Other things being equal, write the happy path as an instruction of what to do, such as "Press ⌘D to split the pane", rather than as a description of the plugin.
  This is a preference, not a rule: keep a description wherever it reads more clearly.
- Mention an edge case only when users must act differently because of it.
- Leave out what users see or expect anyway, such as colors, highlights, status messages, and where the focus goes.
  Leave out too what bb's own terminal does as well, such as shells that keep running while hidden, and what any split terminal does, such as panes side by side, a divider that resizes them, or a pane that closes with its shell.
  Do not present such behavior as an advantage, such as toggling the terminal from the keyboard, but do document the commands, keys, and gestures that users need to use the plugin.
- Keep `bb.description` of `package.json` and `PLUGIN_OVERVIEW.md` one claim in two lengths: update both in the same change.
  Follow the store listing rules of `bb plugin publish --check` for `PLUGIN_OVERVIEW.md`.
