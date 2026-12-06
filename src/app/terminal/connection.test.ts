import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { type ConnectionState, TerminalConnection } from "./connection"

/** A socket that records what the connection sends and lets a test play bb's side. */
class FakeSocket {
  static all: FakeSocket[] = []
  readonly url: string
  readyState = 0
  closedWith: number | null = null
  sent: Record<string, unknown>[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeSocket.all.push(this)
  }

  open() {
    this.readyState = 1
    this.onopen?.()
  }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }

  /** Closes the socket as the browser does: its close event comes later. */
  close(code: number) {
    this.closedWith = code
    this.readyState = 3
    setTimeout(() => this.onclose?.(), 0)
  }

  /** Drops the line from bb's side. */
  drop() {
    this.readyState = 3
    this.onclose?.()
  }

  receive(message: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }

  attach(status: string, replayStartSeq?: number) {
    this.receive({ type: "attached", session: { status }, replayStartSeq })
  }

  output(seq: number, text: string) {
    this.receive({ type: "output", chunk: { seq, dataBase64: btoa(text) } })
  }

  sentOfType(type: string) {
    return this.sent.filter(message => message.type === type)
  }

  /** The input that reached bb, its bytes joined across messages and decoded as UTF-8. */
  input() {
    const binary = this.sentOfType("input")
      .map(message => atob(message.dataBase64 as string))
      .join("")
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)))
  }
}

const GAP = "<gap>"

/** Connects to a fake bb, with the view's writes held until the test processes them when `holdWrites` is set; `written` marks each gap with `GAP`. */
function connect({ typeAhead = true, holdWrites = false } = {}) {
  const states: ConnectionState[] = []
  const written: string[] = []
  const pendingWrites: (() => void)[] = []
  const connection = new TerminalConnection({
    terminalId: "term",
    typeAhead,
    write: (bytes, processed) => {
      written.push(new TextDecoder().decode(bytes))
      if (holdWrites) pendingWrites.push(processed)
      else processed()
    },
    onGap: () => written.push(GAP),
    onState: state => states.push(state),
  })
  connection.connect()
  const socket = FakeSocket.all.at(-1)!
  socket.open()
  return { connection, socket, states, written, pendingWrites }
}

