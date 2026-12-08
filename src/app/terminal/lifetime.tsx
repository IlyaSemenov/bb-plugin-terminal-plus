// The owner of this window's terminals for as long as this copy of the plugin's app is loaded.

import { useSettings } from "@get-bb/plugin-sdk/app"
import { useEffect } from "react"

import { isCopyOnSelect } from "../../contracts/settings"

import { applyThemeToAll, releaseAllLiveTerminals, setCopyOnSelect } from "./live-terminal"

/**
 * Renders nothing for as long as this copy of the app is loaded: its unmount means bb reloaded or disabled the plugin, when this copy's sockets must close.
 * It also re-reads bb's theme into the terminals when the document's theme attributes change, and keeps their copy on select up to date with the plugin's settings.
 */
export function TerminalsLifetime() {
  const copyOnSelect = isCopyOnSelect(useSettings().values)
  useEffect(() => setCopyOnSelect(copyOnSelect), [copyOnSelect])

  useEffect(() => {
    const observer = new MutationObserver(() => applyThemeToAll())
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    })
    return () => {
      observer.disconnect()
      releaseAllLiveTerminals()
    }
  }, [])
  return null
}
