import { test, expect, mock } from "bun:test"
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { blueprint } from "../gui/blueprint.ts"
import { adapter } from "../gui/adapter.ts"
import type { Adapter, Blueprint, Teammate } from "../gui/core/types.ts"
import { check, files, manifest } from "../scripts/check-rules.ts"
import { scaffold, syncCore, syncShared } from "../scripts/scaffold.ts"
import { syncCamp } from "../scripts/sync-camp.ts"

const root = resolve(import.meta.dir, "..")
const read = (file: string) => readFileSync(file, "utf8")
const options = { name: 'S’more "Lake"', id: "smore-lake", command: "smore-lake", role: "Community review" }

test("mount registers a panel, commands and an optional teammate and isolates manual drafts across sessions", async () => {
  const ui = new Proxy({}, { get: (_, name) => (...args: unknown[]) => ({ name, args }) })
  mock.module("@opencode/plugin", () => ({ default: { defineWindow: (setup: unknown) => setup } }))
  mock.module("@opencode/ui", () => ({ default: ui }))
  const { mountPlugin } = await import("../gui/core/runtime.ts")
  const previous = Object.getOwnPropertyDescriptor(globalThis, "task")
  Object.defineProperty(globalThis, "task", { configurable: true, value: { delay: () => { throw new Error("Unrequested timer") } } })
  try {
    let panel!: PanelSpec
    let sidebar!: { at: string; render(view: View): unknown }
    let route!: () => void
    let providerChanged!: () => void
    let dispose!: () => void
    let session = "one"
    let directory = "/local"
    let serverId = "local"
    const opens: string[] = []
    const saved = new Map<string, string>()
    const commands: CommandSpec[] = []
    const events: unknown[] = []
    const registration: Teammate = { id: "lake", name: "Lake", pluginId: "smore-lake", role: "Community",
      faceSvg: '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>', line: "Review", says: "Ready",
      panelId: "smore-lake:main", slash: "/smore-lake", requiresSmoreAuth: true, jobs: [] }
    const team = {
      register(value: Teammate) { events.push(value); return "handle" },
      setBadge(handle: string, count: number) { events.push([handle, count]) },
      unregister(handle: string) { events.push(handle) },
    }
    const services: Record<string, unknown> = {
      Contracts: { Use: (id: string) => {
        if (id === "camp.smore.mcp") return { Get: () => null, Changed: { Connect() {} } }
        expect(id).toBe("camp.teammates")
        return { Get: () => team, Changed: { Connect: (f: () => void) => {
          const previous = providerChanged
          providerChanged = () => { previous?.(); f() }
        } } }
      } },
      Sessions: { Routed: () => ({ id: session, serverId, directory }),
        RoutedChanged: { Connect: (f: () => void) => { route = f } } },
      Layout: { PanelState: () => "visible", OpenPanel: (id: string) => opens.push(id) },
      Server: { IsLocal: () => true },
      Workspace: {
        StatAsync: async (path: string) => ({ exists: saved.has(path) }),
        ReadFileAsync: async (path: string) => ({ text: saved.get(path) }),
        WriteFileAsync: async (path: string, text: string) => { saved.set(path, text); return { ok: true } },
      },
      Secrets: { Available: () => true, GetAsync: async () => null },
      Dialog: { PromptAsync: async () => "A private draft" },
    }
    const ctx = {
      GetService: (name: string) => services[name],
      CreateSignal: () => ({ Fire() {}, Version: () => 1 }),
      CreateEditor: () => ({ Text: () => "", SetText() {}, Changed: { Connect() {} }, KeyPressed: { Connect() {} } }),
      AddPanel: (spec: PanelSpec) => { panel = spec }, AddSlot: (spec: typeof sidebar) => { sidebar = spec },
      AddCommand: (spec: CommandSpec) => commands.push(spec),
      Disposing: { Connect: (f: () => void) => { dispose = f } },
    } as unknown as WindowContext
    const testSpec: Blueprint = { ...blueprint, id: registration.pluginId, slash: registration.slash, teammate: registration }
    const setup = mountPlugin(testSpec, adapter) as unknown as (ctx: WindowContext) => void
    setup(ctx)
    const settle = () => new Promise<void>(resolve => setImmediate(resolve))
    await settle()
    expect(panel.id).toBe("main")
    expect(sidebar.at).toBe("sidebar.section")
    expect(commands.map(command => command.bind)).toEqual([testSpec.shortcut, "mod+alt+m"])
    expect(commands[0].slash).toEqual({ name: "smore-lake" })
    expect(events).toEqual([registration, ["handle", 0]])
    const render = () => panel.render!({ dark: false } as View, {} as PanelProps)
    async function press(key: string) {
      let action: (() => void) | undefined
      JSON.stringify(render(), (_, value) => {
        if (value?.key === key) action = value.onPress
        return value
      })
      expect(action).toBeDefined()
      action!()
      await settle()
    }
    await press("manual")
    await press("new")
    expect(JSON.stringify(render())).toContain("A private draft")
    expect(events.at(-1)).toEqual(["handle", 1])
    providerChanged()
    expect(events.slice(-3)).toEqual(["handle", registration, ["handle", 1]])
    const old = sidebar.render({ dark: false } as View) as { args: [{ onPress(): void }] }
    old.args[0].onPress()
    expect(opens).toEqual(["main"])
    for (const [id, dir, visible] of [["two", "/local", false], ["one", "/other", false], ["one", "/local", true]] as const) {
      session = id
      directory = dir
      route()
      await settle()
      await press("manual")
      expect(JSON.stringify(render()).includes("A private draft")).toBe(visible)
    }
    old.args[0].onPress()
    expect(opens).toEqual(["main"])
    serverId = "remote"
    route()
    await settle()
    expect(JSON.stringify(render())).toContain("Open a local session")
    dispose()
    expect(events.at(-1)).toBe("handle")
    const count = events.length
    providerChanged()
    route()
    expect(events.length).toBe(count)
    expect(JSON.stringify(events)).not.toContain("A private draft")
  } finally {
    if (previous) Object.defineProperty(globalThis, "task", previous)
    else Reflect.deleteProperty(globalThis, "task")
    mock.restore()
  }
})

