/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
/* SynthKit behaviour: one object, one behaviour, written once.
   Context (material, density, sound), grid placement, springs, press, sound. */
import * as React from "react"
import { cn } from "@aiostreams/ui/core/styling"
export { cn }

/* ---------- vocabulary ---------- */
/** How a surface behaves: texture, sheen and how it takes the light. Never behaviour: every finish presses the same. */
export type Finish = "matte" | "powder-coat" | "bead-blast" | "brushed"
/** The colour a finish is made in. Listed neutrals light to dark, then the deep colours light to dark, then the landmarks warm to cool. */
export type Color =
  | "chalk" | "cream" | "fog" | "putty" | "silver" | "steel" | "pewter"
  | "gunmetal" | "graphite" | "carbon" | "umber" | "navy" | "ochre" | "tangerine"
  | "signal" | "brick" | "fern" | "sky" | "cobalt"
/** A named finish + colour: the shorthand most parts use. Listed light to dark. */
export type Material =
  | "studio" | "office" | "alloy" | "lathe" | "field" | "night"
export type Density = "compact" | "default" | "large"
/** Where the sun is: the direction the light comes from, for every highlight and shadow. A name, or degrees for an
    angle between them. Degrees read like a compass laid on the screen: 0 is the top, 90 the right, 180 the bottom
    and 270 the left. Parts read best lit from above: top-left, top or top-right. */
export const SUNS = { "top-left": 315, top: 0, "top-right": 45, right: 90, "bottom-right": 135, bottom: 180, "bottom-left": 225, left: 270 } as const
export type Sun = keyof typeof SUNS | number
/** A sun as degrees, the unit of --sk-sun. */
export const sunAngle = (sun: Sun) => (typeof sun === "number" ? sun : SUNS[sun])
/** The light tones, named for what a light means. plain lights white, for any body but a pale one. */
export type Tone = "active" | "alert" | "attention" | "mode" | "ok" | "plain"
/** How far a key's body reaches past its own cells, on each side, in cells (quarter cells allowed). */
export type Reach = { left?: number; right?: number; top?: number; bottom?: number }
/** Spring presets. "medium" is the one press every material shares; "light" is the Selector's quicker knob. */
export type Weight = "light" | "medium"
/** Knob styles, shared by every turned part. knurl: a toothed grip ring under a plain cap (the Dial's default).
    fin: a tapered grip with a pointer (the Selector's default). cylinder: a machined, flat-topped cylinder with an
    engraved line. fluted: a scalloped grip with a dot on top. */
export type Knob = "knurl" | "fin" | "cylinder" | "fluted" | "skirt" | "disc"
export const KNOBS: Knob[] = ["knurl", "fin", "cylinder", "fluted", "skirt", "disc"]
/** The mark on a knob that shows where it points: a line from the edge, a dot near it, a bar across the whole top, or
    none. Each knob style has its own by default; the fin is its own pointer and takes none of these. */
export type Pointer = "line" | "dot" | "bar" | "none"
/** How much of its body a knob fills: small, medium or large (it nearly fills the body). */
export type KnobSize = "small" | "medium" | "large"
/** `cap`: the colour of the bit you grab (a knob, a slide or switch cap, a fader cap). An accent, separate from the
    body: any palette colour, drawn and lit as a body in that colour would be. Left unset, each part has its own
    default, stated in its props. */
type CapDefault = "metal" | "body" | "signal"
/** The attributes a part sets for its cap: a palette colour sets data-cap="colour" and hands the cap its own --_cap
    and --_cap-l, from which the stylesheet lights it; with none, the part's default look goes on data-cap. */
export function capAttrs(cap: Color | undefined, fallback: CapDefault) {
  if (cap) return { "data-cap": "colour", style: { "--_cap": `var(--sk-${cap})`, "--_cap-l": COLORS[cap].l } as React.CSSProperties }
  return { "data-cap": fallback, style: {} as React.CSSProperties }
}
type Shade = "light" | "dark"
/** A colour is light at this lightness (OKLab L) and above: dark ink and an ink knob. Below it, light ink and a metal knob. */
export const LIGHT_FROM = 0.62

export const FINISHES: Record<Finish, { name: string; family: string }> = {
  matte: { name: "Matte", family: "Plastic" },
  "powder-coat": { name: "Powder coat", family: "Metal" },
  "bead-blast": { name: "Bead-blast", family: "Metal" },
  brushed: { name: "Brushed", family: "Metal" },
}
/** Light to dark by OKLab lightness (l). A colour is only its hex and its lightness: every highlight, shadow and ink
    is derived from l, so any colour takes the light the same way. Bodies are mostly neutral; the landmark colours
    (tangerine, ochre, sky, signal, brick, fern, cobalt) are for a part or two; umber and navy are deep colours for a body
    or a run of keys. None is never for state, and sit well apart
    from the six light tones, bar the two oranges, which sit near the active tone (check-palette.mjs names them). */
