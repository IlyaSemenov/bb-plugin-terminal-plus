/** The key-value storage calls that the server makes; `bb.storage.kv` satisfies them. */
export interface KeyValueStorage {
  get<T>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  /** Lists the keys that start with `prefix`. */
  list(prefix?: string): Promise<string[]>
}
