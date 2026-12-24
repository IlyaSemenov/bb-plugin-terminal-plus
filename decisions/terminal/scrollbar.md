# Slimming a pane's scrollbar

xterm draws its scrollbar as a square block 14px wide, which looks heavy next to the thin native scrollbars in the rest of bb.

## Chosen design

- A stylesheet draws the thumb as macOS draws bb's thin scrollbars: rounded, 6px wide, and 2px from the right edge of the 14px strip that xterm keeps for the scrollbar.
- The rest of the thumb is a transparent border, so the pointer still grabs it across the strip.
- The drag area of a divider between columns covers only the 2px beside the thumb, and reaches further into the empty padding of the pane on its right.
- The colors stay xterm's own: the terminal's foreground at 20%, which is also that of bb's scrollbars, and at 40% under the pointer.
- The styles depend on the class names of xterm's scrollbar, which xterm does not document, so an update of xterm may bring the wide thumb back.

## Alternatives

- **8px, the width in bb's `::-webkit-scrollbar` styles.**
  It looks like the size of bb's scrollbars, but bb also sets `scrollbar-width`, which makes Chromium ignore those styles and draw the native thin scrollbar.
- **A narrower strip, through the `width` of xterm's `overviewRuler` option.**
  It is a documented option, and it gives the text a few pixels more, up to one column.
  But it also turns on the overview ruler, a canvas over the scrollbar with a border line of its own, and it leaves the thumb square and harder to grab.
- **xterm's scrollbar as it is.**
  It needs no styles and matches bb's own terminal, but it is the heaviest element of a pane in a side panel.