export const COLORS: Record<Color, { name: string; hex: string; l: number; neutral: boolean; deep?: boolean }> = {
  chalk: { name: "Chalk", hex: "#eceae5", l: 0.937, neutral: true },
  cream: { name: "Cream", hex: "#efdebb", l: 0.905, neutral: true },
  fog: { name: "Fog", hex: "#d9dad9", l: 0.887, neutral: true },
  putty: { name: "Putty", hex: "#d3cab7", l: 0.841, neutral: true },
  silver: { name: "Silver", hex: "#b9bfc6", l: 0.802, neutral: true },
  steel: { name: "Steel", hex: "#aaaaa8", l: 0.737, neutral: true },
  pewter: { name: "Pewter", hex: "#8f9194", l: 0.656, neutral: true },
  gunmetal: { name: "Gunmetal", hex: "#55575b", l: 0.456, neutral: true },
  graphite: { name: "Graphite", hex: "#343437", l: 0.326, neutral: true },
  carbon: { name: "Carbon", hex: "#1c1c1e", l: 0.227, neutral: true },
  umber: { name: "Umber", hex: "#6a4330", l: 0.423, neutral: false, deep: true },
  navy: { name: "Navy", hex: "#26365e", l: 0.34, neutral: false, deep: true },
  ochre: { name: "Ochre", hex: "#de9a16", l: 0.735, neutral: false },
  tangerine: { name: "Tangerine", hex: "#fd8706", l: 0.74, neutral: false },
  signal: { name: "Signal", hex: "#f74807", l: 0.65, neutral: false },
  brick: { name: "Brick", hex: "#aa2c1b", l: 0.49, neutral: false },
  fern: { name: "Fern", hex: "#116e25", l: 0.471, neutral: false },
  sky: { name: "Sky", hex: "#55a8db", l: 0.7, neutral: false },
  cobalt: { name: "Cobalt", hex: "#284bb6", l: 0.456, neutral: false },
}
export const shadeOf = (c: Color): Shade => (COLORS[c].l >= LIGHT_FROM ? "light" : "dark")
export const MATERIALS: Record<Material, { name: string; finish: Finish; color: Color }> = {
  studio: { name: "Studio", finish: "matte", color: "chalk" },
  office: { name: "Office", finish: "matte", color: "putty" },
  alloy: { name: "Alloy", finish: "bead-blast", color: "silver" },
  lathe: { name: "Lathe", finish: "brushed", color: "steel" },
  field: { name: "Field", finish: "bead-blast", color: "gunmetal" },
  night: { name: "Night", finish: "matte", color: "graphite" },
}

/** Resolve a surface. `material` sets finish and colour together; `finish` or `color` replaces one half.
    A part's own props come first, then the nearest <SynthKit>, then the Case it is in when that Case is given a
    material (see usePart), then Studio (matte, chalk). Case, Display and Screw default their own `material` prop, so
    neither an <SynthKit> nor a Case changes them. */
export function resolveSurface(p: { material?: Material; finish?: Finish; color?: Color }, ctx: Surface = {}) {
  const own = p.material ? MATERIALS[p.material] : undefined
  const near = ctx.material ? MATERIALS[ctx.material] : undefined
  const finish = p.finish ?? own?.finish ?? ctx.finish ?? near?.finish ?? "matte"
  const color = p.color ?? own?.color ?? ctx.color ?? near?.color ?? "chalk"
  const shade = shadeOf(color)
  return { finish, color, shade, attrs: { "data-finish": finish, "data-color": color, "data-shade": shade } }
}
type Surface = { material?: Material; finish?: Finish; color?: Color }
export const SPRING: Record<Weight, { k: number; c: number }> = {
  light: { k: 16000, c: 200 },
  medium: { k: 11000, c: 200 },
}

/* ---------- context: set material (or finish and colour), density and sound once for a region ---------- */
type Ctx = Surface & { silent?: boolean }
const SynthKitContext = React.createContext<Ctx>({})

export type SynthKitProps = Omit<React.ComponentProps<"div">, "color"> & {
  /** Sets the colour alone, over the material's. Default: the material's. */
  color?: Color
  /** Sets the finish alone, over the material's. Default: the material's. */
  finish?: Finish
  /** Sets the material for the parts inside it, a named finish and colour. A Case, Display, Screw, Jack or piano
   *  Keybed keeps its own. Inside a Case it draws no box, so its parts stay on the Case's grid. Default: the
   *  enclosing <SynthKit>'s, else studio. */
  material?: Material
  /** Sets where the sun is for everything inside it, as a direction such as "top-right" or in degrees. 0 is the top
   *  and 90 the right. Default: top-left. */
  sun?: Sun
  /** Sets the cell size for everything inside it, as compact (56px), default (72px) or large (88px). Default:
   *  default. */
  density?: Density
  /** Turns sound off for the parts inside it. Default: false. */
  silent?: boolean
}

export function SynthKit({ material, finish, color, density, silent, sun, className, style, children, ...props }: SynthKitProps) {
  const parent = React.useContext(SynthKitContext)
  const value = React.useMemo<Ctx>(() => {
    /* A region's own setting wins over its parent's, half by half, the same way a part resolves. */
    const own = material ? MATERIALS[material] : undefined
    const up = parent.material ? MATERIALS[parent.material] : undefined
    return {
      finish: finish ?? own?.finish ?? parent.finish ?? up?.finish,
      color: color ?? own?.color ?? parent.color ?? up?.color,
      silent: silent ?? parent.silent,
    }
  }, [material, finish, color, silent, parent.material, parent.finish, parent.color, parent.silent])
  /* inside a Case its parts must stay on the Case's grid, so it draws no box of its own there */
  const inCase = React.useContext(SurfaceContext) != null
  return (
    <SynthKitContext.Provider value={value}>
      <div
        data-density={density}
        className={className}
        style={{ ...(inCase ? { display: "contents" } : {}), ...(sun != null ? ({ "--sk-sun": `${sunAngle(sun)}deg` } as React.CSSProperties) : {}), ...style }}
        {...props}
      >
        {children}
      </div>
    </SynthKitContext.Provider>
  )
}

/* ---------- surface: what a print or flush part sits on ----------
   Print and flush parts sit straight on whatever is under them, so their ink and shading must be its. A Case hands
   its own surface to the parts written inside it, and a Pocket hands them the bed, which counts as Carbon in matte.
   A part that sets material, finish or color of its own keeps them. */
export const BED_SURFACE = { finish: "matte", color: "carbon" } as const satisfies { finish: Finish; color: Color }
type Ground = { finish: Finish; color: Color }
/* `outside`: in a Pocket, the case round it, for print that lands past the pocket's edge */
type Under = (Ground & { on?: "case" | "bed"; outside?: Ground }) | null
const SurfaceContext = React.createContext<Under>(null)
export function SurfaceProvider({ finish, color, on, outside, children }: Ground & { on?: "case" | "bed"; outside?: Ground; children: React.ReactNode }) {
  const v = React.useMemo(() => ({ finish, color, on, outside }), [finish, color, on, outside])
  return <SurfaceContext.Provider value={v}>{children}</SurfaceContext.Provider>
}

