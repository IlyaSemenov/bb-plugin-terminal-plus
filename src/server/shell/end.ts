// Ends a shell through bb.

import { hasErrorCode } from "../bb-error"

import type { ShellsBackend, ShellSession } from "./backend"

/** How an attempt to end a shell came out: `ended` when nothing is left to try, as when bb reports the shell as exited, and `delayed` when the shell may still run and a later attempt may end it. */
export type EndOutcome = "ended" | "delayed"

/**
 * Tries to end a shell, and resolves to how it came out, or to `unknown` when bb has no record of the shell.
 * Never rejects: a failure to reach bb counts as `delayed`.
 */
export async function tryEndShell(
  terminals: Pick<ShellsBackend, "get" | "close">,
  terminalId: string,
): Promise<EndOutcome | "unknown"> {
  let session: ShellSession
  try {
    session = await terminals.get({ terminalId })
  } catch (cause) {
    return hasErrorCode(cause, "terminal_not_found") ? "unknown" : "delayed"
  }
  if (session.status === "exited") return "ended"
  // bb would mark a disconnected session as closed without telling its host, where the process would keep running.
  if (session.status === "disconnected") return "delayed"
  try {
    session = await terminals.close({ terminalId, mode: "force" })
  } catch (cause) {
    return hasErrorCode(cause, "terminal_not_found") ? "unknown" : "delayed"
  }
  return session.status === "exited" ? "ended" : "delayed"
}

/** Resolves to whether bb reports a shell as exited or has no record of it; a failure to ask counts as not ended. */
export async function hasShellEnded(terminals: Pick<ShellsBackend, "get">, terminalId: string) {
  try {
    return (await terminals.get({ terminalId })).status === "exited"
  } catch (cause) {
    return hasErrorCode(cause, "terminal_not_found")
  }
}
