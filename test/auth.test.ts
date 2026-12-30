import assert from "node:assert/strict"
import { mock, test } from "bun:test"
import { blueprint as sample } from "../gui/blueprint.ts"
import { adapter } from "../gui/adapter.ts"
import { origin, type CampAccount } from "../gui/core/grant.ts"
import type { Blueprint } from "../gui/core/types.ts"

const workspaceId = "11111111-2222-3333-4444-555555555555"
const account = { profile: "first", workspaceId }
const resource = origin() + "/api/v1/mcp"
const flush = () => new Promise<void>(resolve => setImmediate(resolve))
type Widget = { key?: string; text?: string; children?: Widget[]; onPress?(): void; onChange?(event: { value: string }): void }
const widgets = new Proxy({}, { get: () => (props: object | string, children?: Widget[]) =>
  ({ ...typeof props === "string" ? { text: props } : props, children: Array.isArray(children) ? children.filter(Boolean) : [] }) })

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
  return { requests, links, dispose: close, text: () => tree().map(node => node.text).join("\n"),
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
    assert.match(f.text(), /Open Camp account/)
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

test("channels with optional writes let the user choose Full or Read-only before opening the browser", async () => {
  for (const action of ["signIn", "limited"]) {
    const f = await windowFixture({ ...sample, scopes: ["agents:read", "agents:write"], optionalScopes: ["agents:write"] })
    try {
      assert.equal(f.widget("signIn")?.text, "Full sign-in")
      assert.equal(f.widget("limited")?.text, "Read-only sign-in")
      f.widget(action)?.onPress?.()
      await flush()
      assert.equal(new URL(f.links[0]).searchParams.get("scope"), action === "limited" ? "agents:read" : "agents:read agents:write")
    } finally { f.dispose() }
  }
})
