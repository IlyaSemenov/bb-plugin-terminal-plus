/** Returns whether `cause` is bb's error of `code`, such as `terminal_not_found` for a terminal it does not know. */
export function hasErrorCode(cause: unknown, code: string) {
  return typeof cause === "object" && cause !== null && (cause as { code?: unknown }).code === code
}