/* the material a Case is given, for its parts: only when the Case sets material, finish or color itself */
const CaseMaterialContext = React.createContext<Surface | null>(null)
export function CaseMaterialProvider({ value, children }: { value: Surface | null; children: React.ReactNode }) {
  return <CaseMaterialContext.Provider value={value}>{children}</CaseMaterialContext.Provider>
}

/** Whether a part is written inside a Case (or a Pocket in one), not in the page flow. */
export const useInCase = () => React.useContext(SurfaceContext) != null
/** The surface a part is written on: the case, or the bed inside a Pocket. Null outside a Case. */
export const useSurfaceUnder = () => React.useContext(SurfaceContext)

/** Cells a part takes: columns by rows, such as "2x1". Sizes go in quarter cells ("1.25x1"), never eighths: only
    positions take eighths. A finer size is drawn at the nearest quarter, and warns. */
export type Span = `${number}x${number}`
/** A position on the grid of the Case or Pocket a part is written in: column then row, counting from 1, such as
    "3,1". Eighth cells are allowed ("1.125,3.25"), so a part an odd number of quarters across can centre on one an
    even number across. A position before 1 is drawn at 1, and warns. */
export type At = `${number},${number}`
/** Grid tracks per cell, both ways: positions go in eighths, sizes in quarters. */
export const TRACKS = 8
const quarter = (n: number) => Math.max(0.25, Math.round(n * 4) / 4)
/** True when a number is a whole number of quarter cells. */
const onQuarter = (n: number) => Math.abs(n * 4 - Math.round(n * 4)) < 1e-6
/** True when a number is a whole number of eighth cells. */
const onEighth = (n: number) => Math.abs(n * 8 - Math.round(n * 8)) < 1e-6
/** "CxR" as numbers, in quarter cells. A size off the quarter grid is drawn at the nearest quarter, and warns. */
export function cells(span: string): [number, number] {
  const raw = span.toLowerCase().split("x").map((n) => parseFloat(n) || 1)
  const [c, r] = raw.map(quarter)
  if (raw.some((n) => !onQuarter(n) || n < 0.25)) warnOnce(`span "${span}" isn't in quarter cells, so it is drawn as "${c}x${r || c}". Write sizes in quarters (.25, .5, .75).`)
  return [c, r || c]
}
/** Grid placement: TRACKS tracks per cell both ways, so a position can fall on an eighth. With no `at`, the part
    flows into the next free cells, in the order it is written. */
export function place(at: string | undefined, cols: number, rows: number): React.CSSProperties {
  let [ac, ar] = (at || "").split(",").map((n) => parseFloat(n))
  /* the grid starts at 1: a position before it has no grid line, so the browser would drop it and flow the part
     somewhere else. It is drawn at 1 instead, and warns. */
  if (ac < 1 || ar < 1) {
    warnOnce(`at "${at}" is before the first cell, so it is drawn at "${Math.max(1, ac)},${Math.max(1, ar)}". Positions start at "1,1".`)
    ac = Math.max(1, ac); ar = Math.max(1, ar)
  }
  if ((ac && !onEighth(ac)) || (ar && !onEighth(ar))) {
    const q = (n: number) => Math.round((n - 1) * 8) / 8 + 1
    warnOnce(`at "${at}" isn't on the eighth grid, so it is drawn at "${ac ? q(ac) : ""},${ar ? q(ar) : ""}". Write positions in eighths (.125, .25, .375…).`)
  }
  return {
    gridColumn: `${ac ? `${Math.round((ac - 1) * TRACKS) + 1} / ` : ""}span ${Math.round(cols * TRACKS)}`,
    gridRow: `${ar ? `${Math.round((ar - 1) * TRACKS) + 1} / ` : ""}span ${Math.round(rows * TRACKS)}`,
  }
}

/** Shared props every part accepts. */
export type PartProps = {
  /** Sets the colour alone, over the material's. Keep landmark colours to one or two parts. Default: the
   *  material's. */
  color?: Color
  /** Sets the finish alone, over the material's. Default: the material's. */
  finish?: Finish
  /** Sets the material, a named finish and colour. Default: the nearest <SynthKit>'s, then its Case's if the Case
   *  sets one, else studio. */
  material?: Material
  /** Sets the cells it takes, as columns by rows, such as "2x1". Sizes go in quarter cells, such as "1.25x1". A
   *  finer size is drawn at the nearest quarter, and warns. See Sizes. Default: per part. */
  span?: Span
  /** Sets where it sits in a Case or Pocket, as column,row counted from 1, such as "3,1". Positions go in eighth
   *  cells, such as "1.125,3.25", so any part can centre on another. A finer position is drawn at the nearest
   *  eighth, and warns. Default: the next free cells, in the order written. */
  at?: At
  /** Turns its sound off. Default: the nearest <SynthKit>'s setting, else false. */
  silent?: boolean
}

/** Parts meant to lie over others, which a Case doesn't warn about: print (Print), a screw at a corner,
    and a Blank panel behind parts. */
export const OVERLAYS = new WeakSet<object>()
/** Stickers: things stuck on the case's face, off the grid. A Case draws them in one layer of their own: over
    Rules, under pockets, parts and their print, in the order written. Kept as a set so the core never depends on the sticker
    set that adds to it. */
export const STICKERS = new WeakSet<object>()
/** Parts whose `caption` is printed in the quarter cell under them (Key, Toggle), which a Case counts when it checks
    for overlaps. Another part's caption, such as a Dial's label, is printed inside its own cells. */
export const CAPTIONED = new WeakSet<object>()
/** Printed lines that frame parts (Print), which a Case checks no part sits on. */
export const RULES = new WeakSet<object>()
/** Panels that cover the case under them (Blank), which a Case checks no plain Print is hidden under. */
export const PLATES = new WeakSet<object>()
/** The span a part takes when it is given none, for parts whose default isn't 1x1, so a Case measures them rightly
    when it checks for overlaps. A function where the default depends on other props, such as a Fader's orientation. */
export const DEFAULT_SPANS = new WeakMap<object, Span | ((props: Record<string, unknown>) => Span)>()

