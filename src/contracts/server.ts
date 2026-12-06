import { defineRpcContract } from "@get-bb/plugin-sdk"
import * as z from "zod"

import { layoutSchema } from "./layout"
import { tabIdSchema } from "./tab"
import { MAX_COLS, MAX_ROWS } from "./terminal-size"

const idSchema = z.string().min(1).max(200)

/** The answer of an operation that failed, with the message of the failure's cause, which the caller shows or logs. */
const failedSchema = z.object({ status: z.literal("failed"), message: z.string() })

/**
 * The RPC contract of the server entry, which owns each terminal tab's layout and shells.
 * A layout that an answer carries is the tab's current one, which the caller shows from then on.
 * The exception is a change of sizes or focus that the caller has yet to save: when `openTab` answers a layout of the same panes, the caller saves its change again.
 * The app imports only its type: this module needs the SDK's server entry, which bb's build of the app does not have.
 */
export const serverContract = defineRpcContract({
  /**
   * Opens a tab and answers its layout without the panes whose shells have ended.
   * With `existingOnly`, an empty tab answers `closed` so a returning window can finish closing its panel tab.
   * A tab that is new, or whose shells have all ended, starts a shell, which `startedTerminalId` names, in `environmentId`, or when that is null, in the environment of the tab's earlier shells; `no-workspace` when there is neither.
   */
  openTab: {
    input: z.object({
      tabId: tabIdSchema,
      threadId: idSchema,
      environmentId: idSchema.nullable(),
      existingOnly: z.boolean().optional(),
    }),
    output: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("open"),
        layout: layoutSchema,
        startedTerminalId: z.string().nullable(),
      }),
      z.object({ status: z.literal("closed") }),
      z.object({ status: z.literal("no-workspace") }),
      failedSchema,
    ]),
  },
  /**
   * Saves the sizes and the focused pane of a tab's layout.
   * `conflict` when its tree differs in panes, order, or split direction, with the tab's layout; `closed` when the tab has none.
   */
  saveLayout: {
    input: z.object({ tabId: tabIdSchema, layout: layoutSchema }),
    output: z.discriminatedUnion("status", [
      z.object({ status: z.literal("saved") }),
      z.object({ status: z.literal("conflict"), layout: layoutSchema }),
      z.object({ status: z.literal("closed") }),
    ]),
  },
  /**
   * Starts a shell of `cols` by `rows` in a new pane that splits the pane of `sourceTerminalId`, and focuses it.
   * `source-gone` when the tab has no such pane; `too-deep` when its splits cannot nest further; `closed` when the tab has no layout.
   */
  splitPane: {
    input: z.object({
      tabId: tabIdSchema,
      sourceTerminalId: idSchema,
      direction: z.enum(["row", "column"]),
      cols: z.number().int().min(1).max(MAX_COLS),
      rows: z.number().int().min(1).max(MAX_ROWS),
    }),
    output: z.discriminatedUnion("status", [
      z.object({ status: z.literal("split"), layout: layoutSchema, terminalId: z.string() }),
      z.object({ status: z.literal("source-gone"), layout: layoutSchema }),
      z.object({ status: z.literal("too-deep") }),
      z.object({ status: z.literal("closed") }),
      failedSchema,
    ]),
  },
  /**
   * Removes a pane and ends its shell; a pane that the tab does not have counts as removed.
   * `tab-closed` when no pane is left: the caller closes its tab; `closed` when the tab has no layout.
   * `delayed` tells that the shell could not end for now, such as on a disconnected host, and that the server keeps trying to end it.
   */
  closePane: {
    input: z.object({ tabId: tabIdSchema, terminalId: idSchema }),
    output: z.discriminatedUnion("status", [
      z.object({ status: z.literal("open"), layout: layoutSchema, delayed: z.boolean() }),
      z.object({ status: z.literal("tab-closed"), delayed: z.boolean() }),
      z.object({ status: z.literal("closed") }),
    ]),
  },
  /**
   * Ends the shells of a tab that the user closed and forgets its layout.
   * `pending` when the server has recorded the close and will recheck it once the opening grace passes and bb has saved its panel.
   * A call with `pendingOnly` checks an existing report and answers `open` if the tab started over or stayed listed for the whole waiting period.
   * `not-open` when the tab has neither a layout nor delayed shells.
   * A failure to read the panel leaves an accepted report pending.
   * `delayedTerminalIds` are the shells that could not end for now and that the server keeps trying to end.
   */
  closeTab: {
    input: z.object({ tabId: tabIdSchema, pendingOnly: z.boolean().optional() }),
    output: z.discriminatedUnion("status", [
      z.object({ status: z.literal("closed"), delayedTerminalIds: z.array(z.string()) }),
      z.object({ status: z.literal("pending") }),
      z.object({ status: z.literal("open"), delayedTerminalIds: z.array(z.string()) }),
      z.object({ status: z.literal("not-open") }),
    ]),
  },
})
