/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Case: the body of an instrument. It holds parts on the cell grid, placed in quarter units both ways.
   With no Pocket, one dark bed fills the grid inside the frame, concentric with the parts; bed="none" leaves it out,
   so the whole grid is case. Place a <Pocket> and the bed is only where pockets sit, each holding the parts written
   in it: the case surface runs between them and around any empty area, as on a keyboard. Touching or overlapping
   pockets merge
   into one outline. Every corner of that outline is rounded: outside corners
   follow the parts (concentric), inside corners get a matching fillet, so the case never meets a pocket at a sharp step. */
import * as React from "react"
import { cn, SpreadContext, TRACKS, OVERLAYS, STICKERS, warnOnce, CAPTIONED, RULES, PLATES, DEFAULT_SPANS, SurfaceProvider, CaseMaterialProvider, useSurfaceUnder, BED_SURFACE, resolveSurface, cells, place, type Span, type At, type Material, type Finish, type Color, type Density } from "./synthkit"

export type CaseProps = Omit<React.ComponentProps<"div">, "color"> & {
  /** Sets how many cells wide the grid is. A part at column c that spans w columns needs at least c − 1 + w, so one
   *  at "1.5,1" spanning 16 needs 17. Default: 4. */
  cols?: number
  /** Sets how many cells tall the grid is. A part at row r that spans h rows needs at least r − 1 + h. Default: as
   *  tall as its parts, or its pockets. */
  rows?: number
  /** Sets the colour alone, over the material's. Default: from material. */
  color?: Color
  /** Sets the finish alone, over the material's. Default: from material. */
  finish?: Finish
  /** Sets the material of the case and its frame. Parts inside that set none of their own take it too, unless a
   *  <SynthKit> around the case sets theirs. A Display, Screw, Jack or piano Keybed keeps its own. Default: alloy,
   *  with studio parts. */
  material?: Material
  /** Sets the cell size of this case's grid, as compact (56px), default (72px) or large (88px). Default: from
   *  <SynthKit>, or default. */
  density?: Density
  /** Draws the cell lines, for laying out. Default: false. */
  grid?: boolean
  /** Names the instrument for screen readers. It isn't printed. */
  "aria-label"?: string
  /** Sets the dark bed when the case has no Pocket. full fills the grid, and none shows the case's surface across
   *  it. With a Pocket, the bed is only where pockets sit. Default: full. */
  bed?: "full" | "none"
  /** Colours the beds in the case, as a dark tone of any palette colour, such as brick under brick rubber keys. It
   *  reaches the full bed, its pockets and a Keybed's own. The bed is the colour mixed a third of the way to black,
   *  so a light colour makes a lighter bed. Default: carbon. */
  bedColor?: Color
  /** Makes the beds in the case a rubber mat in place of a recess. The keys stand in a plate edged with a fine seam,
   *  lit on the side away from the sun and shaded on the side toward it. Use it for a plate round rubber keys or pads,
   *  raised or level with the case. The mat is the bed's colour, a little darker, and rubber keys and pads on it have
   *  no dark ring. It reaches the full bed, its pockets and a Keybed's own. Default: false. */
  mat?: boolean
}

export type PocketProps = {
  /** Sets where the pocket starts on the Case, as column,row counted from 1, such as "3,1". Quarter cells work. */
  at: At
  /** Sets the cells it covers, as columns by rows, such as "4x1". */
  span: Span
  /** Holds the parts that sit in it, in the order written. A part's at counts from the pocket's top-left corner. */
  children?: React.ReactNode
  /** Spaces the parts out in rows of this many, in the order written, and the parts take no at. The room the span
   *  leaves over is shared evenly between and round them, across and down. Six 1x1 keys in a 7-cell row sit a
   *  seventh of a cell apart and a seventh from each end. Default: none, so parts sit with only the seam between
   *  them. */
  perRow?: number
}

/** A piece of dark bed cut into a Case, holding the parts that sit in it. The Case traces every Pocket into one
    outline, so pockets must be direct children of the Case. A pocket's bed is set on the Case, for every bed at
    once: bedColor colours it, and mat makes it a rubber plate edged with a seam, which rubber keys stand up out
    of, in place of a recess. For a plate round the keys, raised or level, give the Case mat. */
