// The plugin's settings, which the server defines for bb's settings page and the app reads.

import type { PluginSettingDescriptor } from "@get-bb/plugin-sdk"

/** The descriptors of the plugin's settings; their keys name the values that bb stores. */
export const settingDescriptors = {
  copyOnSelect: {
    type: "boolean",
    label: "Copy on select",
    description: "Copy text to the clipboard when you finish selecting it in a terminal.",
    default: true,
  },
} as const satisfies Record<string, PluginSettingDescriptor>

/**
 * Whether selecting text in a terminal copies it: true only when the setting values that bb reports, `undefined` while they load, have it on.
 * It copies nothing until bb reports the setting, whose default is on, so that a user who turned it off never has a selection copied.
 */
export function isCopyOnSelect(values: Readonly<Record<string, unknown>> | undefined): boolean {
  return values?.copyOnSelect === true
}