async function signedIn(channel: Adapter, check: (fixture: {
  panel: PanelSpec
  settle(): Promise<void>
  visible(value: boolean): void
  timers: Set<() => Promise<void>>
  saved: Map<string, string>
  lookups: string[]
}) => Promise<void>, cadence = 0) {
  const ui = new Proxy({}, { get: (_, name) => (...args: unknown[]) => ({ name, args }) })
  mock.module("@opencode/plugin", () => ({ default: { defineWindow: (setup: unknown) => setup } }))
  mock.module("@opencode/ui", () => ({ default: ui }))
  const { mountPlugin } = await import("../gui/core/runtime.ts")
  const previous = Object.getOwnPropertyDescriptor(globalThis, "task")
  const timers = new Set<() => Promise<void>>()
  Object.defineProperty(globalThis, "task", { configurable: true, value: {
    delay(seconds: number, run: () => Promise<void>) {
      expect(seconds).toBe(cadence * 60)
      timers.add(run)
      return { cancel() { timers.delete(run) } }
    },
  } })
  try {
    let panel!: PanelSpec
    let dispose!: () => void
    let visible = true
    const saved = new Map<string, string>()
    const lookups: string[] = []
    const spec = { ...blueprint, teammate: undefined, requiredTools: [], scopes: ["example:read", "example:write"],
      permits: (name: string) => name === "smore_lookup_example" }
    const workspace = "11111111-2222-3333-4444-555555555555"
    const scope = JSON.stringify(["local", "/one", "session", workspace])
    saved.set(`.opencode/${spec.id}-lists.json`, JSON.stringify({
      version: 1, sessions: { [scope]: { settings: { tickCadence: cadence }, sources: ["watch"] } },
    }))
    const services: Record<string, unknown> = {
      Contracts: { Use: () => ({ Get: () => undefined, Changed: { Connect() {} } }) },
      Sessions: { Routed: () => ({ id: "session", serverId: "local", directory: "/one" }), RoutedChanged: { Connect() {} } },
      Server: { IsLocal: () => true },
      Layout: { PanelState: () => visible ? "visible" : "closed" },
      Workspace: {
        StatAsync: async (path: string) => ({ exists: saved.has(path) }),
        ReadFileAsync: async (path: string) => ({ text: saved.get(path) }),
        WriteFileAsync: async (path: string, text: string) => { saved.set(path, text); return { ok: true } },
      },
      Secrets: { Available: () => true, GetAsync: async () => JSON.stringify({
        resource: "https://app.makesmores.com/api/v1/mcp", workspace,
        client: "sample", access: "sample", refresh: "sample", scopes: spec.scopes,
      }) },
      Http: { FetchAsync: async (request: HttpRequest) => {
        const { method, id, params } = request.json
        if (method === "tools/call") {
          expect(params.name).toBe("smore_lookup_example")
          lookups.push(params.name)
        } else expect(method).toBe("tools/list")
        const result = method === "tools/list" ? { tools: [{ name: "smore_lookup_example", inputSchema: { type: "object" } }] } :
          { isError: true, content: [{ type: "text", text: "charge_pending: private details" }] }
        return { status: 200, json: { id, jsonrpc: "2.0", result } }
      } },
    }
    const ctx = {
      GetService: (name: string) => services[name], CreateSignal: () => ({ Fire() {}, Version() {} }),
      CreateEditor() {
        let value = ""
        let changed = () => {}
        return { Text: () => value, SetText(text: string) { value = text; changed() },
          Changed: { Connect(f: () => void) { changed = f } }, KeyPressed: { Connect() {} } }
      },
      AddPanel: (value: PanelSpec) => { panel = value }, AddCommand() {}, AddSlot() {},
      Disposing: { Connect: (f: () => void) => { dispose = f } },
    } as unknown as WindowContext
    const setup = mountPlugin(spec, channel) as unknown as (ctx: WindowContext) => void
    setup(ctx)
    const settle = () => new Promise<void>(resolve => setImmediate(resolve))
    await settle()
    try { await check({ panel, settle, visible(value) { visible = value }, timers, saved, lookups }) }
    finally { dispose() }
  } finally {
    if (previous) Object.defineProperty(globalThis, "task", previous)
    else Reflect.deleteProperty(globalThis, "task")
    mock.restore()
  }
}