export function Pocket({ at, span, children, perRow }: PocketProps) {
  /* a sticker is placed on the case, never in a pocket, so one written here isn't drawn */
  if (React.Children.toArray(children).some((n) => React.isValidElement(n) && STICKERS.has(n.type as object)))
    warnOnce(`a Sticker is written inside the Pocket at "${at}", so it isn't drawn. Write stickers straight in the Case: their place counts from the case's grid.`)
  const kept = React.Children.toArray(children).filter((n) => !(React.isValidElement(n) && STICKERS.has(n.type as object)))
  const [c, r] = cells(span)
  const round = useSurfaceUnder()
  const outside = React.useMemo(() => (round ? { finish: round.finish, color: round.color } : undefined), [round])
  return (
    <SurfaceProvider {...BED_SURFACE} on="bed" outside={outside}>
      <div className="sk-pocket" data-per-row={perRow ? "" : undefined} style={{ ...place(at, c, r), ...(perRow ? { "--_pr": perRow } : {}) } as React.CSSProperties}>
        {perRow ? <SpreadContext.Provider value={true}>{kept}</SpreadContext.Provider> : kept}
      </div>
    </SurfaceProvider>
  )
}

/** One grid track: a cell and its seam, divided into TRACKS (eighths). */
export const track = `calc((var(--_U) + var(--_G)) / ${TRACKS})`

type Pt = [number, number]

/** Union of pocket rectangles on the track grid, traced into closed outlines (clockwise, filled on the right). */
function outlines(pockets: [string, string][], W: number, H: number): Pt[][] {
  const fill = new Uint8Array(W * H)
  for (const [at, span] of pockets) {
    const [ac, ar] = at.split(",").map(parseFloat), [c, r0] = span.toLowerCase().split("x").map(parseFloat)
    const r = r0 || c
    const x0 = Math.round((ac - 1) * TRACKS), y0 = Math.round((ar - 1) * TRACKS), x1 = x0 + Math.round(c * TRACKS), y1 = y0 + Math.round(r * TRACKS)
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) fill[y * W + x] = 1
  }
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && fill[y * W + x] === 1
  // directed boundary edges, keyed by start point; filled cell on the right of the direction of travel
  const next = new Map<string, Pt[]>()
  const add = (a: Pt, b: Pt) => { const k = a.join(","); (next.get(k) ?? next.set(k, []).get(k)!).push(b) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue
    if (!on(x, y - 1)) add([x, y], [x + 1, y])
    if (!on(x + 1, y)) add([x + 1, y], [x + 1, y + 1])
    if (!on(x, y + 1)) add([x + 1, y + 1], [x, y + 1])
    if (!on(x - 1, y)) add([x, y + 1], [x, y])
  }
  const loops: Pt[][] = []
  for (const [k, list] of next) {
    while (list.length) {
      const start = k.split(",").map(Number) as Pt
      const loop: Pt[] = [start]
      let cur = list.pop()!
      let prev = start
      while (cur.join(",") !== start.join(",")) {
        loop.push(cur)
        const outs = next.get(cur.join(","))!
        // at a pinch point prefer the right turn, so diagonal touches stay separate shapes
        const d: Pt = [cur[0] - prev[0], cur[1] - prev[1]]
        const right: Pt = [-d[1], d[0]]
        let i = outs.findIndex((p) => p[0] - cur[0] === right[0] && p[1] - cur[1] === right[1])
        if (i < 0) i = outs.length - 1
        prev = cur
        cur = outs.splice(i, 1)[0]
      }
      // keep only the corners
      const n = loop.length
      loops.push(loop.filter((p, i) => {
        const a = loop[(i - 1 + n) % n], b = loop[(i + 1) % n]
        return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0
      }))
    }
  }
  return loops
}

