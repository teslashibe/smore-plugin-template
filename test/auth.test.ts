import assert from "node:assert/strict"
import { mock, test } from "bun:test"
import { blueprint as sample } from "../gui/blueprint.ts"
import { adapter } from "../gui/adapter.ts"
import { origin, type CampAccount } from "../gui/core/grant.ts"
import { SignInWeb, signInDocument, type WebPage } from "../gui/core/signInWeb.ts"
import type { Blueprint } from "../gui/core/types.ts"

const workspaceId = "11111111-2222-3333-4444-555555555555"
const account = { profile: "first", workspaceId }
const resource = origin() + "/api/v1/mcp"
const flush = () => new Promise<void>(resolve => setImmediate(resolve))
type Widget = { key?: string; text?: string; label?: string; role?: string; fill?: string; minH?: number; children?: Widget[]; onPress?(): void; onChange?(event: { value: string }): void }
const widgets = new Proxy({}, { get: () => (props: object | string, children?: Widget[]) =>
  ({ ...typeof props === "string" ? { text: props } : props, children: Array.isArray(children) ? children.filter(Boolean) : [] }) })

test("embedded sign-in isolates actions, comments and stale messages and falls back after a failed mount", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "task")
  Object.defineProperty(globalThis, "task", { configurable: true, value: { defer: queueMicrotask, delay: () => ({}), cancel() {} } })
  const actions: string[] = []
  let version = 0, available = false, works = true, visible = true
  let message!: (id: string, value: unknown) => void
  let change!: (id: string) => void
  const embeds = {
    Available: () => available,
    async CreateAsync({ html }: { html: string }) {
      assert.equal(html, signInDocument)
      assert.match(html, /default-src 'none'/)
      assert.match(html, /data:font\/woff2;base64,/)
      assert.match(html, /class="[^"]*pub-nav/)
      assert.doesNotMatch(html, /type="email"|type="password"/)
      return "surface"
    },
    State: () => ({ status: works ? "ready" : "failed" }),
    EvalAsync: async (_: string, expression: string) => expression.startsWith("regionAt(") ? "field" : true,
    PostMessage: (_: string, model: { version: number }) => { version = model.version; return true },
    Changed: { Connect(fn: typeof change) { change = fn; return { Disconnect() {} } } },
    Message: { Connect(fn: typeof message) { message = fn; return { Disconnect() {} } } },
    Close: (id: string) => actions.push("close:" + id),
  }
  const ctx = { GetService: (name: string) => name === "Embeds" ? embeds : name === "Layout" ?
    { PanelState: () => visible ? "visible" : "hidden" } : { OpenExternal: (link: string) => actions.push(link) } } as unknown as WindowContext
  const page: WebPage = { key: "sign-in", title: "Sign in", lede: "Continue", signup: true, actions: [
    { key: "signIn", text: "Sign in", disabled: false, primary: true, onPress: () => actions.push("login") },
  ] }
  const surface = SignInWeb(ctx, widgets as UiLibrary, () => true, () => {})
  try {
    assert.equal(surface.render(page), undefined)
    available = true
    assert.ok(surface.render(page))
    await flush()
    assert.ok(version)
    const old = version
    message("other", { version, key: "signIn" })
    message("surface", { version, key: "https://example.com/" })
    visible = false
    message("surface", { version, key: "signIn" })
    visible = true
    message("surface", { version, key: "https://makesmores.com/terms" })
    surface.render({ ...page, inspect: name => actions.push(name) })
    message("surface", { version, key: "signIn" })
    await flush()
    message("surface", { version, key: "signIn" })
    message("surface", { version, region: "private" })
    message("surface", { version, region: "button" })
    const picked: string[][] = []
    const pick = (name: string, anchor: string, file: string) => { picked.push([name, anchor, file]) }
    await surface.describe(-0.1, 0.8, pick)
    await surface.describe(0.4, 0.6, pick)
    const pending = surface.describe(0.5, 0.2, pick)
    surface.render(page)
    await pending
    await surface.describe(0.4, 0.6, pick)
    assert.deepEqual(picked, [["Account field", "export const signInDocument", "signInWeb"]])
    await flush()
    message("surface", { version: old, key: "signIn" })
    message("surface", { version, key: "signIn" })
    surface.render({ ...page, key: "waiting", manual: () => actions.push("manual"), actions: [] })
    await flush()
    message("surface", { version, key: "#manual" })
    works = false
    change("surface")
    assert.equal(surface.render(page), undefined)
    message("surface", { version, key: "#manual" })
    assert.deepEqual(actions, ["https://makesmores.com/terms", "Sign-in button", "login", "manual", "close:surface"])
  } finally {
    surface.close()
    if (previous) Object.defineProperty(globalThis, "task", previous)
    else Reflect.deleteProperty(globalThis, "task")
  }
})

