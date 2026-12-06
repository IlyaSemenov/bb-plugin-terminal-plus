/** Returns the text of a failure to show the user: an error's message without its class name. */
export function toErrorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause)
}