test("a pending lookup charge stops scheduled checks and persists manual mode without retrying", async () => {
  await signedIn({ ...adapter, discover: api => api.call("smore_lookup_example", {}) },
    async ({ panel, settle, timers, saved, lookups }) => {
      expect(timers.size).toBe(1)
      await [...timers][0]()
      await settle()
      expect(lookups).toEqual(["smore_lookup_example"])
      expect(timers.size).toBe(0)
      const { sessions } = JSON.parse(saved.get(`.opencode/${blueprint.id}-lists.json`)!)
      const [lists] = Object.keys(sessions).map(key => sessions[key])
      expect(lists.settings.tickCadence).toBe(0)
      expect(lists.sources).toEqual(["watch"])
      const rendered = JSON.stringify(panel.render!({ dark: false } as View, {} as PanelProps))
      expect(rendered).toContain("Verify the charge")
      expect(rendered).not.toContain("private details")
    }, 3)
})

test("the full message and rules scroll separately from the editor and stale confirmations cannot submit", async () => {
  const sent: string[] = []
  const message = "Line 1\n" + "Long message. ".repeat(2600) + "\nFinal line"
  const notice = "Community rules\n" + "Guideline\n".repeat(150)
  const channel: Adapter = {
    ...adapter,
    async discover() { return [{ id: "target", title: "Recipient", fields: {}, context: "", timestamp: 10 }] },
    async validate() { return { notice } },
    preview: row => `${row.title}\n\n${row.body}`,
    async dispatch(_api, row) {
      sent.push(row.approval!.preview)
      return { state: "sent", receiptId: "confirmed" }
    },
  }
  await signedIn(channel, async ({ panel, settle, visible, lookups }) => {
    function render() {
      const actions = new Map<string, () => void>()
      const texts: string[] = []
      let editor!: Editor
      let scroll = false
      JSON.stringify(panel.render!({ dark: false } as View, {} as PanelProps), (_, v) => {
        if (v?.key && v.onPress && !v.disabled) actions.set(v.key, v.onPress)
        if (v?.name === "text") texts.push(v.args[0])
        if (v?.key === "review") scroll = v.scrollY
        if (v?.key === "target" && v.editor) editor = v.editor
        return v
      })
      return { actions, editor, texts, scroll }
    }
    async function press(key: string) {
      render().actions.get(key)!()
      await settle()
    }
    await press("tick")
    await press("target")
    render().editor.SetText(message)
    await settle()
    await press("send")
    const first = render()
    expect(first.scroll).toBe(true)
    expect(first.texts).toContain(notice)
    expect(first.texts).toContain(`Recipient\n\n${message}`)
    expect(first.editor).toBeUndefined()
    panel.onClose!({} as PanelProps)
    await settle()
    await press("send")
    first.actions.get("confirm")!()
    await press("cancel")
    await press("send")
    visible(false)
    await press("confirm")
    expect(sent).toEqual([])
    visible(true)
    await press("send")
    const last = render().actions.get("confirm")!
    last()
    last()
    await settle()
    expect(sent).toEqual([`${notice}\n\nRecipient\n\n${message}`])
    expect(lookups).toEqual([])
  })
})

