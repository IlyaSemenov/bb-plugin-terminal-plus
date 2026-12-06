# Drawing a pane with WebGL

A pane draws its terminal with xterm's WebGL renderer, `@xterm/addon-webgl`, as bb's own terminal does.

## Chosen design

- Each pane loads the WebGL addon when its terminal opens.
  The renderer rounds the cell width down to whole device pixels, so a pane fits as many columns as bb's own terminal of the same width, and its text looks the same.
- When the browser has no WebGL, or takes a pane's context back and does not restore it within 3 seconds, such as when more panes hold one than it allows, the pane falls back to the DOM renderer and fits its columns to the DOM renderer's cells.

## Alternatives

- **xterm's DOM renderer, the default.**
  It adds nothing to the bundle, where the WebGL addon adds about 250 KB, 54 KB compressed, and it has no limit on the number of panes.
  But it draws each cell at the font's exact width, so its text runs wider than in bb's own terminal: with bb's font at a device pixel ratio of 1, a cell of 7.22 pixels instead of 7, and 84 columns instead of 87 in a pane 609 pixels wide.
  It is also slower on heavy output.