/** The spans a part fits, as listed on its docs page: at least `min`, and at most `max` where it has one. */
/** The spans a part fits. `tile`: the part stands on a tile of its own, which belongs in a Pocket or, flush, on the
    case; written on bare case without flush it warns. */
export type Fit = { name: string; min: Span; max?: Span; tile?: boolean }

const warned = new Set<string>()
/** A part given a span outside what it fits doesn't draw properly, so say so in the console, once for each part
    and span. */
const warnedOnce = new Set<string>()
/** A console warning shown once per message, for a prop combination that can't be drawn as asked. */
/** Text for print set in capitals. CSS capitals turn the micro sign µ into a Greek capital M, so µTime would print
    as MTIME; µ keeps its own lower-case form, as it does on hardware. Anything but a string is passed through. */
export function caps(text: React.ReactNode): React.ReactNode {
  if (typeof text !== "string" || !/[µμ]/.test(text)) return text
  return text.split(/([µμ])/).map((t, i) => (i % 2 ? <span key={i} className="sk-nocaps">{t}</span> : t))
}
export function warnOnce(msg: string) { if (!warnedOnce.has(msg)) { warnedOnce.add(msg); console.warn(`SynthKit: ${msg}`) } }
/** A plain light is white, so on a pale body (lightness 0.7 and up: Sky, Steel and everything lighter) it hardly shows:
    lit, it reads as a ring, fainter than the dark socket of an unlit one. Say so, rather than change its colour. On
    Signal and Pewter, just under that, it is clear. */
export function warnPlain(tone: Tone | undefined, color: Color, name: string) {
  if (tone === "plain" && COLORS[color].l >= 0.7) warnOnce(`a plain light on a pale ${name} hardly shows: white on white reads as a ring. Use plain on a darker colour, or another tone.`)
}

/* ---------- printed text cut off by its part ----------
   A caption, label or legend stays inside its part: text longer than the part's width ends in an ellipsis at its
   edge, and never runs over the parts beside it. Cut-off text is lost from the panel, so say so, once for each text.
   Checked after layout (and again once the fonts load) whenever a part renders. Print checks its own. */
/** Where a flush knob's spilled label runs into something: another part, or past the case's edge. Null when clear. */
function spillHit(el: HTMLElement, part: HTMLElement): string | null {
  const r = el.getBoundingClientRect(), p = part.getBoundingClientRect()
  if (r.left >= p.left - 1 && r.right <= p.right + 1) return null
  const meets = (o: DOMRect) => o.width > 0 && o.height > 0 && r.left < o.right - 1 && r.right > o.left + 1 && r.top < o.bottom - 1 && r.bottom > o.top + 1
  const box = part.closest<HTMLElement>(".sk-case")
  if (!box) return null
  const c = box.getBoundingClientRect()
  if (r.left < c.left || r.right > c.right) return "past the case's edge"
  for (const o of box.querySelectorAll<HTMLElement>(".sk:not(.sk-case)")) {
    if (o === part || o.contains(part) || part.contains(o)) continue
    if (meets(o.getBoundingClientRect())) return "into another part"
  }
  return null
}
const CUT: [string, string][] = [[".sk-caption", "caption"], [".sk-lab", "label"], [".sk-lamp-label", "label"], [".sk-pad-legend", "legend"], [".sk-legend", "legend"], [".sk-pk-legend", "legend"]]
let cutPending = 0
function checkCut() {
  cutPending = 0
  for (const [sel, kind] of CUT) for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const text = el.textContent?.trim()
    if (!text || !el.offsetParent) continue
    const part = el.parentElement?.closest<HTMLElement>(".sk:not(.sk-case)")
    /* clipped inside its own box, or (an inline legend) wider than its part */
    const kc = part?.style.getPropertyValue("--_kc"), kr = part?.style.getPropertyValue("--_kr")
    const span = kc && kr ? `${kc}x${kr}` : ""
    const knob = !!part?.matches(".sk-dial,.sk-selector")
    /* a flush knob's label is printed on the case and may run past its cell: it warns only when it runs into another
       part or past the case's edge */
    if (knob && part!.hasAttribute("data-flush") && kind === "label") {
      const hit = spillHit(el, part!)
      if (hit) warnOnce(`the label "${text}" on a flush ${part!.matches(".sk-selector") ? "Selector" : part!.matches(".sk-encoder") ? "Encoder" : "Dial"}${span ? ` at span "${span}"` : ""} runs ${hit}. Give it more room, or shorten it.`)
      continue
    }
    const clipped = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1
    const over = !!part && el.getBoundingClientRect().width > part.getBoundingClientRect().width + 1
    if (!clipped && !over) continue
    warnOnce(`the ${kind} "${text}"${span ? ` on a part at span "${span}"` : ""} is longer than the part is wide, so it is cut off. Print holds about four capitals a cell: ${knob ? "shorten it, or make the knob flush so its label prints on the case and runs past the cell" : "shorten it, or give the part a wider span"}.`)
  }
}
/** Check, once the page has laid out, that no caption, label or legend is cut off by its part; warn for any that is. */
export function scheduleCutCheck() {
  if (typeof window === "undefined" || cutPending) return
  cutPending = requestAnimationFrame(() => requestAnimationFrame(checkCut))
}
if (typeof document !== "undefined") document.fonts?.ready.then(() => scheduleCutCheck())

function warnFit(fit: Fit, c: number, r: number) {
  const [minC, minR] = cells(fit.min), [maxC, maxR] = fit.max ? cells(fit.max) : [Infinity, Infinity]
  const small = c < minC || r < minR, large = c > maxC || r > maxR
  const key = `${fit.name} ${c}x${r}`
  if ((!small && !large) || warned.has(key)) return
  warned.add(key)
  console.warn(`SynthKit: ${/^[AEIOU]/.test(fit.name) ? "an" : "a"} ${fit.name} at span "${c}x${r}" is too ${small ? "small" : "large"} to draw properly. It fits ${fit.max ? (fit.max === fit.min ? `${fit.min} only` : `${fit.min} to ${fit.max}`) : `${fit.min} or larger`}.`)
}

