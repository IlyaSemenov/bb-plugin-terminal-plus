/** Creates a promise that a test resolves later, to hold back an answer or an earlier call. */
export function createHeld<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(resolvePromise => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}
