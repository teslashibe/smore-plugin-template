import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dir, "..")
const target = join(root, "gui/core/tokens.ts")
const pinned = join(root, "scripts/tokens.source.css")
const colours = ["cream", "paper", "white", "ink", "pine", "moss", "sage", "leaf", "mint", "mist", "graham", "chocolate", "gold",
  "flame", "flame-ink", "muted", "faint", "line", "line-2", "line-3", "tint", "hover", "sel",
  "good-bg", "good-fg", "wait-bg", "wait-fg", "warn-bg", "warn-fg", "bad-bg", "bad-fg"]
const other = ["display", "body", "mono", "t-xs", "t-s", "t-m", "t-l", "r-1", "r-2", "r-3", "r-4", "ctl", "ctl-s", "fast", "slow", "ease"]
const camel = (key) => key.replace(/-([a-z0-9])/g, (_, letter) => letter.toUpperCase())

export function parse(css) {
  const block = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/:root\s*\{([^}]*)\}/)
  if (!block) throw new Error("Expected a :root block with custom properties")
  const values = new Map()
  for (const [, key, value] of block[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) values.set(key, value.trim())
  if (!values.size) throw new Error("Expected custom properties inside the :root block")
  return values
}

function colour(value, key) {
  const rgba = value.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/)
  if (rgba) {
    const channels = rgba.slice(1, 4).map(Number)
    const alpha = Number(rgba[4])
    if (channels.some(n => n > 255)) throw new Error(`--${key} has a channel above 255 in ${value}`)
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) throw new Error(`--${key} has an unsupported alpha in ${value}`)
    return "#" + [...channels, Math.round(alpha * 255)].map(n => n.toString(16).toUpperCase().padStart(2, "0")).join("")
  }
  if (/^#[0-9A-Fa-f]{6}$/.test(value)) return value.toUpperCase()
  throw new Error(`Unsupported colour for --${key}: ${value}`)
}

function pixels(value, key) {
  const n = Number(value.replace(/px$/, ""))
  if (!/px$/.test(value) || !Number.isInteger(n)) throw new Error(`Expected --${key} in pixels, found ${value}`)
  return n
}

function millis(value, key) {
  if (!/^\d+ms$/.test(value)) throw new Error(`Expected --${key} in milliseconds, found ${value}`)
  return Number(value.slice(0, -2))
}

function family(value) {
  return value.split(",")[0].trim().replace(/^"|"$/g, "")
}

function rows(items, per) {
  const lines = []
  for (let i = 0; i < items.length; i += per) lines.push("  " + items.slice(i, i + per).join(", ") + ",")
  return lines
}

