import type { Palette } from "./tokens"

type Children = (UiNode | null)[]
type Tab = { id: string; label: string; count?: number }

export function FieldGuide(ui: UiLibrary, t: Palette) {
  const { type, space, radius } = t
  const heading = (text: string) => ui.text(text, { ...type.heading, role: "heading", color: t.text, wrap: true })
  const title = (text: string) => ui.text(text, { ...type.row, color: t.text, wrap: true })
  const note = (text: string) => ui.text(text, { ...type.body, color: t.secondary, wrap: true })
  const caption = (text: string) => ui.text(text, { ...type.caption, color: t.secondary, wrap: true, tabular: true })
  const frame = { radius: radius.l, fill: t.raised, border: t.border, borderWidth: 1 }
  const card = (key: string | undefined, children: Children) =>
    ui.col({ key, w: "full", pad: space.l, gap: space.s, ...frame }, children)
  function tabs(key: string, label: string, items: Tab[], value: string, disabled: boolean,
                select: (id: string) => void, small = false) {
    return ui.tabs({
      key, label, value, variant: "underline", size: small ? "small" : "normal",
      items: items.map(({ id, label, count }) => ({ id, label, disabled, badge: count?.toString() })),
      onChange: event => {
        if (!disabled && event.value && items.some(item => item.id === event.value)) select(event.value)
      },
    })
  }
  function navigation(label: string, items: Tab[], value: string, disabled: boolean, select: (id: string) => void, width: number) {
    const compact = width < 600
    return ui.row({ key: "navigation", role: "group", label, w: "full", scrollX: true, align: "end" }, [
      ...items.map(item => {
        const selected = item.id === value
        const count = item.count === undefined ? "" : String(item.count)
        return ui.col({
          key: `tab-${item.id}`, role: "tab", label: count ? `${item.label} (${count})` : item.label, selected,
          focusable: true, disabled, hover: t.highlight, shrink: false,
          onPress: () => { if (!disabled && !selected) select(item.id) },
        }, [
          ui.row({ align: "center", h: 38, px: compact ? 6 : space.m, gap: compact ? space.xs : space.s }, [
            ui.text(item.label, { ...type.row, size: compact ? t.size.s : t.size.m, color: selected ? t.text : t.secondary }),
            count ? ui.text(count, { ...type.caption, tabular: true, weight: "medium", color: t.secondary }) : null,
          ]),
          ui.col({ w: "full", h: 2, fill: selected ? t.text : t.border }, []),
        ])
      }),
      ui.col({ grow: 1, h: 2, fill: t.border }, []),
    ])
  }
  function countedTabs(key: string, label: string, items: readonly string[], counts: Record<string, number>,
                       value: string, disabled: boolean, select: (id: string) => void, compact: boolean) {
    return ui.row({ key, role: "group", label, align: "center" }, items.map(id => {
      const selected = value === id
      const count = String(counts[id])
      const hot = selected && counts[id] > 0
      return ui.col({
        key: `tab-${id}`, role: "tab", label: `${id} (${count})`, selected, disabled, focusable: true,
        hover: t.highlight, onPress: () => { if (!disabled && !selected) select(id) },
      }, [
        ui.row({ align: "center", h: 38, px: compact ? 7 : space.m, gap: compact ? space.xs : space.s }, [
          ui.text(id, { ...type.row, size: compact ? t.size.s : t.size.m, color: selected ? t.text : t.secondary }),
          ui.col({ minW: 20, px: 5, radius: radius.xs, align: "center", fill: hot ? t.text : t.highlight }, [
            ui.text(count, { ...type.caption, tabular: true, weight: "medium", color: hot ? t.surface : t.secondary }),
          ]),
        ]),
        ui.col({ w: "full", h: 2, fill: selected ? t.text : t.border }, []),
      ])
    }))
  }
  function avatar(name: string, compact = false) {
    const words = name.trim().split(/\s+/)
    const letter = (s: string) => Array.from(s)[0] ?? ""
    const initials = letter(words[0]) + (words.length > 1 ? letter(words[words.length - 1]) : "")
    const size = compact ? 24 : 32
    return ui.col({ w: size, h: size, radius: size / 2, fill: t.active, align: "center", justify: "center" }, [
      ui.text(initials.toUpperCase(), { ...type.caption, size: compact ? 10 : 12, weight: "semibold", color: t.text }),
    ])
  }
  function search(editor: Editor, label: string, full: boolean) {
    return ui.field({ key: "search", editor, label, placeholder: label, icon: "magnifying-glass", clearable: true,
      w: full ? "full" : t.panel.searchWidth, h: 36 })
  }
  return { heading, title, note, caption, frame, card, tabs, navigation, countedTabs, avatar, search }
}
