import type { Item, Lists, Sample, Source } from "./types"

export function merge(saved: Item[], sources: Source[]): Item[] {
  const rows = new Map(saved.map(item => [item.id, item]))
  for (const source of sources) {
    if (!source.id.trim() || !Number.isFinite(source.timestamp)) continue
    const old = rows.get(source.id)
    if (old && (old.timestamp >= source.timestamp || old.approval || old.body || old.state !== "pending")) continue
    rows.set(source.id, { id: source.id, title: source.title, timestamp: source.timestamp,
      fields: { ...source.fields }, context: source.context, state: "pending", body: "" })
  }
  return [...rows.values()].sort((a, b) => b.timestamp - a.timestamp)
}

interface Files {
  lists: Lists
  queue: Item[]
  voice: Sample[]
}

type Disk = Pick<WorkspaceService, "ReadFileAsync" | "WriteFileAsync" | "StatAsync">

export function Ledger(disk: Disk, plugin: string, session: string, current: () => boolean) {
  if (!/^smore-[a-z0-9-]+$/.test(plugin) || !session) throw new Error("Missing session")
  const path = (kind: keyof Files) => `.opencode/${plugin}-${kind}.json`
  const versions = new Map<string, string>()
  let pending = Promise.resolve()
  function check() {
    if (!current()) throw new Error("Session changed")
  }

  async function snapshot(kind: keyof Files) {
    check()
    const file = path(kind)
    const stat = await disk.StatAsync(file)
    check()
    if (!stat.exists) return { sessions: {} as Record<string, unknown>, version: "" }
    const result = await disk.ReadFileAsync(file)
    check()
    if (result.error || !result.text) throw new Error("Couldn’t read drafts")
    const data = JSON.parse(result.text)
    if (data?.version !== 1 || !data.sessions || typeof data.sessions !== "object" || Array.isArray(data.sessions)) {
      throw new Error("Unknown file format")
    }
    const sessions: Record<string, unknown> = data.sessions
    return { sessions, version: JSON.stringify(sessions[session]) ?? "" }
  }

  async function read<K extends keyof Files>(kind: K, fallback: Files[K]): Promise<Files[K]> {
    await pending
    const { sessions, version } = await snapshot(kind)
    versions.set(kind, version)
    if (!version) return fallback
    const value = sessions[session] as Files[K]
    if (kind === "lists" ? !Array.isArray((value as Lists)?.sources) : !Array.isArray(value)) {
      throw new Error("Invalid saved data")
    }
    return value
  }

  function write<K extends keyof Files>(kind: K, value: Files[K]) {
    const version = JSON.stringify(value)
    const result = pending.then(async () => {
      const file = await snapshot(kind)
      if (file.version !== versions.get(kind)) throw new Error("Saved drafts changed. Reload before continuing.")
      file.sessions[session] = JSON.parse(version)
      check()
      const saved = await disk.WriteFileAsync(path(kind), JSON.stringify({ version: 1, sessions: file.sessions }), { createDirs: true })
      if (!saved.ok) throw new Error("Couldn’t save changes")
      versions.set(kind, version)
      check()
    })
    pending = result.catch(() => {})
    return result
  }
  return { read, write }
}