export function generate(values) {
  const need = (key) => {
    const value = values.get(key)
    if (value === undefined) throw new Error(`Missing --${key} in the token source`)
    return value
  }
  const mapped = new Set([...colours, ...other])
  for (const key of values.keys()) if (!mapped.has(key)) throw new Error(`Unmapped token --${key}: add it to scripts/tokens.mjs before syncing`)
  const palette = colours.map(key => `${camel(key)}: ${JSON.stringify(colour(need(key), key))}`)
  const body = pixels(need("t-m"), "t-m")
  const quote = (key) => JSON.stringify(family(need(key)))
  const tone = (name) => `{ bg: ${JSON.stringify(colour(need(`${name}-bg`), `${name}-bg`))}, fg: ${JSON.stringify(colour(need(`${name}-fg`), `${name}-fg`))} }`
  return [
    "export const tokens = {",
    ...rows(palette, 5),
    `  lineStrong: ${JSON.stringify(colour(need("line-2"), "line-2"))}, selected: ${JSON.stringify(colour(need("sel"), "sel"))},`,
    `  good: ${tone("good")}, wait: ${tone("wait")}, warn: ${tone("warn")}, bad: ${tone("bad")},`,
    '  flameHover: "#F25E1F", plateLine: "#2F382E33", trackLine: "#2F382E29",',
    `  font: { display: ${quote("display")}, body: ${quote("body")}, mono: ${quote("mono")} },`,
    `  size: { xs: ${pixels(need("t-xs"), "t-xs")}, s: ${pixels(need("t-s"), "t-s")}, m: ${body}, l: ${pixels(need("t-l"), "t-l")} },`,
    `  radius: { xs: ${pixels(need("r-1"), "r-1")}, s: ${pixels(need("r-2"), "r-2")}, m: ${pixels(need("r-3"), "r-3")}, l: ${pixels(need("r-4"), "r-4")} },`,
    `  control: { height: ${pixels(need("ctl"), "ctl")}, small: ${pixels(need("ctl-s"), "ctl-s")} },`,
    `  motion: { fast: ${millis(need("fast"), "fast")}, slow: ${millis(need("slow"), "slow")}, ease: ${JSON.stringify(need("ease"))} },`,
    "  type: {",
    `    body: { size: ${body}, lineHeight: 20 }, caption: { size: ${pixels(need("t-xs"), "t-xs")}, lineHeight: 16 },`,
    `    row: { size: ${body}, lineHeight: 20, weight: "medium" },`,
    '    heading: { size: 30, lineHeight: 36, weight: "medium" },',
    '    subhead: { size: 20, lineHeight: 24, weight: "medium" },',
    `    name: { size: ${pixels(need("t-l"), "t-l")}, lineHeight: 24, weight: "medium" },`,
    `    message: { size: ${body}, lineHeight: 20 },`,
    "  },",
    "  space: { xs: 4, s: 8, m: 12, l: 16, xl: 24 },",
    "  shadow: {",
    '    dialog: { preset: "overlay", x: 0, y: 24, blur: 60, color: "#1E2A2229" },',
    '    popover: { preset: "floating", x: 0, y: 16, blur: 40, color: "#1E2A2224" },',
    "  },",
    '  button: { normal: "outline", accent: "primary", size: "small" },',
    "  panel: { width: 460, minEditorHeight: 112, splitWidth: 864, splitAt: 704, listWidth: 272, searchWidth: 264 },",
    "} as const",
    "",
    "export function Tokens(dark: boolean) {",
    "  const border = dark ? \"#FFFFFF29\" as const : tokens.line",
    "  return {",
    "    ...tokens,",
    '    surface: dark ? "#161616" as const : tokens.cream,',
    '    raised: dark ? "#242424" as const : tokens.paper,',
    '    sheet: dark ? "#303030" as const : tokens.white,',
    '    active: dark ? "#34483B" as const : tokens.mist,',
    '    text: dark ? "#EDEDED" as const : tokens.ink,',
    '    secondary: dark ? "#A3C7AC" as const : tokens.moss,',
    "    border,",
    "    underline: dark ? border : tokens.line2,",
    "    inputBorder: dark ? border : tokens.line3,",
    "    plateBorder: dark ? border : tokens.plateLine,",
    "    track: dark ? border : tokens.trackLine,",
    '    highlight: dark ? "#3A3A3A" as const : tokens.sel,',
    "    banner: dark ? { bg: \"#4B4025\", fg: \"#F2CF76\" } as const : tokens.wait,",
    "  }",
    "}",
    "",
    "export type Palette = ReturnType<typeof Tokens>",
    "",
  ].join("\n")
}

export function resolveSource() {
  if (process.env.SMORE_APP) {
    const file = join(resolve(process.env.SMORE_APP), "frontend/theme/tokens.css")
    if (!existsSync(file)) throw new Error(`SMORE_APP points to ${resolve(process.env.SMORE_APP)}, which has no frontend/theme/tokens.css`)
    return { file, css: readFileSync(file, "utf8") }
  }
  const local = join(root, "../smore-agents/frontend/theme/tokens.css")
  return existsSync(local) ? { file: local, css: readFileSync(local, "utf8") } : { file: pinned, css: readFileSync(pinned, "utf8") }
}

function differences(before, after) {
  const old = before.split("\n"), next = after.split("\n")
  const lines = []
  for (let i = 0; i < Math.max(old.length, next.length); i++) {
    if (old[i] !== next[i]) lines.push(`  line ${i + 1}: ${old[i]?.trim() || "missing"} -> ${next[i]?.trim() || "removed"}`)
  }
  return lines
}

if (import.meta.main) {
  const args = process.argv.slice(2).filter(arg => arg !== "--")
  if (args.length > 1 || (args.length && args[0] !== "--check")) throw new Error("Usage: bun scripts/tokens.mjs [--check]")
  const { file, css } = resolveSource()
  const next = generate(parse(css))
  const current = existsSync(target) ? readFileSync(target, "utf8") : ""
  if (!args.length) {
    if (current !== next) writeFileSync(target, next)
    console.log(current === next ? `gui/core/tokens.ts already matches ${file}` : `Wrote gui/core/tokens.ts from ${file}`)
  } else if (current !== next) {
    throw new Error(`gui/core/tokens.ts differs from ${file}:\n${differences(current, next).join("\n")}\nRun bun run sync-tokens and commit the result.`)
  } else console.log(`gui/core/tokens.ts matches ${file}`)
}
