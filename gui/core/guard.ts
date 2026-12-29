import type { Adapter, Contract, Item, Receipt, Settings } from "./types"

export function locked(item: Item) {
  return !!item.approval || item.state !== "pending"
}

export function skip(item: Item) {
  if (!locked(item)) item.state = "skipped"
}

export function reconcile(item: Item, answer: Receipt) {
  if (!item.approval || !["checking", "queued", "submitted"].includes(item.state)) return
  if (!answer || !["checking", "queued", "submitted", "sent", "blocked"].includes(answer.state)) return
  if (item.receiptId && answer.receiptId && item.receiptId !== answer.receiptId) return
  if (answer.state === "queued" && item.state === "submitted") return
  item.state = answer.state
  item.receiptId = answer.receiptId ?? item.receiptId
  item.detail = answer.detail
}

export function Guard(api: Contract, adapter: Adapter, save: () => Promise<void>, current: () => boolean) {
  const reviewing = new Set<string>()
  async function send(item: Item, settings: Settings, confirm: (preview: string) => Promise<boolean>) {
    if (!current() || locked(item) || reviewing.has(item.id)) return
    if (!item.body.trim()) return "Write a message first."
    reviewing.add(item.id)
    const before = JSON.stringify(item)
    const unchanged = () => current() && !locked(item) && before === JSON.stringify(item)
    try {
      await api.tools()
      if (!unchanged()) return
      const problem = await adapter.validate(api, item, settings)
      if (problem || !unchanged()) return problem
      const preview = adapter.preview(item)
      if (!preview.includes(item.body) || !preview.includes(item.title)) return "Check the recipient and full message."
      if (!await confirm(preview)) return
      if (!unchanged() || preview !== adapter.preview(item)) return "The draft changed. Review it again."
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
      item.approval = { key, preview, body: item.body }
      item.state = "checking"
      const approved = JSON.stringify(item)
      await save()
      if (!current() || approved !== JSON.stringify(item)) return
      try {
        const answer = await adapter.dispatch(api, JSON.parse(approved), key)
        if (current()) reconcile(item, answer)
      } catch {
        item.detail = "Delivery is uncertain. Check the receipt before taking any other action."
      }
      if (current()) await save()
    } finally {
      reviewing.delete(item.id)
    }
  }
  return { send }
}
