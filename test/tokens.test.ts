import { test, expect } from "bun:test"
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { Tokens, tokens } from "../gui/core/tokens.ts"

const root = resolve(import.meta.dir, "..")
const pinned = join(root, "scripts/tokens.source.css")
const read = (file: string) => readFileSync(file, "utf8")
const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync("bun", args, { cwd: root, env: { ...process.env, ...env }, encoding: "utf8" })

test("body text is 14 points on a 20 point line, the same as --t-m in the token source", () => {
  expect(read(pinned).match(/--t-m:\s*(\d+)px/)?.[1]).toBe("14")
  expect(tokens.type.body).toEqual({ size: 14, lineHeight: 20 })
  expect(tokens.size.m).toBe(tokens.type.body.size)
  expect([tokens.type.row.size, tokens.type.message.size, tokens.type.row.lineHeight, tokens.type.message.lineHeight])
    .toEqual([14, 14, 20, 20])
  expect(tokens.type.caption).toEqual({ size: 12, lineHeight: 16 })
  expect(tokens.type.heading).toEqual({ size: 30, lineHeight: 36, weight: "medium" })
  expect(tokens.type.subhead).toEqual({ size: 20, lineHeight: 24, weight: "medium" })
  expect(tokens.type.name).toEqual({ size: 16, lineHeight: 24, weight: "medium" })
  expect(tokens.radius).toEqual({ xs: 4, s: 6, m: 10, l: 14 })
  expect([tokens.panel.width, tokens.panel.splitWidth, tokens.panel.splitAt, tokens.panel.listWidth]).toEqual([460, 864, 704, 272])
  expect(tokens.button).toEqual({ normal: "outline", accent: "primary", size: "small" })
})

test("the sign-in borders, track and background come from the palette in both themes", () => {
  const light = Tokens(false), dark = Tokens(true)
  expect([light.inputBorder, light.plateBorder, light.track, light.underline]).toEqual(["#2F382E80", "#2F382E33", "#2F382E29", "#2F382E3D"])
  expect([light.inputBorder, light.underline]).toEqual([tokens.line3, tokens.line2])
  expect([dark.inputBorder, dark.plateBorder, dark.track, dark.underline]).toEqual([dark.border, dark.border, dark.border, dark.border])
  expect(tokens.cream).toBe("#F5F4EE")
  for (const name of ["fieldGuide.ts", "signInWeb.ts"]) expect(read(join(root, "gui/core", name))).not.toMatch(/"#[0-9A-Fa-f]{6,8}"/)
})

test("sync-tokens accepts the committed tokens.ts and rejects a changed colour or size in the source CSS", () => {
  const committed = run(["run", "sync-tokens", "--", "--check"])
  expect(committed.status, committed.stderr).toBe(0)
  const temp = mkdtempSync(join(tmpdir(), "smore-tokens-"))
  try {
    mkdirSync(join(temp, "frontend/theme"), { recursive: true })
    const css = join(temp, "frontend/theme/tokens.css")
    copyFileSync(pinned, css)
    const check = () => run(["scripts/tokens.mjs", "--check"], { SMORE_APP: temp })
    expect(check().status).toBe(0)
    for (const [from, to] of [["--flame: #FF6A2B", "--flame: #FF0000"], ["--t-m: 14px", "--t-m: 15px"], ["--r-3: 10px", "--r-3: 12px"]]) {
      writeFileSync(css, read(pinned).replace(from, to))
      const drifted = check()
      expect(drifted.status).not.toBe(0)
      expect(drifted.stderr).toMatch(/gui\/core\/tokens\.ts differs from .*tokens\.css/)
    }
    writeFileSync(css, read(pinned).replace("--moss: #4B6753;", "--moss: #4B6753; --spare: #123456;"))
    expect(check().stderr).toMatch(/Unmapped token --spare/)
    expect(check().status).not.toBe(0)
  } finally { rmSync(temp, { recursive: true, force: true }) }
})
