// How bb's panel stores a terminal tab, which the app and the server both read: the ID of the tab's registration and its persisted params.

import * as z from "zod"

/** The ID under which the app registers the terminal tab, which bb's saved panel names as the tab's action. */
export const TERMINAL_TAB_ID = "terminal"

/** The ID of a terminal tab, which its persisted params carry. */
export const tabIdSchema = z.string().min(1).max(200)

/** Reads the tab ID of a terminal tab's persisted params: their `id`, when it is a string that `tabIdSchema` accepts, and null otherwise. */
export function parseTabId(params: unknown): string | null {
  if (typeof params !== "object" || params === null) return null
  const parsed = tabIdSchema.safeParse((params as Record<string, unknown>).id)
  return parsed.success ? parsed.data : null
}
