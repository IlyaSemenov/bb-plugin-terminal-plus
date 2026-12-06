# Ending a shell whose host is disconnected

bb answers a close of a session whose host is disconnected with success, and never tells the host, so the server reads a shell's session before closing it, and leaves such a shell for later.

## Chosen design

`tryEndShell` of `src/server/shell/end.ts` reads the session and decides:

- A session that bb reports as exited counts as ended, whatever bb records of how.
- A session whose host is disconnected is not closed: bb would mark it as exited without telling the host, and would not close it when the host reconnects, so its process would run for good.
  Its end is delayed: the shell stays recorded as one to end, and a background service repeats the attempt with a growing pause until the host is back.
- A session that is starting or running is closed with `mode: "force"`, and counts as ended once the close answers it as exited.
  If the host disconnects between the status read and the close, bb can mark the session exited while its process survives on the host.
- A shell that bb has no record of, for which `tryEndShell` resolves to `unknown`, is given up: bb can no longer close it.
  bb's cleanup of old sessions drops only the records of exited ones, but a record also goes with its project, whatever the session's status.
  The exception is a shell whose start bb did not answer: for a minute after the shell was recorded as starting, `src/server/shell/ending.ts` goes on trying, since bb may still be creating it.

The window that asked for a close shows the IDs of the shells whose end is delayed.

## Alternatives

- **Trusting bb's answer to a close.**
  It is one call and no reading of bb's records, but closing a tab while its host is disconnected would leave every shell of it running for good, with no error.
- **Telling the user about a close that bb answered without the host's report of the exit.**
  bb also answers a close with success when the host does not answer it in time, and the shell's process may then still run.
  The user would learn of it, but bb's record of an exited session cannot tell such a close from one that the host confirmed: both may carry the reason of a requested close and no exit code, as a shell killed after ignoring the hangup does, and a host's daemon that shuts down reports its shells without a code too.
  A warning read from these fields would be wrong either way: silent for some shells left running, and shown for shells that have ended.
