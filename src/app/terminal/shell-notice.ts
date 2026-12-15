import { experimental_showErrorToast } from "@get-bb/plugin-sdk/app"

/** Tells the user the IDs of the shells that no pane shows and that could not end for now, which the server keeps trying to end. */
export function reportDelayedShells(terminalIds: string[]) {
  if (terminalIds.length === 0) return
  const shells = `${terminalIds.length > 1 ? "shells" : "shell"} ${terminalIds.join(", ")}`
  experimental_showErrorToast({
    error: new Error("Terminal Plus will retry automatically."),
    fallbackMessage: `Could not confirm that ${shells} exited`,
  })
}