async function windowFixture(blueprint: Blueprint, camp?: CampAccount | null, restore = false) {
  mock.module("@opencode/plugin", () => ({ default: { defineWindow: (setup: unknown) => setup } }))
  mock.module("@opencode/ui", () => ({ default: widgets }))
  const { mountPlugin } = await import("../gui/core/runtime.ts").finally(() => mock.restore())
  const requests: HttpRequest[] = []
  const links: string[] = []
  const signal = { Connect() {}, Fire() {}, Version() {} }
  let panel!: PanelSpec
  let dispose!: () => void
  let rebind!: () => void
  let accountOpens = 0
  let prompts = 0
  let saved = restore ? JSON.stringify({ resource, client: "native", access: "access", refresh: "refresh",
    scopes: blueprint.scopes, workspace: "", camp: camp ? JSON.stringify([camp.profile, camp.workspaceId]) : undefined }) : ""
  const services = {
    Layout: {}, Server: { IsLocal: () => true },
    Sessions: { Routed: () => ({ id: "local", serverId: "local", directory: "/example" }), RoutedChanged: signal },
    Workspace: { async StatAsync() { return { exists: false } } },
    Dialog: { async PromptAsync() { prompts++ } },
    Contracts: { Use(name: string) {
      if (name !== "camp.smore.mcp") return { Get: () => undefined, Changed: signal }
      return { Get: () => camp === undefined ? undefined : { account: camp, openAccount: () => accountOpens++ },
        Changed: { Connect(fn: () => void) { rebind = fn } } }
    } },
    Secrets: { Available: () => true, GetAsync: async () => saved,
      async SetAsync(_key: string, value: string) { saved = value; return true } },
    System: { OpenExternal: (url: string) => links.push(url) },
    Process: { Spawn: () => ({ Running: () => false, Exited: signal,
      Output: { Connect(fn: (stream: string, line: string) => void) {
        fn("stdout", JSON.stringify({ port: 41234, state: "A".repeat(43), verifier: "B".repeat(43), challenge: "C".repeat(43) }) + "\n")
      } } }) },
    Http: { async FetchAsync(request: HttpRequest) {
      requests.push(request)
      if (request.url === origin() + "/oauth/register") return { ok: true, json: { client_id: "native" } }
      if (request.url !== resource) throw new Error("Unexpected request")
      const result = request.json.method === "tools/list" ?
        { tools: blueprint.requiredTools.map(name => ({ name, inputSchema: { type: "object" } })) } :
        { structuredContent: { id: workspaceId } }
      return { ok: true, status: 200, json: { jsonrpc: "2.0", id: request.json.id, result } }
    } },
  }
  const ctx = { GetService: (name: keyof typeof services) => services[name], CreateSignal: () => signal,
    CreateEditor: () => ({ Changed: signal, KeyPressed: signal }), AddSlot() {}, AddCommand() {},
    AddPanel(value: PanelSpec) { panel = value }, Disposing: { Connect(fn: () => void) { dispose = fn } } }
  const mount = mountPlugin(blueprint, adapter) as unknown as (context: typeof ctx) => void
  const previous = Object.getOwnPropertyDescriptor(globalThis, "task")
  Object.defineProperty(globalThis, "task", { configurable: true, value: {
    delay() { throw new Error("Scheduled checks must start off") },
  } })
  function close() {
    try { dispose?.() } finally {
      if (previous) Object.defineProperty(globalThis, "task", previous)
      else Reflect.deleteProperty(globalThis, "task")
    }
  }
  try { mount(ctx); await flush() } catch (error) { close(); throw error }
  function tree() {
    const nodes: Widget[] = []
    function visit(node: Widget) { nodes.push(node); node.children?.forEach(visit) }
    visit(panel.render({ dark: false } as View, {} as PanelProps) as unknown as Widget)
    return nodes
  }
  return { requests, links, tree, dispose: close, text: () => tree().map(node => node.text).join("\n"),
    widget: (key: string) => tree().find(node => node.key === key), saved: () => JSON.parse(saved),
    prompts: () => prompts, accountOpens: () => accountOpens, setCamp(next?: CampAccount | null) { camp = next; rebind() } }
}

