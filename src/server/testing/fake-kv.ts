import type { KeyValueStorage } from "../storage"

/**
 * Creates an in-memory key-value storage over `data`, which a test hands to a second server to play a restart.
 * Once `writesLeft` writes have succeeded, every later write rejects, as the writes of a server that stopped never land.
 */
export function createFakeKv(data = new Map<string, unknown>()) {
  const kv = {
    data,
    writesLeft: Infinity,
    async get<T>(key: string) {
      return structuredClone(data.get(key)) as T | undefined
    },
    async set(key: string, value: unknown) {
      takeWrite()
      data.set(key, structuredClone(value))
    },
    async delete(key: string) {
      takeWrite()
      data.delete(key)
    },
    async list(prefix = "") {
      return [...data.keys()].filter(key => key.startsWith(prefix))
    },
  } satisfies KeyValueStorage & Record<string, unknown>

  function takeWrite() {
    if (kv.writesLeft <= 0) throw new Error("The server stopped")
    kv.writesLeft -= 1
  }

  return kv
}