/** Resolve the surface and silent from props then context; build the root attributes for a part. `square` parts
    (Dial, Selector) take their height from their width. `onSurface` parts (print, and flush parts) with no surface
    of their own take the one they sit on. `fit` is the spans the part fits: outside them it warns in the console. */
/** True inside a Pocket given perRow: its parts are spaced by the pocket, so they take no place of their own. */
export const SpreadContext = React.createContext(false)

/* Unstyled parts are the likeliest install fault: the stylesheets come from @synthkit/styles, imported in the global
   CSS by the shadcn command. The base theme always sets --sk-sun on :root, so its absence means it isn't loaded.
   Checked once, after the first part mounts. */
let stylesChecked = false
function checkStyles() {
  if (stylesChecked || typeof window === "undefined") return
  stylesChecked = true
  if (!getComputedStyle(document.querySelector(".tsugi-tape-console") ?? document.documentElement).getPropertyValue("--sk-sun").trim())
    warnOnce(`the stylesheets aren't loaded, so the parts are unstyled. The shadcn command adds them to your global CSS, after Tailwind: @import "@synthkit/styles/fonts.css", @import "@synthkit/styles/synthkit.css", then one line per part, such as @import "@synthkit/styles/dial.css". If they're missing, add the parts again, or install @synthkit/styles from npm and add the lines.`)
}

export function usePart(p: PartProps, defSpan: Span = "1x1", square = false, onSurface = false, fit?: Fit) {
  const near = React.useContext(SynthKitContext)
  const kase = React.useContext(CaseMaterialContext)
  /* an <SynthKit> sets its region's parts; a Case given a material fills in what no <SynthKit> set, half by half */
  const ctx = React.useMemo<Ctx>(() => {
    if (!kase) return near
    const m = kase.material ? MATERIALS[kase.material] : undefined
    return { ...near, finish: near.finish ?? kase.finish ?? m?.finish, color: near.color ?? kase.color ?? m?.color }
  }, [near, kase])
  const under = React.useContext(SurfaceContext)
  const silent = p.silent ?? ctx.silent ?? false
  let [c, r] = cells(p.span || defSpan)
  if (square) r = c
  React.useEffect(() => { if (fit) warnFit(fit, c, r) }, [fit?.name, fit?.min, fit?.max, c, r])
  React.useEffect(scheduleCutCheck)
  React.useEffect(checkStyles, [])
  React.useEffect(() => { if (!silent) armSound() }, [silent])
  const onCase = under?.on === "case"
  React.useEffect(() => {
    if (!fit?.tile || onSurface || !onCase || warned.has(`${fit.name} on case`)) return
    warned.add(`${fit.name} on case`)
    console.warn(`SynthKit: ${/^[AEIOU]/.test(fit.name) ? "an" : "a"} ${fit.name} is written on the case outside any Pocket, so its tile stands on the bare case. Put it in a Pocket, or give it flush to set it straight on the case.`)
  }, [fit?.name, fit?.tile, onSurface, onCase])
  const own = p.material || p.finish || p.color
  const surface = resolveSurface(onSurface && under && !own ? under : p, ctx)
  /* in a Pocket with perRow the pocket spaces its parts, so an at here would be dropped: say so */
  const spread = React.useContext(SpreadContext)
  if (spread && p.at) warnOnce(`a part at "${p.at}" is in a Pocket with perRow, which spaces its parts itself, so its at is left out. Leave out at, or perRow.`)
  const style = { "--_kc": c, "--_kr": r, ...(spread ? {} : place(p.at, c, r)) } as React.CSSProperties
  return { finish: surface.finish, color: surface.color, silent, cols: c, rows: r, style, shade: surface.shade, attrs: surface.attrs }
}

/* ---------- springs: a value that settles like a part with mass ---------- */
const RM = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null

/** Spring-return: a control that comes back to its rest when let go (a pitch wheel, a sprung lever, a thumbstick).
 *  `hold` stops any return in flight; `release(from)` runs the one shared spring from `from` (an offset from rest, in
 *  any unit) to 0, calling `onStep` each frame and `onRest` once it settles. Reduced motion jumps straight to rest. */
export function useSpringReturn(onStep: (x: number) => void, onRest?: () => void) {
  const raf = React.useRef(0)
  const cb = React.useRef({ onStep, onRest }); cb.current = { onStep, onRest }
  React.useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const hold = React.useCallback(() => { cancelAnimationFrame(raf.current); raf.current = 0 }, [])
  const release = React.useCallback((from: number) => {
    cancelAnimationFrame(raf.current)
    if (Math.abs(from) < 1e-4) return
    if (RM?.matches) { cb.current.onStep(0); cb.current.onRest?.(); return }
    const { k, c } = SPRING.medium
    let x = 1, v = 0, last = performance.now()
    const step = (t: number) => {
      const dt = Math.min(0.032, (t - last) / 1000); last = t
      const n = Math.ceil(dt / 0.004) || 1, h = dt / n
      for (let i = 0; i < n; i++) { v += (-k * x - c * v) * h; x += v * h }
      if (Math.abs(x) < 0.0008 && Math.abs(v) < 0.01) { raf.current = 0; cb.current.onStep(0); cb.current.onRest?.(); return }
      cb.current.onStep(x * from); raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
  }, [])
  return { hold, release }
}


/** How far a wheel or trackpad moves for one click of a turned part, in pixels. */
const WHEEL_CLICK = 50

/** A turned part's scroll wheel. It turns the part only while the part has focus, and then the page doesn't scroll, so
 *  scrolling past a panel never changes it. A wheel notch (50px or more) is one click; smaller moves, as a trackpad
 *  sends, add up to one click per 50px, and a change of direction starts the count again. `onEnd` runs once the wheel has been still for 300ms after turning it. */
export function useWheelTurn(ref: React.RefObject<HTMLElement | null>, onTurn: (clicks: number) => void, onEnd?: () => void, disabled?: boolean) {
  const cb = React.useRef({ onTurn, onEnd, disabled })
  cb.current = { onTurn, onEnd, disabled }
  React.useEffect(() => {
    const el = ref.current; if (!el) return
    let acc = 0, t = 0, turned = false
    const wheel = (e: WheelEvent) => {
      if (cb.current.disabled || document.activeElement !== el || !e.deltaY) return
      e.preventDefault()
      const px = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1)
      let n = 0
      if (Math.abs(px) >= WHEEL_CLICK) { acc = 0; n = -Math.sign(px) }
      else { if (Math.sign(px) !== Math.sign(acc)) acc = 0; acc += px; while (Math.abs(acc) >= WHEEL_CLICK) { n -= Math.sign(acc); acc -= Math.sign(acc) * WHEEL_CLICK } }
      if (n) { turned = true; cb.current.onTurn(n) }
      clearTimeout(t); t = window.setTimeout(() => { acc = 0; if (turned) { turned = false; cb.current.onEnd?.() } }, 300)
    }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => { el.removeEventListener("wheel", wheel); clearTimeout(t) }
  }, [ref])
}