beforeEach(() => {
  FakeSocket.all = []
  vi.useFakeTimers()
  vi.stubGlobal("WebSocket", FakeSocket)
  vi.stubGlobal("window", { location: { protocol: "http:", host: "bb" } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("input", () => {
  test("goes to a running session", () => {
    const { connection, socket } = connect()
    socket.attach("running")
    connection.sendInput("ls\r")
    expect(socket.input()).toBe("ls\r")
  })

  test("keeps a multibyte character whole across the messages of a long paste", () => {
    const { connection, socket } = connect()
    socket.attach("running")
    // 32 KiB of input per message, so the two-byte ж spans the first boundary.
    const paste = `${"x".repeat(32 * 1024 - 1)}ж€${"y".repeat(10)}`
    connection.sendInput(paste)
    expect(socket.sentOfType("input").length).toBeGreaterThan(1)
    expect(socket.input()).toBe(paste)
  })

  test("delivers queued input when the first running status arrives", () => {
    const { connection, socket } = connect()
    connection.sendInput("l")
    socket.attach("starting")
    connection.sendInput("s\r")
    expect(socket.input()).toBe("")
    socket.receive({ type: "session-updated", session: { status: "running" } })
    expect(socket.input()).toBe("ls\r")
  })

  test("typed before the first running status reaches the session whole at the type-ahead's bounds", () => {
    const { connection, socket } = connect()
    const paste = "x".repeat(64 * 1024)
    connection.sendInput(paste)
    vi.advanceTimersByTime(5000)
    socket.attach("running")
    expect(socket.input()).toBe(paste)
  })

  test("typed before the first running status is dropped whole when its first keystroke is too old", () => {
    const { connection, socket } = connect()
    connection.sendInput("l")
    vi.advanceTimersByTime(6000)
    connection.sendInput("s\r")
    socket.attach("running")
    expect(socket.input()).toBe("")
  })

  test("typed before the first running status is dropped when the status comes too late", () => {
    const { connection, socket } = connect()
    connection.sendInput("ls\r")
    vi.advanceTimersByTime(5001)
    socket.attach("running")
    expect(socket.input()).toBe("")
  })

  test("typed before the first running status is dropped whole when it outgrows the type-ahead", () => {
    const { connection, socket } = connect()
    connection.sendInput("echo ")
    connection.sendInput("x".repeat(70 * 1024))
    connection.sendInput("\r")
    socket.attach("running")
    expect(socket.input()).toBe("")
  })

  test("typed before the first running status of a shell that ran before is dropped", () => {
    const { connection, socket } = connect({ typeAhead: false })
    connection.sendInput("ls\r")
    socket.attach("running")
    connection.sendInput("pwd\r")
    expect(socket.input()).toBe("pwd\r")
  })

  test("is dropped while a session that ran is disconnected", () => {
    const { connection, socket } = connect()
    socket.attach("running")
    socket.receive({ type: "session-updated", session: { status: "disconnected" } })
    connection.sendInput("ls\r")
    socket.receive({ type: "session-updated", session: { status: "running" } })
    expect(socket.input()).toBe("")
  })

  test("waits for a running status rather than a message without one", () => {
    const { connection, socket, states } = connect()
    socket.attach("starting")
    socket.receive({ type: "session-updated", session: {} })
    connection.sendInput("ls\r")
    expect(socket.input()).toBe("")
    expect(states.at(-1)).toBe("connecting")
    socket.receive({ type: "session-updated", session: { status: "running" } })
    expect(socket.input()).toBe("ls\r")
  })
})

describe("output", () => {
  test("acknowledges a chunk only once the view has processed it", () => {
    const { socket, pendingWrites } = connect({ holdWrites: true })
    socket.attach("running")
    socket.output(0, "a")
    expect(socket.sentOfType("ack")).toEqual([])
    pendingWrites.shift()!()
    expect(socket.sentOfType("ack")).toEqual([{ type: "ack", nextSeq: 1 }])
  })

  test("writes a duplicate chunk only once", () => {
    const { socket, written } = connect()
    socket.attach("running")
    socket.output(0, "a")
    socket.output(0, "a")
    socket.output(1, "b")
    expect(written).toEqual(["a", "b"])
  })

  describe("gap", () => {
    test("is reported right before a chunk that skips output", () => {
      const { socket, written } = connect()
      socket.attach("running")
      socket.output(0, "a")
      socket.output(2, "c")
      expect(written).toEqual(["a", GAP, "c"])
    })

    test("is reported right before a replay that starts past the output received", () => {
      const { socket, written } = connect()
      socket.attach("running")
      socket.output(0, "a")
      socket.drop()
      vi.advanceTimersByTime(100)
      const next = FakeSocket.all.at(-1)!
      next.open()
      next.attach("running", 3)
      next.output(3, "d")
      expect(written).toEqual(["a", GAP, "d"])
    })

    test("is not reported for the scrollback that the first replay leaves out", () => {
      const { socket, written } = connect()
      socket.attach("running", 5)
      socket.output(5, "f")
      expect(written).toEqual(["f"])
    })
  })

  test.each([
    ["whose data is not base64", { seq: 1, dataBase64: "%" }],
    ["whose chunk has no data", { seq: 1 }],
    ["whose sequence number is not an integer", { seq: 1.5, dataBase64: btoa("b") }],
    ["whose chunk has no sequence number", { dataBase64: btoa("b") }],
    ["with no chunk", undefined],
  ])("reconnects from an output message %s rather than skip it", (_, chunk) => {
    const { socket, written } = connect()
    socket.attach("running")
    socket.output(0, "a")
    socket.receive({ type: "output", chunk })
    socket.output(2, "c")
    expect(written).toEqual(["a"])
    vi.advanceTimersByTime(100)
    expect(FakeSocket.all).toHaveLength(2)
    expect(new URL(FakeSocket.all[1]!.url).searchParams.get("sinceSeq")).toBe("1")
  })

  test("backs off further each time the same chunk cannot be decoded", () => {
    connect()
    for (const delay of [100, 250, 500]) {
      const socket = FakeSocket.all.at(-1)!
      if (socket.readyState === 0) socket.open()
      socket.attach("running")
      socket.receive({ type: "output", chunk: { seq: 0, dataBase64: "%" } })
      const sockets = FakeSocket.all.length
      vi.advanceTimersByTime(delay - 1)
      expect(FakeSocket.all).toHaveLength(sockets)
      vi.advanceTimersByTime(1)
      expect(FakeSocket.all).toHaveLength(sockets + 1)
    }
  })

  test("resets the retry delay after a readable chunk", () => {
    const { socket } = connect()
    socket.attach("running")
    socket.receive({ type: "output", chunk: { seq: 0, dataBase64: "%" } })
    vi.advanceTimersByTime(100)
    const next = FakeSocket.all.at(-1)!
    next.open()
    next.attach("running")
    next.output(0, "a")
    next.receive({ type: "output", chunk: { seq: 1, dataBase64: "%" } })
    vi.advanceTimersByTime(99)
    expect(FakeSocket.all).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.all).toHaveLength(3)
  })

  test("ignores a message that is not an object", () => {
    const { socket, written } = connect()
    socket.onmessage?.({ data: "null" })
    socket.attach("running")
    socket.output(0, "a")
    expect(written).toEqual(["a"])
  })
})

describe("reconnecting", () => {
  test("resumes after the last chunk received once the line drops", () => {
    const { socket, states } = connect()
    socket.attach("running")
    socket.output(0, "a")
    socket.output(1, "b")
    socket.drop()
    expect(states.at(-1)).toBe("offline")
    vi.advanceTimersByTime(100)
    expect(FakeSocket.all).toHaveLength(2)
    expect(new URL(FakeSocket.all[1]!.url).searchParams.get("sinceSeq")).toBe("2")
  })

  test("closes a line whose pongs stop and reconnects without waiting for its close event", () => {
    const { socket, states } = connect()
    socket.attach("running")
    vi.advanceTimersByTime(15_000)
    expect(socket.sentOfType("ping")).toHaveLength(1)
    // A line that no longer answers delivers no close event.
    socket.close = code => {
      socket.closedWith = code
    }
    vi.advanceTimersByTime(45_000)
    expect(socket.closedWith).toBe(4000)
    expect(states.at(-1)).toBe("offline")
    vi.advanceTimersByTime(100)
    expect(FakeSocket.all).toHaveLength(2)
  })

  test("keeps a line whose pongs come", () => {
    const { socket } = connect()
    socket.attach("running")
    for (let beat = 0; beat < 4; beat += 1) {
      vi.advanceTimersByTime(15_000)
      socket.receive({ type: "pong" })
    }
    expect(socket.closedWith).toBeNull()
  })

  test("retries an error that does not end the session", () => {
    const { socket, states } = connect()
    socket.receive({ type: "error", code: "terminal_not_running" })
    expect(states.at(-1)).toBe("connecting")
    vi.advanceTimersByTime(100)
    expect(FakeSocket.all).toHaveLength(2)
  })

  test("stops for good on an error that ends the session", () => {
    const { socket, states } = connect()
    socket.receive({ type: "error", code: "terminal_not_found" })
    expect(states.at(-1)).toBe("ended")
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.all).toHaveLength(1)
  })

  test("does not reconnect once disposed", () => {
    const { connection, socket } = connect()
    socket.attach("running")
    socket.drop()
    connection.dispose()
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.all).toHaveLength(1)
  })
})