/** An outline as a path with every corner rounded by the same smoothed curve the parts use (a superellipse with
    exponent n = 2^K, as CSS corner-shape draws it), so a pocket stays concentric with the parts it holds.
    Outside corners round; inside corners get the mirror-image fillet. Radii clamp to half an edge.
    The outline sits half a seam outside the cells, so the dark rim at a pocket's edge equals the seam between parts. */
function roundedPath(raw: Pt[], r: number, n: number, e: number) {
  /* grow the outline by e on every side: each corner moves along the sum of its two edges' outward normals.
     Filled is on the right of travel, so an edge (dx, dy) faces outward along (dy, -dx). */
  const m = raw.length, STEPS = 14
  const loop: Pt[] = raw.map((p, i) => {
    const a = raw[(i - 1 + m) % m], b = raw[(i + 1) % m]
    const d1 = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])], d2 = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])]
    return [p[0] + e * (d1[1] + d2[1]), p[1] + e * (-d1[0] - d2[0])]
  })
  const pts: Pt[] = []
  for (let i = 0; i < m; i++) {
    const a = loop[(i - 1 + m) % m], p = loop[i], b = loop[(i + 1) % m]
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const k = Math.min(r, la / 2, lb / 2)
    const u: Pt = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], v: Pt = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb]
    for (let s = 0; s <= STEPS; s++) {
      const t = (s / STEPS) * (Math.PI / 2)
      const f = Math.pow(Math.cos(t), 2 / n), g = Math.pow(Math.sin(t), 2 / n)
      pts.push([p[0] + u[0] * k * (1 - g) + v[0] * k * (1 - f), p[1] + u[1] * k * (1 - g) + v[1] * k * (1 - f)])
    }
  }
  return "M" + pts.map((q) => `${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join("L") + "Z"
}

let warnedNone = false


type Placed = { name: string; at: string; c0: number; r0: number; c1: number; r1: number }
const warnedOverlap = new Set<string>()
/** Parts with an `at` that share cells, written straight in the Case or in the same Pocket. Parts don't stack, so the
    later one hides the earlier: say so in the console, once for each pair. A part with no span counts as one cell, its
    smallest, so this never warns about parts that don't touch. */
/** Where two placed rects meet, in the Case's own cells: "column 17, rows 5.5 to 7". */
function where(a: { c0: number; r0: number; c1: number; r1: number }, b: { c0: number; r0: number; c1: number; r1: number }) {
  const n = (x: number) => +x.toFixed(2)
  const span = (lo: number, hi: number, one: string, many: string) => (hi - lo <= 1.01 && Number.isInteger(n(lo)) ? `${one} ${n(lo)}` : `${many} ${n(lo)} to ${n(hi)}`)
  const c0 = Math.max(a.c0, b.c0), c1 = Math.min(a.c1, b.c1), r0 = Math.max(a.r0, b.r0), r1 = Math.min(a.r1, b.r1)
  return `${span(c0, c1, "column", "columns")}, ${span(r0, r1, "row", "rows")}`
}
function warnOverlaps(children: React.ReactNode) {
  const placed: Placed[] = []
  /* every placed part, and every Print, in the Case's own cells, to check no part sits on a Print's line */
  const all: Placed[] = []
  const rules: { at: string; edge: string; c0: number; r0: number; c1: number; r1: number }[] = []
  /* Blanks, and Prints that print on the case (no surface of their own), to find a Print hidden under a Blank */
  const plates: { at: string; c0: number; r0: number; c1: number; r1: number }[] = []
  const plain: { at: string; text: string; cx: number; cy: number }[] = []
  const walk = (nodes: React.ReactNode, dc: number, dr: number, scope: Placed[]) => {
    React.Children.forEach(nodes, (n) => {
      if (!React.isValidElement<{ at?: string; span?: string; caption?: string; children?: React.ReactNode }>(n)) return
      if (n.type === Pocket) {
        const [pc, pr] = (n.props.at ?? "1,1").split(",").map(parseFloat)
        walk(n.props.children, dc + pc - 1, dr + pr - 1, [])
        return
      }
      if (n.props.at && RULES.has(n.type as object)) {
        const [rc0, rr0] = n.props.at.split(",").map(parseFloat), [rw, rh] = cells(n.props.span || "2x1")
        rules.push({ at: n.props.at, edge: (n.props as { line?: string }).line ?? "none", c0: dc + rc0, r0: dr + rr0, c1: dc + rc0 + rw, r1: dr + rr0 + rh })
      }
      if (n.props.at && PLATES.has(n.type as object)) {
        const [bc, br] = n.props.at.split(",").map(parseFloat), [bw, bh] = cells(n.props.span || "1x1")
        plates.push({ at: n.props.at, c0: dc + bc, r0: dr + br, c1: dc + bc + bw, r1: dr + br + bh })
      }
      const surf = n.props as { material?: string; finish?: string; color?: string; text?: string }
      if (n.props.at && RULES.has(n.type as object) && !surf.material && !surf.finish && !surf.color) {
        const [pc, pr] = n.props.at.split(",").map(parseFloat), [pw, ph] = cells(n.props.span || "2x1")
        plain.push({ at: n.props.at, text: surf.text ?? "", cx: dc + pc + pw / 2, cy: dr + pr + ph / 2 })
      }
      if (!n.props.at || OVERLAYS.has(n.type as object)) return
      const [ac, ar] = n.props.at.split(",").map(parseFloat)
      /* a key's caption is printed in the quarter cell under it, so it counts */
      const def = DEFAULT_SPANS.get(n.type as object), span = n.props.span || (typeof def === "function" ? def(n.props as Record<string, unknown>) : def) || "1x1"
      const capH = n.props.caption && CAPTIONED.has(n.type as object) ? 0.25 : 0, capTop = capH && (n.props as { captionAt?: string }).captionAt === "top"
      const [w, h0] = cells(span), h = h0 + capH
      const name = typeof n.type === "function" ? (n.type as { displayName?: string; name: string }).displayName ?? (n.type as { name: string }).name : String(n.type)
      /* a key's reach grows its body past its cells, so it counts */
      const rc = (n.props as { reach?: { left?: number; right?: number; top?: number; bottom?: number } }).reach ?? {}
      const me = { name, at: n.props.at, c0: dc + ac - (rc.left ?? 0), r0: dr + ar - (capTop ? capH : 0) - (rc.top ?? 0), c1: dc + ac + w + (rc.right ?? 0), r1: dr + ar + h - (capTop ? capH : 0) + (rc.bottom ?? 0) }
      for (const o of scope) {
        if (me.c0 < o.c1 - 0.01 && o.c0 < me.c1 - 0.01 && me.r0 < o.r1 - 0.01 && o.r0 < me.r1 - 0.01) {
          const key = `${o.name}@${o.at}|${me.name}@${me.at}`
          if (warnedOverlap.has(key)) continue
          warnedOverlap.add(key)
          console.warn(`SynthKit: ${me.name} at "${me.at}" overlaps ${o.name} at "${o.at}" (they share ${where(me, o)}). Parts don't stack, so one hides the other.`)
        }
      }
      scope.push(me); all.push(me)
    })
  }
  walk(children, 0, 0, placed)
  /* A Print with no surface of its own prints on the case, so one whose centre is under a Blank is hidden by it */
  for (const p of plain) for (const b of plates) {
    if (p.cx <= b.c0 || p.cx >= b.c1 || p.cy <= b.r0 || p.cy >= b.r1) continue
    const key = `plate@${b.at}|print@${p.at}`
    if (warnedOverlap.has(key)) continue
    warnedOverlap.add(key)
    console.warn(`SynthKit: the Print${p.text ? ` "${p.text}"` : ""} at "${p.at}" prints on the case under the Blank at "${b.at}", so it is hidden. To print on the Blank, give the Print the Blank's material (or finish and colour) and write it after the Blank.`)
  }
  /* A Print's line is printed a little inside its own cells, so a part that reaches the Print's edge sits on the line,
     and its label or edge is crossed by it. Frame a group with a quarter cell to spare on each lined side. */
  const e = 0.01
  for (const r of rules) {
    const sides = r.edge === "box" ? ["top", "bottom", "left", "right"] : r.edge === "none" ? [] : [r.edge]
    for (const p of all) {
      const inside = p.c0 < r.c1 - e && r.c0 < p.c1 - e && p.r0 < r.r1 - e && r.r0 < p.r1 - e
      if (!inside) continue
      const on = sides.some((s) => (s === "top" && p.r0 <= r.r0 + e) || (s === "bottom" && p.r1 >= r.r1 - e) || (s === "left" && p.c0 <= r.c0 + e) || (s === "right" && p.c1 >= r.c1 - e))
      const key = `rule@${r.at}|${p.name}@${p.at}`
      if (!on || warnedOverlap.has(key)) continue
      warnedOverlap.add(key)
      console.warn(`SynthKit: the Print at "${r.at}" prints its line across ${p.name} at "${p.at}" (they meet at ${where(r, p)}). A Print's line runs just inside its cells, so give it a quarter cell more than the parts it frames on each lined side.`)
    }
  }
}