/** Shows a turned part's value for a moment after a key or wheel turn, as a drag does: `flash()` turns it on, and it
 *  goes off a second after the last call. */
export function useFlash(ms = 1000): [boolean, () => void] {
  const [on, setOn] = React.useState(false)
  const t = React.useRef(0)
  React.useEffect(() => () => clearTimeout(t.current), [])
  const flash = React.useCallback(() => { setOn(true); clearTimeout(t.current); t.current = window.setTimeout(() => setOn(false), ms) }, [ms])
  return [on, flash]
}

/** Drives a CSS custom property on `ref` toward `target` with a critically-damped-ish spring. */
export function useSpringVar(
  ref: React.RefObject<HTMLElement | null>,
  name: string,
  target: number,
  opts: { weight?: Weight; min?: number; max?: number; onStop?: (v: number) => void } = {}
) {
  const st = React.useRef({ x: target, v: 0, raf: 0, last: 0, target })
  const o = React.useRef(opts)
  o.current = opts
  const paint = () => ref.current?.style.setProperty(name, st.current.x.toFixed(4))
  React.useLayoutEffect(paint, [])
  React.useEffect(() => {
    const s = st.current
    s.target = target
    if (RM?.matches) { s.x = target; s.v = 0; paint(); return }
    if (s.raf) return
    s.last = performance.now()
    const step = (t: number) => {
      const w = SPRING[o.current.weight ?? "medium"]
      const dt = Math.min(0.032, (t - s.last) / 1000); s.last = t
      const n = Math.ceil(dt / 0.004) || 1, h = dt / n
      for (let i = 0; i < n; i++) {
        let a = -w.k * (s.x - s.target) - w.c * s.v
        s.v += a * h; s.x += s.v * h
        if (o.current.max != null && s.x > o.current.max) { s.x = o.current.max; s.v = 0 }
        if (o.current.min != null && s.x < o.current.min) { s.x = o.current.min; s.v = 0 }
      }
      paint()
      if (Math.abs(s.x - s.target) < 0.0005 && Math.abs(s.v) < 0.005) {
        s.x = s.target; s.v = 0; paint(); s.raf = 0; o.current.onStop?.(s.x); return
      }
      s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }, [target])
  /* Clear the frame id too: StrictMode (and a remount) runs this cleanup and then the effects again, and a stale
     id would make the effect above think a spring is still running, so the part would never move. */
  React.useEffect(() => () => { cancelAnimationFrame(st.current.raf); st.current.raf = 0 }, [])
}

/* ---------- spin: a disc or a record gathering speed and running down ---------- */
/** Spins something on `ref` while `on`, by setting four properties on it each frame. --_v is how fast it is going,
    from 0 to 1; --_rot is its angle in degrees; --_drift is a creep of a few degrees either way; --_wob swings
    from -1 to 1 once every turn, in step with the angle, for anything that rocks as it goes round. It gathers speed
    quickly and runs down slowly, like something with weight. At speed you can't follow a turning disc, only sense
    it, the way a car's wheel or a propeller seems to creep forward and then back: --_drift is that creep, for the
    light on the disc to follow. It grows with the speed and is nothing at rest. `top` is the full speed in degrees
    a second; `drift` is how far the creep goes and `pace` how quickly it swings. With reduced motion on, nothing moves:
    --_rot stays put, and --_v goes straight to 1 or 0, so a playing part shows its at-speed look, still. */
export function useSpin(ref: React.RefObject<HTMLElement | null>, on: boolean, top: number, opts: { up?: number; down?: number; drift?: number; pace?: number } = {}) {
  const st = React.useRef({ v: 0, a: 0, t: 0, raf: 0, last: 0, target: 0 })
  const o = React.useRef({ top, ...opts })
  o.current = { top, ...opts }
  React.useEffect(() => {
    const el = ref.current, s = st.current
    if (!el) return
    s.target = on ? 1 : 0
    /* reduced motion: nothing turns, but a playing part still looks it. It shows its at-speed look, still: the marks
       smeared into rings, at once, with no spin-up and no creep. */
    if (RM?.matches) { s.v = s.target; el.style.setProperty("--_v", String(s.target)); el.style.setProperty("--_drift", "0"); el.style.setProperty("--_wob", "0"); return }
    if (s.raf) return
    s.last = performance.now()
    const step = (t: number) => {
      const { top, up = 0.45, down = 1.1, drift = 9, pace = 1 } = o.current
      const dt = Math.min(0.05, (t - s.last) / 1000); s.last = t
      s.v += (s.target - s.v) * (1 - Math.exp(-dt / (s.target > s.v ? up : down)))
      s.a = (s.a + s.v * top * dt) % 360
      s.t += dt
      if (!s.target && s.v < 0.003) { s.v = 0; s.raf = 0 } else s.raf = requestAnimationFrame(step)
      /* two slow swings that never quite repeat: forward a little, back a little */
      const creep = s.v * (drift * Math.sin(s.t * 2.1 * pace) + drift * 0.45 * Math.sin(s.t * 5.3 * pace + 1.3))
      el.style.setProperty("--_rot", s.a.toFixed(2)); el.style.setProperty("--_v", s.v.toFixed(3)); el.style.setProperty("--_drift", creep.toFixed(2))
      el.style.setProperty("--_wob", (s.v * Math.sin((s.a * Math.PI) / 180)).toFixed(3))
    }
    s.raf = requestAnimationFrame(step)
  }, [on])
  React.useEffect(() => () => { cancelAnimationFrame(st.current.raf); st.current.raf = 0 }, [])
}

/* ---------- press: the whole body drops into its well, short and sharp ---------- */
export type Trigger = "down" | "up"

/** Returns handlers to spread on the pressable element, and the pressed flag. Keys: Space and Enter press visually.
    trigger "down" (keys): the action fires as the part goes down, like a hardware switch. Mouse, pen and keyboard only:
    on touch it still fires on release, so starting a scroll on a key never triggers it.
    trigger "up" (buttons): fires on release, so sliding off cancels (WCAG 2.5.2). */
export function usePress(opts: { silent?: boolean; sound?: [SoundName, SoundName]; disabled?: boolean; trigger?: Trigger } = {}) {
  const [down, setDown] = React.useState(false)
  const downRef = React.useRef(false)
  downRef.current = down
  const fire = React.useRef({ synthetic: false, swallow: false })
  const [dn, up] = opts.sound ?? ["keyDown", "keyUp"]
  const early = opts.trigger === "down"
  const press = () => { if (!opts.disabled && !downRef.current) { downRef.current = true; setDown(true); if (!opts.silent) sound(dn) } }
  const release = () => { if (downRef.current) { downRef.current = false; setDown(false); if (!opts.silent) sound(up) } }
  /** Fire the element's click now, and swallow the native click that would follow on release. */
  const fireNow = (el: HTMLElement) => { fire.current.synthetic = true; el.click(); fire.current.synthetic = false; fire.current.swallow = true }
  return {
    down, press, release, early, fireNow,
    handlers: {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.button || opts.disabled) return
        fire.current.swallow = false
        e.currentTarget.setPointerCapture?.(e.pointerId); press()
        if (early && e.pointerType !== "touch") fireNow(e.currentTarget)
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        /* released outside the part: cancel (the pointer is captured, so the browser would still click) */
        const r = e.currentTarget.getBoundingClientRect()
        if (!early && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) fire.current.swallow = true
        release()
      },
      onPointerCancel: () => setDown(false),
      onLostPointerCapture: release,
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key !== " " && e.key !== "Enter") return
        if (e.repeat) { if (early) e.preventDefault(); return }
        press()
        if (early && !opts.disabled) { e.preventDefault(); fire.current.swallow = false; fireNow(e.currentTarget) }
      },
      onKeyUp: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") release() },
      onBlur: () => setDown(false),
      onClickCapture: (e: React.MouseEvent) => {
        if (fire.current.synthetic) return
        if (fire.current.swallow) { fire.current.swallow = false; e.preventDefault(); e.stopPropagation() }
      },
    },
  }
}

