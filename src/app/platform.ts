// The platform that the window runs on, where it changes which keys and clicks mean what.

const platform = typeof navigator === "undefined" ? "" : navigator.platform

/** Whether the window runs on macOS or iOS, whose shortcuts take ⌘ where other platforms take Ctrl. */
export const isMac = /Mac|iPhone|iPad/.test(platform)

/** Whether xterm treats the window as macOS for its keys and clicks, by its own list of `navigator.platform` values, which leaves out `iPad` and `iPhone`. */
export const isXtermMac = ["Macintosh", "MacIntel", "MacPPC", "Mac68K"].includes(platform)