/** The bed drawn as pockets: the given rects merged into outlines and drawn as one SVG. Used by Case and Keybed. */
export function Pockets({ pockets, cols, rows }: { pockets: [string, string][]; cols: number; rows: number }) {
  const W = Math.round(cols * TRACKS), H = Math.round(rows * TRACKS)
  const ref = React.useRef<SVGSVGElement>(null)
  /* a hidden probe sized by the shape tokens: when radius, seam or smoothing change, its size changes and the
     outline is redrawn to match */
  const probe = React.useRef<HTMLSpanElement>(null)
  const [shape, setShape] = React.useState({ r: 1, n: 2, e: 0 })
  /* corner radius in grid units: the parts' own corner (radius × smoothing) plus a seam, read from the live tokens,
     with the same superellipse exponent the parts' corner-shape uses */
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const cs = getComputedStyle(el), px = (v: string) => parseFloat(cs.getPropertyValue(v)) || 0
      const sm = parseFloat(cs.getPropertyValue("--sk-smoothing")) || 0
      const smooth = !!CSS.supports?.("corner-shape", "superellipse(2)") && sm > 0
      const K = smooth ? Math.log2(Math.LN2 / Math.log(1 / (1 - 0.29289 / (1 + sm)))) : 1
      const unit = el.clientWidth / W
      const G = px("--sk-seam")
      /* the radius as laid out by the probe, so a radius given as a calc() reads as well as one in px */
      const radius = probe.current ? parseFloat(getComputedStyle(probe.current).width) - 1 : px("--sk-radius")
      if (unit) setShape({ r: (radius * (smooth ? 1 + sm : 1) + G) / unit, n: Math.pow(2, K), e: G / 2 / unit })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (probe.current) ro.observe(probe.current)
    return () => ro.disconnect()
  }, [W])
  const paths = React.useMemo(() => outlines(pockets, W, H).map((l) => roundedPath(l, shape.r, shape.n, shape.e)), [pockets, W, H, shape])
  const id = React.useId().replace(/:/g, "")
  return (
    <>
    <span ref={probe} aria-hidden style={{ position: "absolute", visibility: "hidden", pointerEvents: "none", width: "calc(var(--sk-radius) + 1px)", height: "calc(var(--sk-seam) + var(--sk-smoothing) * 100px + 1px)" }} />
    <svg ref={ref} className="sk-pockets" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden
      style={{ width: `calc((var(--_U) + var(--_G)) * ${cols})`, height: `calc((var(--_U) + var(--_G)) * ${rows})` }}>
      <defs>
        <filter id={`in${id}`} x="-5%" y="-5%" width="110%" height="110%">
          <feComponentTransfer in="SourceAlpha"><feFuncA type="table" tableValues="1 0" /></feComponentTransfer>
          {/* in grid tracks (an eighth of a cell): blur and drop scale with them */}
          <feGaussianBlur stdDeviation={0.03 * TRACKS} /><feOffset dy={0.025 * TRACKS} result="s" />
          <feFlood floodColor="#000" floodOpacity=".75" /><feComposite in2="s" operator="in" />
          <feComposite in2="SourceAlpha" operator="in" /><feMerge><feMergeNode in="SourceGraphic" /><feMergeNode /></feMerge>
        </filter>
      </defs>
      {paths.map((d, i) => <path key={i} d={d} filter={`url(#in${id})`} />)}
    </svg>
    </>
  )
}

