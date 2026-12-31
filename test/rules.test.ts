import { test, expect } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { check, scan } from "../scripts/check-rules.ts"

test("the TypeScript scanner identifies comments without mistaking literals or a leading shebang for trivia", () => {
  for (const suffix of ["ts", "tsx", "js", "mjs", "cjs"]) {
    const scanFile = (text: string) => scan("example." + suffix, text, true)
    for (const text of [
      "// initial", "const value = 'ok' /* hidden */", "const value = `item ${1 /* hidden */} next`",
      "const value = `item ${1} next` // hidden", "/** docs */ function run() {}", "const a = /[/]/; // end",
      "const s = 'x';\n#!second",
    ]) expect(() => scanFile(text)).toThrow()
    scanFile("#!/usr/bin/env bun\nconst value = 'https://example.net/*path*/'")
    scanFile("const value = `https://example.net/${1}/**`")
    scanFile("const value = /https?:\\/\\//")
  }
  scan("panel.tsx", "const v = <label>https://example.com</label>", true)
  expect(() => scan("panel.tsx", "const v = <label>{/* hidden */}</label>", true)).toThrow(/comment/)
})

test("visible text rejects vendor and agent names in literals, templates and JSX", () => {
  for (const word of ["Claude", "anthropic", "OpenAI", "firecrawl", "scrapecreators", "alexandria", "Pinned session", "in chat",
    "ember-v1", "ember-reply-v1", "prose-1"]) {
    for (const text of [`ui.text("${word}")`, `ui.text(\`a \${n} ${word}\`)`, `const v = <label>${word}</label>`]) {
      expect(() => scan("panel.tsx", text, true)).toThrow(/wording/)
    }
  }
  expect(() => scan("panel.ts", 'ui.text("Open" + "AI")', true)).toThrow(/wording/)
  expect(() => scan("panel.ts", "class DraftManager {}", true)).toThrow(/noun/)
  scan("tests.ts", 'const vendor = "anthropic"', false)
})

test("Camp learnings: no standalone flag, a hidden sidebar row when integrated, and no colour literals outside the token files", () => {
  expect(() => scan("gui/core/runtime.ts", 'const channel = contracts.Use<{ standalone?: boolean }>("camp.smore.mcp")', true))
    .toThrow(/standalone flag/)
  scan("gui/core/runtime.ts", 'const standalone = !member ? Folder(disk) : undefined', true)
  const hidden = 'ctx.AddSlot({ id: "sidebar", at: "sidebar.section", render: view => { if (integrated || roster.Get()) return null; return render(view, "sidebar") } })'
  scan("gui/core/runtime.ts", hidden, true)
  scan("gui/core/runtime.ts", hidden.replace("integrated || roster.Get()", "roster.Get()"), true)
  expect(() => scan("gui/core/runtime.ts", 'ctx.AddSlot({ id: "sidebar", at: "sidebar.section", render: view => render(view, "sidebar") })', true))
    .toThrow(/hide the sidebar row/)
  scan("gui/core/panel.ts", 'ui.text("Open", { color: Tokens(view.dark).flame })', true)
  expect(() => scan("gui/core/panel.ts", 'ui.text("Open", { color: "#FF6A2B" })', true)).toThrow(/token from/)
  scan("gui/core/tokens.ts", 'export const palette = { flame: "#FF6A2B" }', true)
  scan("gui/core/signInApp.ts", 'export const css = ".btn-go:hover{background:#F25E1F}"', true)
  for (const name of ["fieldGuide.ts", "signInWeb.ts"]) {
    expect(() => scan(`gui/core/${name}`, 'ui.frame({ border: "#2F382E80" }, [])', true)).toThrow(/token from/)
    expect(() => scan(`gui/core/${name}`, 'service.CreateAsync({ backgroundColor: "#F5F4EE" })', true)).toThrow(/token from/)
  }
  scan("gui/core/fieldGuide.ts", 'ui.frame({ border: Tokens(view.dark).inputBorder }, [])', true)
  scan("gui/blueprint.ts", 'const face = "<svg><rect fill=#DCE4DA /></svg>"', true)
})
test("a writer ID is only valid in the model argument of its own draft request", () => {
  for (const name of ["gui/adapter.ts", "adapter.ts"]) {
    for (const [tool, model] of [["reddit_post", "ember-v1"], ["reddit_reply", "ember-reply-v1"], ["linkedin_message", "prose-1"]]) {
      const request = `api.call<Writing>("smore_draft_${tool}", { model: "${model}" }, key)`
      scan(name, request, true)
      for (const bad of [request.replace("model:", "title:"), request.replace(model, "OpenAI"),
        request.replace("api.call", "ui.text"), request.replace(tool, "other"), `const data = { model: "${model}" }`]) {
        expect(() => scan(name, bad, true)).toThrow(/wording/)
      }
      expect(() => scan("gui/core/surface.ts", request, true)).toThrow(/wording/)
    }
  }
})

test("instructions allow only the one-line rule at every depth; prohibited folders and links fail closed", () => {
  const root = mkdtempSync(join(tmpdir(), "smore-rules-"))
  try {
    const nested = join(root, "gui", "nested")
    mkdirSync(nested, { recursive: true })
    for (const name of ["AGENTS.md", "CLAUDE.md"]) {
      const file = join(nested, name)
      for (const invalid of ["", "more", "Do not add or retain code comments.\n\n"]) {
        writeFileSync(file, invalid)
        expect(() => check(root)).toThrow(/instructions/)
      }
      writeFileSync(file, "Do not add or retain code comments.\n")
      check(root)
    }
    for (const dir of [".claude", ".cursor", ".codex"]) {
      mkdirSync(join(nested, dir))
      expect(() => check(root)).toThrow(/prohibited/)
      rmSync(join(nested, dir), { recursive: true })
    }
    symlinkSync(root, join(nested, "link"))
    expect(() => check(root)).toThrow(/prohibited/)
  } finally { rmSync(root, { force: true, recursive: true }) }
})