/* ---------- sound: subtle band-passed noise bursts, no samples ---------- */
export type SoundName = "keyDown" | "keyUp" | "insetDown" | "insetUp" | "padDown" | "padUp" | "tick" | "clunk" | "ratchet"
const SND: Record<SoundName, [number, number, number, number, number]> = {
  keyDown: [2300, 1.1, 0.011, 0.16, 6], keyUp: [3400, 1.3, 0.007, 0.07, 7],
  insetDown: [1500, 1, 0.013, 0.17, 5], insetUp: [2600, 1.2, 0.007, 0.06, 7],
  /* struck rubber: lower, wider and a little longer than a key's click, towards a thud; its release is barely heard */
  padDown: [720, 0.7, 0.024, 0.24, 4], padUp: [1800, 1, 0.006, 0.03, 7],
  tick: [3200, 1.2, 0.012, 0.14, 6], clunk: [1500, 0.9, 0.02, 0.22, 4], ratchet: [4600, 1.6, 0.004, 0.045, 8],
}
let AC: AudioContext | null = null
let lastRatchet = 0
export const synthkitSound = { enabled: true }

/* Starting the browser's audio blocks the page for up to ~200ms the first time, so the first click sound would stall
   the press or turn that made it. Once a part that sounds is on the page, the audio is started as soon as the page has
   been clicked or typed into, just after that event, so it is ready before a part needs it. Never before: audio
   started without a click is refused and warns in the console. */
let armed = false
/** The page's one audio context, made on first use and shared by the parts' clicks and by lib/sounds, so the browser
    starts its audio once. Null outside a browser or where Web Audio is missing. */
export function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  try { AC = AC || new (window.AudioContext || (window as any).webkitAudioContext)() } catch { return null }
  return AC
}
function startAudio() {
  if (AC || !synthkitSound.enabled) return
  audioContext()
}
function armSound() {
  if (armed || typeof window === "undefined") return
  armed = true
  const later = () => setTimeout(startAudio, 0)
  if ((navigator as any).userActivation?.hasBeenActive) { ("requestIdleCallback" in window ? requestIdleCallback : later)(startAudio); return }
  const once = () => { removeEventListener("pointerdown", once, true); removeEventListener("keydown", once, true); later() }
  addEventListener("pointerdown", once, true); addEventListener("keydown", once, true)
}
export function sound(name: SoundName) {
  if (!synthkitSound.enabled || typeof window === "undefined") return
  try {
    if (!audioContext()) return
    AC = AC!
    if (AC.state === "suspended") AC.resume()
    const now = AC.currentTime
    if (name === "ratchet") { if (now - lastRatchet < 0.04) return; lastRatchet = now }
    const [f, q, len, g, dec] = SND[name]
    const n = Math.max(8, Math.floor(AC.sampleRate * len)), buf = AC.createBuffer(1, n, AC.sampleRate), ch = buf.getChannelData(0)
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, dec)
    const src = AC.createBufferSource(), bp = AC.createBiquadFilter(), gn = AC.createGain()
    bp.type = "bandpass"; bp.frequency.value = f * (0.96 + Math.random() * 0.08); bp.Q.value = q; gn.gain.value = g
    src.buffer = buf; src.connect(bp).connect(gn).connect(AC.destination); src.start(now)
  } catch {}
}