/** The size tokens that are lengths, so need a unit: a bare number on one is ignored. */
const LENGTH_TOKENS = ["u", "seam", "frame", "radius"]

export function Case({ cols = 4, rows, material, finish, color, density, grid, bed = "full", bedColor, mat, className, style, children, ...props }: CaseProps) {
  const all = React.Children.toArray(children)
  const pockets = all.filter((c): c is React.ReactElement<PocketProps> => React.isValidElement(c) && c.type === Pocket).map((c) => [c.props.at, c.props.span] as [string, string])
  /* with a Pocket placed, the bed is only where pockets sit; with none, bed says full or none */
  const cut = pockets.length > 0 || bed === "none"
  if (pockets.length && bed === "none" && !warnedNone) { warnedNone = true; console.warn('SynthKit: a Case with bed="none" has a Pocket, so the bed is there. Leave out bed="none".') }
  /* stickers are drawn in one layer, wherever they're written: over Rules, under pockets, parts and their print */
  const isSticker = (n: React.ReactNode) => React.isValidElement(n) && STICKERS.has(n.type as object)
  const stickers = all.filter(isSticker), rest = all.filter((n) => !isSticker(n))
  React.useEffect(() => warnOverlaps(children))
  /* a length token given as a bare number is invalid CSS, so every rule that uses it is dropped without a word: the
     frame vanishes and the corners go square. Say so, with the unit to add. */
  const bedRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!bedRef.current) return
    const cs = getComputedStyle(bedRef.current)
    for (const t of LENGTH_TOKENS) {
      const v = cs.getPropertyValue(`--sk-${t}`).trim()
      if (/^-?[\d.]+$/.test(v) && parseFloat(v) !== 0) warnOnce(`--sk-${t} is set to ${v}, a bare number, so it is ignored and the case draws as if it weren't there. It is a length: write "${v}px".`)
    }
  })
  /* with no rows given, a Case with pockets is as tall as its lowest pocket */
  const pr = rows ?? (cut && pockets.length ? Math.max(...pockets.map(([at, span]) => parseFloat(at.split(",")[1]) - 1 + cells(span)[1])) : 0)
  const surface = resolveSurface({ material: material ?? "alloy", finish, color })
  /* only a material the Case is given passes to its parts: one left at Alloy keeps them Studio */
  const given = material || finish || color ? { material, finish, color } : null
  const passed = React.useMemo(() => given, [material, finish, color])
  const under = cut ? surface : BED_SURFACE
  return (
    <SurfaceProvider finish={under.finish} color={under.color} on={cut ? "case" : "bed"}>
      <div
        role={props["aria-label"] ? "group" : undefined}
        className={cn("sk sk-case", className)}
        {...surface.attrs}
        data-density={density}
        data-grid={grid ? "" : undefined}
        data-bed={cut ? "pockets" : "full"}
        data-bed-color={bedColor}
        data-mat={mat ? "" : undefined}
        style={{ "--_cols": cols, ...(bedColor ? { "--_bedc": `var(--sk-${bedColor})` } : {}), ...style } as React.CSSProperties}
        {...props}
      >
        <CaseMaterialProvider value={passed}>
        <div ref={bedRef} className="sk-bed" style={{ gridTemplateColumns: `repeat(${Math.round(cols * TRACKS)},${track})`, ...(rows ? { gridTemplateRows: `repeat(${Math.round(rows * TRACKS)},${track})` } : {}) }}>
          {cut && <Pockets pockets={pockets} cols={cols} rows={pr} />}
          {rest}
          {stickers.length > 0 && <div className="sk-stickers" aria-hidden="true">{stickers}</div>}
        </div>
        </CaseMaterialProvider>
      </div>
    </SurfaceProvider>
  )
}
