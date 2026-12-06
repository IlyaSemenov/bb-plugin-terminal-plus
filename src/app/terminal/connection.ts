// The line from one pane to its shell: bb's own terminal socket, which bb's terminal view uses too.
// Adapted from the MIT-licensed Terminals plugin by gpambrozio (https://github.com/gpambrozio/bb-plugins/tree/f3a97ba1edfe99d1959fb14abcafe8d4cc418946/terminals).

// The SDK lists, creates, resizes and closes terminals but has no streaming call, so output and input go through `/ws/terminals/<id>` on the page's origin (bb 0.51):
//
// - open with `?sinceSeq=<n>&outputAcks=1`; bb answers `attached`, replays its buffered output from `n` (at most the last 512 KB), then streams;
// - every `output` chunk has a sequence number, so a reconnect resumes after the last chunk received and drops duplicates;
// - a replay or a chunk that starts past the next sequence means bb no longer has the output between them;
// - `ack` with the next sequence once xterm has processed a chunk is bb's flow control;
// - `ping`/`pong` keep the line alive, `exited` ends it, and an `error` such as `terminal_not_found` means bb no longer has the session.

/** The state of a pane's line to its shell. */
export type ConnectionState = "connecting" | "live" | "offline" | "ended"

/** What the connection reports to its pane. */
export interface ConnectionOptions {
  terminalId: string
  /** Whether to keep what the user types before this connection first sees the session running: true for a pane's first connection to a shell this window has just started. */
  typeAhead: boolean
  /** Writes a chunk to the view and calls `processed` once the view has taken it in, which acknowledges it to bb. */
  write(bytes: Uint8Array, processed: () => void): void
  /** Reports output that bb no longer has, right before the chunk that follows it, so that the view can drop the state that output may have changed. */
  onGap(): void
  onState(state: ConnectionState): void
}

const OPEN = 1
const RECONNECT_DELAYS_MS = [100, 250, 500, 1000, 2000, 5000]
const HEARTBEAT_INTERVAL_MS = 15_000
const HEARTBEAT_TIMEOUT_MS = 45_000
/** bb takes at most 64 KiB per input message; stay well under it. */
const INPUT_CHUNK_BYTES = 32 * 1024
/** How long after its first keystroke type-ahead stays worth sending. */
const TYPE_AHEAD_MS = 5000
/** The most type-ahead kept, in bytes of input. */
const TYPE_AHEAD_BYTES = 64 * 1024
/** Errors that mean the session is over rather than that this attempt failed. */
const ENDED_ERRORS = new Set(["terminal_not_found", "terminal_exited", "terminal_closed"])

/** Builds bb's terminal socket URL on the page's own origin. */
function toSocketUrl(terminalId: string, sinceSeq: number) {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
  return `${protocol}//${window.location.host}/ws/terminals/${encodeURIComponent(terminalId)}?sinceSeq=${sinceSeq}&outputAcks=1`
}

/** A reconnecting connection to one bb terminal session. */
export class TerminalConnection {
  private readonly options: ConnectionOptions
  private socket: WebSocket | null = null
  private nextSeq = 0
  private attempts = 0
  /** How many connections in a row have stopped at a chunk they could not read, which keeps the back-off growing across their attaches. */
  private unreadable = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private lastPongAt = 0
  /** Whether the current socket has attached to a running session, the only time input is sent. */
  private live = false
  /** Input typed before this connection first sees the session running, such as right after a split focuses a new pane; null once it has, once the input has outgrown the type-ahead, or from the start without `typeAhead`. */
  private typeAhead: Uint8Array[] | null
  private typeAheadSince = 0
  private typeAheadBytes = 0
  private stopped = false

  constructor(options: ConnectionOptions) {
    this.options = options
    this.typeAhead = options.typeAhead ? [] : null
  }

  connect() {
    if (this.stopped || this.socket !== null) return
    const socket = new WebSocket(toSocketUrl(this.options.terminalId, this.nextSeq))
    this.socket = socket
    socket.onopen = () => {
      if (this.socket !== socket) return
      this.lastPongAt = Date.now()
      this.startHeartbeat(socket)
    }
    socket.onmessage = event => {
      if (this.socket === socket && typeof event.data === "string") this.handle(socket, event.data)
    }
    socket.onclose = () => {
      if (this.socket !== socket) return
      this.dropSocket()
      if (this.stopped) return
      this.options.onState("offline")
      this.scheduleReconnect()
    }
  }

  /** Sends what the user typed while the session is live; before this connection first sees it running, input is kept briefly with `typeAhead` and dropped without it, and later it is dropped while not live, when the shell may have moved on to another state. */
  sendInput(data: string) {
    this.sendBytes(new TextEncoder().encode(data))
  }

  /** Sends raw bytes, such as xterm's binary mouse reports, as `sendInput` sends text. */
  sendBytes(bytes: Uint8Array) {
    if (this.stopped || bytes.length === 0) return
    if (this.live && this.socket !== null && this.socket.readyState === OPEN)
      writeInput(this.socket, bytes)
    else this.keepTypeAhead(bytes)
  }

  /** Keeps input as type-ahead; input that outgrows it in size or time drops all of it, so that none of it is sent cut short. */
  private keepTypeAhead(bytes: Uint8Array) {
    const typeAhead = this.typeAhead
    if (typeAhead === null) return
    if (typeAhead.length === 0) this.typeAheadSince = Date.now()
    this.typeAheadBytes += bytes.length
    if (Date.now() - this.typeAheadSince > TYPE_AHEAD_MS || this.typeAheadBytes > TYPE_AHEAD_BYTES)
      this.typeAhead = null
    else typeAhead.push(bytes)
  }

