# Testing a tab's calls to the server

The tab's opening and the choice of where to put keyboard focus after a pane command still run inside `src/app/tab/terminal-tab.tsx`.
The save and close calls have focused tests in `src/app/tab/layout-saving.test.ts` and `src/app/tab/pane-close.test.ts`.

- Cover a close requested before the opening answers, including a failed opening, and focus moving away from a pane while its split is pending.
- Decide whether a divider moved while a split is under way keeps its place, which the split's answer puts back, and cover the choice.
