/** Names a new terminal tab: "Terminal", then "Terminal 2" and on, skipping the names of open tabs. */
export function toTabTitle(openTitles: ReadonlySet<string>) {
  if (!openTitles.has("Terminal")) return "Terminal"
  let number = 2
  while (openTitles.has(`Terminal ${number}`)) number += 1
  return `Terminal ${number}`
}
