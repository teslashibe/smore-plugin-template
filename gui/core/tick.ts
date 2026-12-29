import type { Adapter, Contract, Lists, Source } from "./types"

export function Tick(api: Contract, adapter: Adapter, lists: Lists, current: () => boolean,
                     commit: (items: Source[]) => Promise<void>, delay: TaskLibrary["delay"],
                     failed: (error: unknown) => void) {
  let timer: TaskHandle | undefined
  let running: Promise<void> | undefined
  let disposed = false
  const active = () => !disposed && current()

  async function discover() {
    await api.tools()
    if (!active()) return
    const rows = await adapter.discover(api, lists)
    if (active()) await commit(rows.sort((a, b) => b.timestamp - a.timestamp).slice(0, lists.settings.maxItemsPerTick))
  }

  function now() {
    if (!active()) return Promise.resolve()
    running ??= discover().finally(() => { running = undefined })
    return running
  }

  function schedule() {
    timer?.cancel()
    const minutes = lists.settings.tickCadence
    if (disposed || !minutes) return
    timer = delay(minutes * 60, async () => {
      try { await now() } catch (error) { if (active()) failed(error) }
      schedule()
    })
  }
  return { now, schedule, dispose() { disposed = true; timer?.cancel() } }
}
