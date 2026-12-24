# Showing the panes and the focused one

A user must see at a glance where each pane ends and which one gets the keys, even when the cursor is hidden and every pane shows the same output.

## Chosen design

- The divider is bb's own 1px line with a small rounded grip in its middle, faint until the pointer is over the divider, and a pointer grabs it within 12px.
- The pane of a split that has the keyboard shows a 2px bar in the accent color along its whole left edge, so that the bar also shows how far the pane reaches.
- No pane has the bar while the keyboard is elsewhere, such as in bb's composer.
- The other panes keep their full contrast, and a tab with a single pane has no bar.
- The accent is derived from bb's `--timeline-accent`, which bb's default theme and its built-in themes set to a color: 1.7 times its chroma, up to 0.17, and its hue turned by 10 degrees, which makes the default theme's muted blue a vivid one.
  An accent with more chroma than that, such as Catppuccin's in its light mode, keeps its own, since more would be beyond what screens show.

## Alternatives

- **bb's scrim over the panes without the focus.**
  It matches bb's own splits and needs no mark, but in a terminal dimmed text looks like older output rather than another pane.
- **A wide divider, such as a 5px bar.**
  It separates the panes more strongly, but it outweighs both the mark of the focused pane and the line between the chat and the side panel.
- **A gray bar in the pane used last while the keyboard is elsewhere.**
  It tells which pane gets the keyboard back, but it looks like a disabled control and adds weight when nothing in the tab has the keyboard.
- **A rounded bar with gaps above and below it.**
  It looks less like a border in another color, but at the pane's left edge it looks half attached, and it does not show how far the pane reaches.
- **A bar set off from the pane's left edge.**
  It looks like an element of its own, but next to the panel's border or a divider it makes a double line.
- **An outline around the focused pane.**
  It stands out more, but it adds a line on every side next to the dividers, and nested splits get noisy.
- **A title bar on each pane.**
  It has room for a name and buttons, but it takes a row from every pane in a side panel that is short of them.
- **`--ring` as the accent.**
  Its name fits focus, and it follows a theme's `--primary`, but both are black or gray in bb's default theme, where the bar would not stand out by its color.
- **`--timeline-accent` as it is.**
  It needs no color of the plugin's own, but in bb's default theme it is too muted for a bar of 2px.
- **The terminal's blue, `--ansi-4`.**
  It is a color of the theme and more vivid, but in the default light theme it is darker, and Dracula's is purple.
- **A fixed blue, such as Tailwind's `blue-600` and `blue-400`.**
  It is the most vivid, but it ignores the theme and clashes with those of other colors, such as Gruvbox.
