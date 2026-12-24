# Terminal Plus for bb

Terminal Plus is a split terminal plugin for [bb](https://getbb.app), an agentic IDE for running coding agents.
Open terminal tabs in a thread's side panel and split each into panes iTerm2-style.

![A Terminal Plus tab in a thread's side panel, split into three panes](screenshots/light.png)

## Install

```sh
bb plugin install terminal-plus
```

Terminal Plus requires bb 0.51 or newer.

## Usage

Choose **Terminal Plus** in the menu of new tabs of a thread's side panel to open a terminal tab.
Or use the commands of the command palette:

- **Toggle terminal** shows the terminal tab you used last, or opens one when the thread has none.
  Run it again from a terminal to hide the side panel and return to the thread's message box.
- **New terminal** opens another terminal tab.

Their default shortcuts are <kbd>Ctrl+&#96;</kbd> and <kbd>Ctrl+Shift+&#96;</kbd>, on macOS too.

On macOS, <kbd>⌘T</kbd> and <kbd>⌘⇧T</kbd> are quicker to reach, and we recommend them.
They are not the defaults because bb gives them to its New panel tab and Reopen closed panel tab, and bb leaves a plugin's default unbound when it conflicts with another shortcut.
To use them, first rebind or clear those two commands in Settings → Keyboard, then bind "Terminal Plus: Toggle terminal" to <kbd>⌘T</kbd> and "Terminal Plus: New terminal" to <kbd>⌘⇧T</kbd>.

### Panes

Split a tab into panes and move between them with the keys of the focused pane:

- <kbd>⌘D</kbd> (<kbd>Ctrl+Shift+E</kbd> on Windows and Linux) splits the pane, with the new one on the right.
- <kbd>⌘⇧D</kbd> (<kbd>Ctrl+Shift+O</kbd>) splits the pane, with the new one below.
- <kbd>⌘W</kbd> (<kbd>Ctrl+Shift+W</kbd>) closes the pane.
- <kbd>⌘⌥</kbd> (<kbd>Ctrl+Alt</kbd>) with an arrow moves to the pane in that direction.

A new pane starts in the thread's workspace, not in the directory of the pane you split: bb does not yet tell a plugin which directory a shell has changed to.

The divider between two panes snaps to the middle as you drag it; double-click it to split the space evenly.

### Copy on select

Selecting text in a terminal copies it to the clipboard.
To turn this off, clear **Copy on select** in the settings of Terminal Plus under Settings → Installed plugins.

## Acknowledgements

The terminal's connection to bb and its theme are adapted from the Terminals plugin of [gpambrozio/bb-plugins](https://github.com/gpambrozio/bb-plugins/tree/f3a97ba1edfe99d1959fb14abcafe8d4cc418946/terminals), under the MIT license.
