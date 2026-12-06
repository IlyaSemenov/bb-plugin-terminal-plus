# bb-plugin-terminal-plus Agent Guide

## Overview

A [bb](https://getbb.app) plugin that adds terminal tabs to a thread's side panel, each split into panes iTerm2-style.

Read [README.md](README.md) completely before changing the plugin's behavior, its supported bb versions, or user documentation.

Record a decision in [decisions/](decisions/README.md) when an alternative has a real advantage that the chosen design gives up, such as in DX, speed, or size, or looks better than it is and would be proposed again.
This includes a choice of implementation, such as how a function recognizes its argument.
Comment any other non-obvious choice beside its code with a reason of one clause.
Before changing a design that a decision records, read the decision, and update it with the change.
Follow the rules of its index.

Track work not done yet in [backlog/](backlog/README.md), and follow the rules of its index.

Read the relevant guide in [development/](development/README.md) before starting:

- [bb-sdk.md](development/bb-sdk.md) before using the bb Plugin SDK, bb's terminal socket, or changing the supported bb versions.
- [user-documentation.md](development/user-documentation.md) before changing user documentation.
- [releasing.md](development/releasing.md) before releasing a version.

Extend this guide only with stable, non-obvious conventions, architecture, contracts, workflows, and gotchas that most changes need; put those of one topic in a guide in development/, and list the guide in its index and above with the task that needs it.
Do not catalog files or restate information evident from their names and locations.

## Scope

- Keep source code in `src/`, split by where it runs, each directory with an `entry` file that `package.json` `bb` names:
  - `src/server/` for the bb server (`bb.server`);
  - `src/app/` for the bb frontend (`bb.app`).
- Keep an entry file to wiring: registrations that reference the modules holding components, hooks, handlers, and logic.
- Do not add `index` files.
- Keep an RPC contract between the app and the server in `src/contracts/`, named after the side that implements it, such as `server.ts`, and keep the schemas and rules that both sides share beside it.
- Name a directory of one concept in the singular, such as `split/`, and a directory of like items in the plural, such as `rules/`.
- Keep focused module tests beside their source: `foo.test.ts` tests `foo.ts`.
- Test each behavior at the lowest level that can check it: a helper directly, a module that combines helpers by its own unit tests.
- Keep a test of how several modules work together beside the module that combines them, or beside the modules it covers until such a module exists.
- Treat the `bb` manifest of `package.json`, the persisted tab params and layouts, and the supported bb versions as public contracts.

## Design

- With every change, look for refactorings that reduce the complexity of the code it touches, such as duplicated logic or a concept spread over several modules.
  Make those that ease the change, and propose the others in the final report, listed apart from its fixes.
- Give a domain rule or contract a function of its own at its first use, such as how a storage key is built or which values an option accepts, so that the next use finds it; move such a function to a module of its own when several modules use it.
  Do not extract code that only looks alike.
- Split a module when it holds several distinct concepts that read better apart.
- Before adding a helper, search for an existing one that does the same.
- Keep bb's terminal socket protocol, which bb does not document, inside `src/app/terminal/connection.ts`.
- Let only the server start and end shells and change a tab's panes: a window asks the server for the change and shows the layout that it answers.
- End a shell that a pane shows only on an explicit close by the user: closing its pane or its tab.
  Hiding the panel, switching threads, reloading bb, or losing the connection keeps it running.
- End the shells of a closed tab only once bb's saved panel no longer lists the tab, and not right after a window opened it.
- Record a shell before asking bb to start it and until the tab's record names it, and the shell of a closed pane or tab before changing the tab's record, so that a server that stops leaves a record of each.
- Never ask bb to close a shell while bb reports its host as disconnected: keep the shell recorded as one to end, and try again later.
- Keep a change of a tab's sizes or focused pane that fails to save, and save it again when the user retries, on the next change, and when the tab opens with the same panes; a layout of other panes that the server answers replaces it.
- Tell the user, in the window that asked for the close, the IDs of the shells that no pane shows and whose end is delayed.
- Match bb's own look by using bb's theme variables and the classes of bb's own components, such as its dividers, rather than colors or sizes of the plugin's own.

## Refactoring

- When moving or splitting code, move its tests to follow it.

## Documentation

- Write README and PLUGIN_OVERVIEW.md text for plugin users who do not know the implementation.
- When a change makes an existing statement false, fix that statement rather than add an explanation next to it.
- Add JSDoc to every exported declaration and to internal helpers whose contract, inputs, output, or failure behavior is not obvious.
- Add inline comments beside every non-obvious invariant, algorithmic choice, safety constraint, and intentionally limited behavior.
- Update nearby JSDoc and inline comments whenever the documented code changes, and remove comments that no longer apply.
- Do not narrate self-evident syntax or restate what a name already communicates.
- Describe a default only when readers need it to make a decision or avoid surprising behavior.
- Use One Sentence Per Line for connected prose, including JSDoc and code comments: do not wrap a sentence across lines.
- Keep semantically connected explanations as prose paragraphs, and use lists for separate assertions.
- Link a file of another repository by a tag or a commit, such as of the version you checked, never by a branch such as `main`, whose file changes.

## Tests

- Add a `describe` block where the file gives a reason for it: several APIs or behaviors in one file, or a fixture that belongs to some cases but not all.
  Name such a block after what it covers and keep its fixtures inside it.
- Distinguish several same-kind values by role rather than by order.
  When values differ only by order, number them with digits instead of ordinal words.
- Keep tests deterministic so a failure repeats on every run.
  Generate random inputs from an explicit seed and print the seed in failure messages so the failing input can be replayed.

## Checks

- Run the `test` script when behavior changes.
- Run the `types` script when types or TypeScript configuration change.
- Run the `build` script when the `bb` manifest, an entry, or the dependencies change.
- Check a change of the user workflow in a running bb: `npm run dev` rebuilds and reloads the installed plugin on every save.
