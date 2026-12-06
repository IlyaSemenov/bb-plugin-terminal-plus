// The stored record of each terminal tab, under the tab's ID in the plugin's key-value storage.

import * as z from "zod"

import { type Layout, layoutSchema } from "../../contracts/layout"
import type { KeyValueStorage } from "../storage"

/** What the server keeps of an open terminal tab. */
export interface TabRecord {
  /** The thread whose panel holds the tab. */
  threadId: string
  /** The environment where the tab's shells start. */
  environmentId: string
  layout: Layout
  /** When a window reported the tab closed, in milliseconds since the epoch, while bb has yet to confirm it. */
  closeRequestedAt?: number
}

const tabRecordSchema = z.object({
  threadId: z.string(),
  environmentId: z.string(),
  layout: layoutSchema,
  closeRequestedAt: z.number().optional(),
})

const TAB_PREFIX = "tab:"

/** The storage key of a terminal tab's record. */
function toTabKey(tabId: string) {
  return TAB_PREFIX + tabId
}

/** The stored records of the terminal tabs. */
export type TabStore = ReturnType<typeof createTabStore>

/** Creates the stored records of the terminal tabs over the plugin's key-value storage. */
export function createTabStore(kv: KeyValueStorage) {
  return {
    /** Lists the tabs whose records the server checks once at startup for pending closes. */
    async listIds() {
      return (await kv.list(TAB_PREFIX)).map(key => key.slice(TAB_PREFIX.length))
    },
    /** Reads a tab's record, or null when it has none; a record of another shape reads as none, and the tab starts over. */
    async read(tabId: string): Promise<TabRecord | null> {
      const parsed = tabRecordSchema.safeParse(await kv.get(toTabKey(tabId)))
      return parsed.success ? parsed.data : null
    },
    async write(tabId: string, record: TabRecord) {
      await kv.set(toTabKey(tabId), record)
    },
    async delete(tabId: string) {
      await kv.delete(toTabKey(tabId))
    },
  }
}