/** Throttled detent sound: at most one per `minStep` of travel and per `minMs`. */
export function useDetentSound(silent: boolean, name: SoundName = "tick", minStep = 0.03, minMs = 45) {
  const last = React.useRef<{ x: number | null; t: number }>({ x: null, t: 0 })
  return (x: number) => {
    if (silent) return
    const t = performance.now(), l = last.current
    if (l.x != null && (Math.abs(x - l.x) < minStep || t - l.t < minMs)) return
    l.x = x; l.t = t; sound(name)
  }
}

/** Page-wide keyboard shortcut for a pressable part: presses on keydown, clicks on keyup. Ignores typing. */
/** Keys a focused control uses for itself: activating, leaving, and moving within it. */
const CONTROL_KEYS = new Set([" ", "Enter", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"])
export function useShortcut(key: string | undefined, target: React.RefObject<HTMLElement | null>, press: () => void, release: () => void, fireNow?: (el: HTMLElement) => void) {
  React.useEffect(() => {
    if (!key) return
    const hit = (e: KeyboardEvent) => (key === "Space" ? e.key === " " : e.key.toLowerCase() === key.toLowerCase())
    /* A focused control keeps only the keys it uses. Text fields and widgets that jump by typed letters (menus, lists,
       comboboxes) keep every key; any other control (a part you clicked, a button, a slider) keeps Space, Enter, Tab,
       Escape and the arrows, and lets a letter through, so a shortcut still plays after a click. */
    const owned = (e: KeyboardEvent) => {
      const t = (e.composedPath()[0] as HTMLElement) || document.activeElement
      if (!t || t === document.body || t === document.documentElement) return false
      if (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName)) return true
      if (t.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test((t as HTMLInputElement).type)) return true
      if (t.closest?.("[role=textbox],[role=searchbox],[role=combobox],[role=menu],[role=menubar],[role=listbox],[role=tree],[role=grid]")) return true
      return CONTROL_KEYS.has(e.key)
    }
    let held = false
    const kd = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !hit(e) || owned(e) || (target.current as HTMLButtonElement | null)?.disabled) return
      e.preventDefault(); held = true; press()
      if (fireNow && target.current) fireNow(target.current)
    }
    const ku = (e: KeyboardEvent) => { if (held && hit(e)) { e.preventDefault(); held = false; release(); if (!fireNow) target.current?.click() } }
    addEventListener("keydown", kd); addEventListener("keyup", ku)
    return () => { removeEventListener("keydown", kd); removeEventListener("keyup", ku) }
  }, [key])
}

/** Call both handlers. */
export function compose<E>(a?: (e: E) => void, b?: (e: E) => void) {
  return (e: E) => { a?.(e); b?.(e) }
}

/** Controlled-or-uncontrolled state, like Radix. */
export function useControlled<T>(value: T | undefined, def: T, onChange?: (v: T) => void) {
  const [inner, setInner] = React.useState(def)
  const ctl = value !== undefined
  const v = ctl ? (value as T) : inner
  const set = React.useCallback((n: T) => { if (!ctl) setInner(n); onChange?.(n) }, [ctl, onChange])
  return [v, set] as const
}

/** PlacedBody: a part that prints its label outside its window (Roller, Meter) sits on a raised panel when it is
    inside a Case, so the label never lands on the dark bed. In the page flow it adds nothing. */
export function PlacedBody({ placed, children }: { placed: boolean; children: React.ReactNode }) {
  return placed ? <div className="sk-panel sk-pbody">{children}</div> : <>{children}</>
}

/** KnobCap: the knob a turned part wears, drawn from straight above. It turns with the part's --_a and takes its cap
    colour (--_cl, --_ch, --_mc) from the part; the part sizes it. */
export function KnobCap({ knob, pointer }: { knob: Knob; pointer?: Pointer }) {
  const mark = <span className="sk-mark"><i /></span>
  if (knob === "fin" && pointer) warnOnce(`the fin knob is its own pointer; pointer="${pointer}" doesn't apply to it.`)
  return (
    <span className="sk-c sk-kn" data-knob={knob} data-pointer={knob === "fin" ? undefined : pointer} aria-hidden="true">
      {knob === "fin" ? <>
        <span className="sk-kn-collar" />
        <span className="sk-kn-hub" />
        <span className="sk-finw"><span className="sk-fin" /></span>
      </> : knob === "cylinder" ? <span className="sk-kn-top">{mark}</span>
        : knob === "fluted" ? <><span className="sk-kn-grip" /><span className="sk-kn-top">{mark}</span></>
        : knob === "skirt" ? <><span className="sk-kn-skirt">{mark}</span><span className="sk-kn-top" /></>
        : knob === "disc" ? <span className="sk-kn-top">{mark}</span>
        : <><span className="sk-kn-grip"><span className="sk-rot" /></span><span className="sk-kn-top">{mark}</span></>}
    </span>
  )
}

/** A fixed clear cover over a part, as on a turntable: plain acrylic, or smoked grey. */
export type Cover = "clear" | "smoke"
/** CoverGlass: the cover a part wears, seen from straight above. A clear lid shows as its edge, a band of light
    reflected from the sun, and a hinge block at each end of its back edge. It never opens and takes no presses:
    whatever is under it is pressed through it. The part's panel sizes it. */
export function CoverGlass({ tint }: { tint: Cover }) {
  return <span className="sk-cover" data-tint={tint} aria-hidden="true"><i /><i /></span>
}

/** Pip: the one place colour appears, and only for state. */
export function Pip({ tone = "active", on, className, ...props }: { tone?: Tone; on?: boolean } & React.ComponentProps<"span">) {
  return <span className={cn("sk-pip", className)} data-tone={tone} data-on={on ? "" : undefined} {...props} />
}