test("the sample binds a pending Camp grant automatically and closes the workspace if Camp disconnects", async () => {
  const f = await windowFixture(sample, account, true)
  try {
    assert.deepEqual(f.requests.map(req => req.json.method), ["tools/list"])
    assert.equal(f.requests[0].headers?.["X-Workspace-ID"], workspaceId)
    assert.equal(f.saved().workspace, workspaceId)
    assert.match(f.text(), /Read-only access/)
    assert.equal(f.prompts(), 0)
    f.setCamp(undefined)
    await flush()
    assert.match(f.text(), /Choose your S’more account in Camp/)
    assert.equal(f.widget("signIn")?.label, "Sign in")
    assert.equal(f.widget("page"), undefined)
    f.setCamp(null)
    f.widget("signIn")?.onPress?.()
    await flush()
    assert.equal(f.accountOpens(), 1)
    assert.equal(f.requests.length, 1)
  } finally { f.dispose() }
})

test("the standalone sample offers local review and asks for an ID only when no discovery route exists", async () => {
  const f = await windowFixture(sample)
  try {
    assert.equal(f.widget("limited"), undefined)
    f.widget("manual")?.onPress?.()
    await flush()
    assert.ok(f.widget("new"))
    f.widget("page")?.onChange?.({ value: "settings" })
    assert.match(f.text(), /Local review/)
    assert.equal(f.requests.length, 0)
  } finally { f.dispose() }
  const pending = await windowFixture(sample, undefined, true)
  try {
    assert.match(pending.text(), /Enter workspace ID/)
    assert.equal(pending.requests.length, 0)
  } finally { pending.dispose() }
})

test("a channel already granted admin:read finds and verifies the workspace through settings", async () => {
  const f = await windowFixture({ ...sample, permits: undefined, scopes: ["admin:read"],
    requiredTools: ["smore_get_workspace_settings"] }, undefined, true)
  try {
    assert.deepEqual(f.requests.map(req => req.json.method), ["tools/call", "tools/list"])
    assert.deepEqual(f.requests[0].json.params, { name: "smore_get_workspace_settings", arguments: { section: "workspace" } })
    assert.equal(f.requests[1].headers?.["X-Workspace-ID"], workspaceId)
    assert.equal(f.saved().workspace, workspaceId)
    assert.equal(f.prompts(), 0)
  } finally { f.dispose() }
})

test("a single Sign in button requests every configured scope, including optional writes", async () => {
  const f = await windowFixture({ ...sample, scopes: ["agents:read", "agents:write"], optionalScopes: ["agents:write"] })
  try {
    assert.deepEqual(f.tree().filter(n => n.role === "button").map(n => n.label), ["Sign in"])
    assert.equal(f.widget("limited"), undefined)
    assert.doesNotMatch(f.text(), /Full sign-in|Read-only sign-in/)
    assert.match(f.text(), /One account for the app, console and docs/)
    const signIn = f.widget("signIn")!
    assert.equal(signIn.fill, "#FF6A2B")
    assert.equal(signIn.minH, 36)
    assert.equal(signIn.children?.[0].text, "Sign in")
    assert.equal(f.requests.length, 0)
    signIn.onPress!()
    await flush()
    assert.equal(new URL(f.links[0]).searchParams.get("scope"), "agents:read agents:write")
    assert.match(f.text(), /Step 2 of 3/)
    assert.ok(f.widget("paste"))
    assert.equal(f.widget("signIn"), undefined)
    f.widget("cancel")!.onPress!()
    await flush()
    assert.equal(f.widget("signIn")?.label, "Sign in")
    assert.equal(f.links.length, 1)
  } finally { f.dispose() }
})
