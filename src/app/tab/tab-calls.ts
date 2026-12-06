/** The last call about each tab that this window has made to the server, which the next one waits for. */
const calls = new Map<string, Promise<unknown>>()

/**
 * Makes a call about a tab once this window's earlier calls about it have been answered, so that the server gets them in the order they were made, such as a save of a layout after the split that it follows.
 * Returns the call; one that fails does not hold back the later ones.
 */
export function queueTabCall<T>(tabId: string, call: () => Promise<T>): Promise<T> {
  const earlier = calls.get(tabId) ?? Promise.resolve()
  const current = earlier.catch(() => undefined).then(call)
  calls.set(tabId, current)
  const settle = () => {
    if (calls.get(tabId) === current) calls.delete(tabId)
  }
  current.then(settle, settle)
  return current
}
