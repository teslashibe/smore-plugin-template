import type { Adapter } from "./core/types"

export const adapter: Adapter = {
  async discover(api) {
    const result = await api.call<{ agents: { id: string; name: string; createdAt: string }[] }>("smore_list_agents", {})
    return result.agents.map(row => ({
      id: row.id, title: row.name, timestamp: Date.parse(row.createdAt) || 0, context: "S’more Sample", fields: {},
    }))
  },
  async validate() {
    return "This example is for local review only."
  },
  preview(item) {
    return `${item.title}\n\n${item.body}`
  },
  async dispatch() {
    return { state: "blocked" }
  },
  async receipt() {
    return { state: "blocked" }
  },
  async draft(_api, item) {
    return item.body
  },
}
