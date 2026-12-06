import type { ShellsBackend, ShellSession } from "../shell/backend"

/** Creates an `Error` with a `code` field, the shape of the errors that bb's SDK throws for a failed request. */
export function createFakeBbError(code: string) {
  return Object.assign(new Error(code), { code })
}

/**
 * Creates a fake of bb's terminals that keeps a session per shell and records the calls made.
 * A test sets a session's status to play its host, and the failure fields to make a call reject.
 */
export function createFakeTerminals() {
  const sessions = new Map<string, ShellSession>()
  const fake = {
    sessions,
    /** The calls that reached bb, such as `close term_1`, in order. */
    calls: [] as string[],
    /** What each shell was created with. */
    created: [] as { id: string; environmentId: string; cols: number; rows: number }[],
    /** When set, `create` rejects with it; with `createsBeforeFailing`, after starting the shell all the same, as when bb's answer is lost. */
    createFailure: null as unknown,
    createsBeforeFailing: false,
    /** When set, `get` and `close` reject with them. */
    getFailure: null as unknown,
    closeFailure: null as unknown,
    /** Adds a session of `status`, as if a server before the test had started its shell. */
    add(terminalId: string, session: Partial<ShellSession> = {}) {
      sessions.set(terminalId, { status: "running", ...session })
    },

    async create({ id, scope, cols, rows }: Parameters<ShellsBackend["create"]>[0]) {
      fake.calls.push(`create ${id}`)
      if (sessions.has(id)) throw createFakeBbError("terminal_id_conflict")
      if (fake.createFailure !== null && !fake.createsBeforeFailing) throw fake.createFailure
      fake.add(id)
      fake.created.push({ id, environmentId: scope.environmentId, cols, rows })
      if (fake.createFailure !== null) throw fake.createFailure
    },

    async get({ terminalId }: { terminalId: string }) {
      fake.calls.push(`get ${terminalId}`)
      if (fake.getFailure !== null) throw fake.getFailure
      const session = sessions.get(terminalId)
      if (session === undefined) throw createFakeBbError("terminal_not_found")
      return { ...session }
    },

    async close({ terminalId }: { terminalId: string; mode: "force" }) {
      fake.calls.push(`close ${terminalId}`)
      if (fake.closeFailure !== null) throw fake.closeFailure
      const session = sessions.get(terminalId)
      if (session === undefined) throw createFakeBbError("terminal_not_found")
      sessions.set(terminalId, { status: "exited" })
      return { ...sessions.get(terminalId)! }
    },
  }
  return fake
}
