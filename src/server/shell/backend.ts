/** What the server reads of bb's record of a terminal session. */
export interface ShellSession {
  status: "starting" | "running" | "disconnected" | "exited"
}

/** The bb terminal calls that the server makes; `bb.sdk.terminals` satisfies them. */
export interface ShellsBackend {
  create(args: {
    id: string
    scope: { kind: "environment"; environmentId: string }
    cols: number
    rows: number
  }): Promise<unknown>
  get(args: { terminalId: string }): Promise<ShellSession>
  close(args: { terminalId: string; mode: "force" }): Promise<ShellSession>
}