test("closing the panel during validation cancels the review even when the panel reopens", async () => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let validating = false
  const channel: Adapter = {
    ...adapter,
    async discover() { return [{ id: "target", title: "Recipient", fields: {}, context: "", timestamp: 10 }] },
    async validate() { validating = true; await pending; return undefined },
  }
  await signedIn(channel, async ({ panel, settle, visible }) => {
    const actions = new Map<string, () => void>()
    let editor!: Editor
    function render() {
      actions.clear()
      JSON.stringify(panel.render!({ dark: false } as View, {} as PanelProps), (_, v) => {
        if (v?.key && v.onPress && !v.disabled) actions.set(v.key, v.onPress)
        if (v?.key === "target" && v.editor) editor = v.editor
        return v
      })
    }
    async function press(key: string) {
      render()
      actions.get(key)!()
      await settle()
    }
    await press("tick")
    await press("target")
    render()
    editor.SetText("Keep this draft")
    await settle()
    await press("send")
    expect(validating).toBe(true)
    visible(false)
    panel.onClose!({} as PanelProps)
    visible(true)
    release()
    await settle()
    render()
    expect(actions.has("confirm")).toBe(false)
    expect(actions.has("send")).toBe(true)
    expect(editor.Text()).toBe("Keep this draft")
    await press("send")
    render()
    expect(actions.has("confirm")).toBe(true)
    await press("cancel")
  })
})

test("the package, manifest and blueprint agree and the installer only removes its own link", () => {
  expect(manifest(root).id).toBe(blueprint.id)
  const home = mkdtempSync(join(tmpdir(), "smore-install-"))
  try {
    const install = (...args: string[]) => execFileSync("sh", [join(root, "install.sh"), ...args],
      { env: { ...process.env, OPENCODE_CONFIG_DIR: home }, stdio: "pipe" })
    const dest = join(home, "plugins", blueprint.id)
    install()
    install()
    expect(read(join(dest, "init.ts"))).toBe(read(join(root, "gui/init.ts")))
    install("--uninstall")
    mkdirSync(dest)
    expect(() => install("--uninstall")).toThrow()
    expect(() => install()).toThrow()
    expect(existsSync(dest)).toBe(true)
  } finally { rmSync(home, { recursive: true, force: true }) }
})

