import { describe, expect, test } from "vitest"

import { createFakeBbError, createFakeTerminals } from "../testing/fake-terminals"

import { hasShellEnded, tryEndShell } from "./end"

describe("tryEndShell", () => {
  test.each(["running", "starting"] as const)("closes a shell that is %s", async status => {
    const terminals = createFakeTerminals()
    terminals.add("term_1", { status })
    expect(await tryEndShell(terminals, "term_1")).toBe("ended")
    expect(terminals.calls).toEqual(["get term_1", "close term_1"])
  })

  test("leaves a shell of a disconnected host alone, which bb would only mark as closed", async () => {
    const terminals = createFakeTerminals()
    terminals.add("term_1", { status: "disconnected" })
    expect(await tryEndShell(terminals, "term_1")).toBe("delayed")
    expect(terminals.calls).toEqual(["get term_1"])
  })

  test("reads a shell that has exited as ended without closing it", async () => {
    const terminals = createFakeTerminals()
    terminals.add("term_1", { status: "exited" })
    expect(await tryEndShell(terminals, "term_1")).toBe("ended")
    expect(terminals.calls).toEqual(["get term_1"])
  })

  test("resolves to unknown for a shell that bb has no record of", async () => {
    const terminals = createFakeTerminals()
    expect(await tryEndShell(terminals, "term_1")).toBe("unknown")
    // bb may drop the record between the two calls.
    terminals.add("term_2")
    terminals.closeFailure = createFakeBbError("terminal_not_found")
    expect(await tryEndShell(terminals, "term_2")).toBe("unknown")
  })

  test("counts a failure to reach bb as delayed", async () => {
    const terminals = createFakeTerminals()
    terminals.add("term_1")
    terminals.closeFailure = new Error("Could not reach the server")
    expect(await tryEndShell(terminals, "term_1")).toBe("delayed")
    terminals.getFailure = new Error("Could not reach the server")
    expect(await tryEndShell(terminals, "term_1")).toBe("delayed")
  })

  test("counts a close that leaves the shell running as delayed", async () => {
    const terminals = createFakeTerminals()
    terminals.add("term_1")
    const close = async () => terminals.sessions.get("term_1")!
    expect(await tryEndShell({ get: terminals.get, close }, "term_1")).toBe("delayed")
  })
})

describe("hasShellEnded", () => {
  test("tells a shell that exited or that bb does not know from one that may run", async () => {
    const terminals = createFakeTerminals()
    terminals.add("term_exited", { status: "exited" })
    terminals.add("term_running")
    terminals.add("term_disconnected", { status: "disconnected" })
    expect(await hasShellEnded(terminals, "term_exited")).toBe(true)
    expect(await hasShellEnded(terminals, "term_unknown")).toBe(true)
    expect(await hasShellEnded(terminals, "term_running")).toBe(false)
    expect(await hasShellEnded(terminals, "term_disconnected")).toBe(false)
  })

  test("counts a failure to ask as not ended", async () => {
    const terminals = createFakeTerminals()
    terminals.getFailure = new Error("Could not reach the server")
    expect(await hasShellEnded(terminals, "term_1")).toBe(false)
  })
})
