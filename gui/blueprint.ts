import type { Blueprint } from "./core/types"

export const blueprint: Blueprint = {
  id: "smore-plugin-template",
  name: "S’more Sample",
  role: "Draft review",
  slash: "/smore-sample",
  shortcut: "alt+shift+s",
  scopes: ["agents:read"],
  requiredTools: ["smore_list_agents"],
  permits: name => name === "smore_list_agents",
}