if (blueprint.id === "smore-plugin-template") test("scaffold rewrites identities, keeps the core byte-identical and refuses an occupied folder", () => {
  const temp = mkdtempSync(join(tmpdir(), "smore-scaffold-"))
  const out = join(temp, "generated")
  try {
    scaffold({ ...options, out })
    expect(manifest(out).id).toBe(options.id)
    expect(read(join(out, "gui/blueprint.ts"))).toContain('slash: "/smore-lake"')
    expect(read(join(out, "gui/blueprint.ts"))).toContain('shortcut: "alt+shift+l"')
    expect(read(join(out, "gui/adapter.ts"))).toContain(JSON.stringify(options.name))
    expect(read(join(out, "package.json"))).toContain(options.role)
    expect(existsSync(join(out, ".git"))).toBe(false)
    expect(existsSync(join(out, "node_modules"))).toBe(false)
    expect(() => scaffold({ ...options, out })).toThrow(/new folder/)
    expect(() => scaffold({ ...options, id: "smore-../escape", out })).toThrow()
    const path = join(out, "gui/core/tick.ts")
    writeFileSync(path, "export const changed = true\n")
    expect(read(join(out, "test/auth.test.ts"))).toEqual(read(join(root, "test/auth.test.ts")))
    const flame = join(out, "gui/icons/smore-flame.svg")
    const original = read(join(root, "gui/icons/smore-flame.svg"))
    expect(read(flame)).toEqual(original)
    rmSync(flame)
    expect(() => syncShared(root, out, true)).toThrow("smore-flame.svg")
    syncShared(root, out, false)
    expect(read(flame)).toEqual(original)
    for (const name of ["fieldGuide", "grant", "tokens", "transport"]) {
      const shared = join(out, `gui/core/${name}.ts`)
      writeFileSync(shared, "export const drift = true\n")
      expect(() => syncShared(root, out, true)).toThrow(`${name}.ts`)
      expect(read(shared)).toContain("drift")
    }
    syncShared(root, out, false)
    syncShared(root, out, true)
    expect(read(path)).toContain("changed")
    rmSync(flame)
    syncCore(root, out)
    expect(read(flame)).toEqual(original)
    for (const name of files(join(root, "gui/core"))) {
      expect(read(join(out, "gui/core", name))).toBe(read(join(root, "gui/core", name)))
    }
    check(out)
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

test("Camp sync checks the committed source, byte parity, notices and comments without touching an installed app", () => {
  const temp = mkdtempSync(join(tmpdir(), "smore-sync-"))
  try {
    const repo = join(temp, "source")
    const desktop = join(temp, "camp/packages/desktop")
    const notice = join(desktop, "THIRD_PARTY_NOTICES.md")
    mkdirSync(repo)
    for (const part of ["gui", "package.json", "LICENSE"]) cpSync(join(root, part), join(repo, part), { recursive: true })
    const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { stdio: "pipe" })
    git("init", "-q")
    git("add", "gui", "LICENSE", "package.json")
    git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Fixture")
    mkdirSync(join(desktop, "plugins"), { recursive: true })
    writeFileSync(notice, "# Notices\n")
    const sync = () => syncCamp(repo, join(temp, "camp"))
    const target = sync()
    expect(read(join(target, "init.ts"))).toBe(read(join(repo, "gui/init.ts")))
    const once = read(notice)
    expect(once).toContain(`## ${blueprint.id}`)
    expect(once).toContain("MIT License")
    sync()
    expect(read(notice)).toBe(once)
    const ignored = join(repo, "gui/ignored.ts")
    writeFileSync(join(repo, ".git/info/exclude"), "gui/ignored.ts\n")
    writeFileSync(ignored, "export const test = true\n")
    expect(() => sync()).toThrow(/Commit/)
    rmSync(ignored)
    const link = join(temp, "elsewhere")
    linkSync(join(target, "init.ts"), link)
    expect(() => sync()).toThrow(/Review/)
    rmSync(link)
    mkdirSync(join(repo, "gui/node_modules"))
    expect(() => sync()).toThrow(/dependency/)
    rmSync(join(repo, "gui/node_modules"), { recursive: true })
    writeFileSync(join(repo, "gui/init.ts"), "// refused")
    expect(sync).toThrow(/comment/)
    writeFileSync(join(repo, "gui/init.ts"), "export const changed = true\n")
    expect(sync).toThrow(/Commit/)
  } finally { rmSync(temp, { recursive: true, force: true }) }
})