  /** Closes the socket for good; the shell keeps running. */
  dispose() {
    this.stopped = true
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer)
    const socket = this.socket
    this.dropSocket()
    socket?.close(1000, "pane released")
  }

  private handle(socket: WebSocket, raw: string) {
    let message: Record<string, any>
    try {
      message = JSON.parse(raw)
    } catch {
      return
    }
    if (typeof message !== "object" || message === null) return
    switch (message.type) {
      case "attached": {
        const status = message.session?.status
        // A shell that is still starting keeps the back-off growing until it runs.
        if (status !== "starting") this.attempts = 0
        // A replay that starts later than asked lost its oldest output to bb's bound, which on the first attach is only scrollback the view never had.
        if (Number.isSafeInteger(message.replayStartSeq) && message.replayStartSeq > this.nextSeq) {
          if (this.nextSeq > 0) this.options.onGap()
          this.nextSeq = message.replayStartSeq
        }
        this.applyStatus(status)
        return
      }
      case "output": {
        const { seq, dataBase64 } = message.chunk ?? {}
        const valid = Number.isSafeInteger(seq) && typeof dataBase64 === "string"
        if (valid && seq < this.nextSeq) return
        // The next chunk would skip one that cannot be read for good, so the replay starts over from it.
        const bytes = valid ? decodeBase64(dataBase64) : null
        if (bytes === null) {
          this.unreadable += 1
          this.attempts = Math.max(this.attempts, this.unreadable - 1)
          this.retry(socket)
          return
        }
        this.unreadable = 0
        if (seq > this.nextSeq) this.options.onGap()
        this.nextSeq = seq + 1
        const acknowledged = this.nextSeq
        this.options.write(bytes, () => {
          if (this.socket === socket && socket.readyState === OPEN) {
            socket.send(JSON.stringify({ type: "ack", nextSeq: acknowledged }))
          }
        })
        return
      }
      case "session-updated":
        this.applyStatus(message.session?.status)
        return
      case "exited":
        this.finish()
        return
      case "error":
        // Any other error, such as a shell that is still starting, is worth another attempt.
        if (ENDED_ERRORS.has(message.code)) this.finish()
        else this.retry(socket)
        return
      case "pong":
        this.lastPongAt = Date.now()
        return
    }
  }

  /** Applies a status of the session; any other value, such as a missing one, changes nothing. */
  private applyStatus(status: unknown) {
    if (status === "exited") this.finish()
    else if (status === "disconnected" || status === "starting") {
      this.live = false
      this.options.onState(status === "starting" ? "connecting" : "offline")
    } else if (status === "running") {
      this.live = true
      this.sendTypeAhead()
      this.options.onState("live")
    }
  }

  /** Sends the type-ahead on the first running status this connection sees, unless its first keystroke is too old, and stops keeping it. */
  private sendTypeAhead() {
    const typeAhead = this.typeAhead
    this.typeAhead = null
    if (typeAhead === null || this.socket === null) return
    if (Date.now() - this.typeAheadSince > TYPE_AHEAD_MS) return
    for (const bytes of typeAhead) writeInput(this.socket, bytes)
  }

  private finish() {
    if (this.stopped) return
    this.dispose()
    this.options.onState("ended")
  }

  /** Drops this socket and reconnects with the usual back-off. */
  private retry(socket: WebSocket) {
    this.replace(socket, 4001, "retry", "connecting")
  }

  /** Closes this socket without waiting for its close event, shows `state`, and reconnects with the usual back-off. */
  private replace(socket: WebSocket, code: number, reason: string, state: ConnectionState) {
    this.dropSocket()
    socket.close(code, reason)
    if (this.stopped) return
    this.options.onState(state)
    this.scheduleReconnect()
  }

  private startHeartbeat(socket: WebSocket) {
    this.stopHeartbeat()
    this.heartbeat = setInterval(() => {
      if (this.socket !== socket || socket.readyState !== OPEN) return
      // Not left to onclose: the close event of a line that no longer answers comes only once the browser gives up on it.
      if (Date.now() - this.lastPongAt > HEARTBEAT_TIMEOUT_MS)
        this.replace(socket, 4000, "heartbeat timeout", "offline")
      else socket.send(JSON.stringify({ type: "ping" }))
    }, HEARTBEAT_INTERVAL_MS)
  }

  private stopHeartbeat() {
    if (this.heartbeat !== null) clearInterval(this.heartbeat)
    this.heartbeat = null
  }

  private dropSocket() {
    this.stopHeartbeat()
    const socket = this.socket
    this.socket = null
    this.live = false
    if (socket !== null) {
      socket.onopen = null
      socket.onmessage = null
      socket.onclose = null
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempts, RECONNECT_DELAYS_MS.length - 1)]
    this.attempts += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
  }
}

/** Sends input in messages that bb accepts. */
function writeInput(socket: WebSocket, bytes: Uint8Array) {
  for (let start = 0; start < bytes.length; start += INPUT_CHUNK_BYTES) {
    const dataBase64 = encodeBase64(bytes.subarray(start, start + INPUT_CHUNK_BYTES))
    socket.send(JSON.stringify({ type: "input", dataBase64 }))
  }
}

function encodeBase64(bytes: Uint8Array) {
  let binary = ""
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
  }
  return btoa(binary)
}

/** Decodes base64 into bytes, or returns null when `value` is not base64. */
function decodeBase64(value: string) {
  let binary: string
  try {
    binary = atob(value)
  } catch {
    return null
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}
