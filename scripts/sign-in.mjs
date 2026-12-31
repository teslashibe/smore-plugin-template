import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import postcss from "postcss"
import ts from "typescript"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

const root = resolve(import.meta.dir, "..")
const repo = resolve(process.env.SMORE_APP ?? join(root, "../smore-agents"))
const revision = "e472bec57964393c83bac95a71cd71ef0b6fc589"
const blob = path => execFileSync("git", ["-C", repo, "show", `${revision}:frontend/${path}`])
const source = path => blob(path).toString("utf8")
const temp = mkdtempSync(join(root, "node_modules/.sign-in-"))
const put = (path, data) => writeFileSync(join(temp, path), data)
const emit = (name, data) => {
  const target = join(root, "gui/core", name)
  if (!process.argv.includes("--check")) writeFileSync(target, data)
  else if (readFileSync(target, "utf8") !== data) throw new Error(`Regenerate ${name} with bun run sync-sign-in`)
}

function styles() {
  const rules = postcss.parse(source("global.css"))
  rules.walkComments(c => c.remove())
  rules.walkAtRules("import", at => {
    const path = at.params.match(/^"\.\/(.+\.css)"$/)?.[1]
    if (!["styles/reset.css", "theme/tokens.css", "theme/fonts.css", "theme/fieldguide.css", "styles/sign-in.css"].includes(path)) {
      at.remove()
      return
    }
    const css = postcss.parse(source(path))
    css.walkComments(c => c.remove())
    css.walkAtRules("keyframes", k => k.remove())
    css.walkAtRules("font-face", face => {
      if (face.toString().includes("Geist Mono")) return face.remove()
      face.walkDecls("src", d => {
        d.value = d.value.replace(/\/app\/fonts\/([\w.-]+\.woff2)/, (_, file) =>
          "data:font/woff2;base64," + blob("public/fonts/" + file).toString("base64"))
      })
    })
    if (path.includes("fieldguide") || path.includes("sign-in")) {
      const used = new Set("fg pub pub-nav pub-main pub-foot brand auth lede small muted plate field hint input err btn btn-go btn-line si-wrap si-panel si-acts si-a ob-prog ob-prog-top ob-bars ob-bar done on".split(" "))
      css.walkRules(rule => {
        const selectors = rule.selectors.filter(s => [...s.matchAll(/\.([\w-]+)/g)].every(([, c]) => used.has(c)))
        if (selectors.length) rule.selectors = selectors
        else rule.remove()
      })
    }
    at.replaceWith(...css.nodes.slice())
  })
  return rules.toString().trim()
}

try {
  for (const name of ["ui/input", "ui/button", "ui/field", "ui/progress-bar", "shell/public-frame", "shell/brand", "auth/email-step"]) {
    put(name.split("/")[1] + ".tsx", source(`components/${name}.tsx`)
      .replace('from "expo-router"', 'from "./router"').replace('from "@/components/ui"', 'from "./ui"'))
  }
  put("router.ts", `export function Link() { throw new Error("Unexpected app route") }`)
  put("ui.ts", `export * from "./button"; export * from "./input"; export * from "./field"`)
  put("paths.ts", source("lib/paths.ts"))
  const tree = ts.createSourceFile("sign-in.tsx", source("components/auth/sign-in.tsx"), ts.ScriptTarget.Latest, true)
  const functions = ["signInSteps", "stepNumber", "signInTitle", "switchLink", "SignInView"].map(name =>
    tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name).getText(tree))
  put("view.tsx", `import { PublicFrame } from "./public-frame"
import { ProgressBar } from "./progress-bar"
import { EmailStep } from "./email-step"
import { appPath } from "./paths"
function signInReturnTo() { return null }
${functions.join("\n")}`)
  const { SignInView } = await import(join(temp, "view.tsx"))
  const { Button } = await import(join(temp, "button.tsx"))
  const { ProgressBar } = await import(join(temp, "progress-bar.tsx"))
  const render = (component, props) => renderToStaticMarkup(createElement(component, props))
  const page = render(SignInView, { props: { destination: "app", mode: "signin" },
    state: { mode: "signin", step: "email", name: "", email: "", busy: false, emailError: "" }, flow: {} })
  if (!page.includes('id="si-email"') || !page.includes('href="/app/sign-up"') || !page.includes(">Continue</button>")) {
    throw new Error("Check the app’s sign-in controls before updating the browser handoff")
  }
  const steps = ["Sign in", "Approve access", "Workspace"]
  const parts = {
    page: page.replaceAll("si-email", "si-app").replace('type="email" autoComplete="email"', 'type="text" readonly autocomplete="off"')
      .replace(' required=""', "").replace("Work email", "App requesting access").replace("We’ll email you a six-digit code", "")
      .replace(">Continue</button>", ">Sign in</button>"),
    progress: [1, 2, 3].map(current => render(ProgressBar, { current, steps, label: "Sign-in steps" })),
    secondary: render(Button, { kind: "line" }), css: styles(),
  }
  emit("signInApp.ts", Object.entries(parts).map(([k, value]) => `export const ${k} = ${JSON.stringify(value)}\n`).join(""))
  for (const font of ["FunnelDisplay", "Geist"]) emit(`${font}-OFL.txt`, source(`theme/fonts/${font}-OFL.txt`))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
