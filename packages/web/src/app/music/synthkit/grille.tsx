/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Grille: a fixture. A speaker grille: a panel cut through to the dark behind it, in one of nine patterns, on a square
   or round plate. `flush` drops the panel so the pattern is cut straight into whatever is under it. In a Case, a flush
   grille with no material of its own takes the Case's. It never presses, turns or makes a sound.
   Every pattern is drawn as holes in a 100x100 field: each hole dark, with the lit far wall of the hole showing as a
   sliver on the shadow side, so it follows the sun. Woven is wire rather than holes: each wire is lit across its round. */
import * as React from "react"
import { cn, usePart, type PartProps } from "./synthkit"
import { Screws } from "./blank"

export type GrillePattern = "holes" | "mesh" | "embossed" | "rings" | "louvres" | "split" | "bars" | "woven"

export type GrilleProps = Omit<PartProps, "silent"> & {
  /** Sets the pattern cut into it. holes is a square grid of round holes, and mesh a fine hex grid of pinholes.
   *  embossed has holes in a circle with pressed dimples round them. rings has round holes in concentric rings, and
   *  louvres has full-width slots. split has slots split down the middle, in a circle. bars has upright slots in a
   *  circle. woven is woven wire over the dark. Default: holes. */
  pattern?: GrillePattern
  /** Sets the plate's shape, as square or round. A round plate is a disc in the middle of its cells. Default:
   *  square. */
  shape?: "square" | "round"
  /** Drops the panel, so the pattern is cut straight into the surface under it. Default: false. */
  flush?: boolean
  /** Puts a screw in each corner of the panel. There are none when flush or round. Default: false. */
  screws?: boolean
  className?: string
  style?: React.CSSProperties
}

type Hole = { x: number; y: number; r?: number; w?: number; h?: number; dim?: boolean }

/** Each pattern's holes in a 100x100 field. */
const PATTERNS: Record<Exclude<GrillePattern, "woven"> | "roundHoles" | "roundLouvres", () => Hole[]> = {
  holes: () => { const o: Hole[] = []; const d = 7.4; for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) o.push({ x: 5.6 + c * d, y: 5.6 + r * d, r: 1.9 }); return o },
  mesh: () => { const o: Hole[] = []; const d = 3.4, h = d * Math.sqrt(3) / 2; for (let row = 0; row * h < 98; row++) for (let c = 0; c * d < 98; c++) o.push({ x: c * d + (row % 2 ? d / 2 : 0) + 1.5, y: row * h + 1.5, r: .9 }); return o },
  embossed: () => { const o: Hole[] = []; const d = 7.4; for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) { const x = 5.6 + c * d, y = 5.6 + r * d; o.push({ x, y, r: 2.6, dim: Math.hypot(x - 50, y - 50) > 36 }) } return o },
  rings: () => { const o: Hole[] = [{ x: 50, y: 50, r: 1.9 }]; for (let k = 1; k <= 7; k++) { const R = k * 6.3, n = Math.round(k * 6.4); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + k * .3; o.push({ x: 50 + R * Math.cos(a), y: 50 + R * Math.sin(a), r: 1.9 }) } } return o },
  louvres: () => Array.from({ length: 11 }, (_, i) => ({ x: 50, y: 9 + i * 8.2, w: 86, h: 3 })),
  split: () => { const o: Hole[] = []; const R = 44, n = 13; for (let i = 0; i < n; i++) { const y = 50 - R + (i + .5) * (2 * R / n), hw = Math.sqrt(Math.max(0, R * R - (y - 50) ** 2)); if (hw < 6) continue; const w = hw - 2.2; o.push({ x: 50 - 1.6 - w / 2, y, w, h: 2.6 }, { x: 50 + 1.6 + w / 2, y, w, h: 2.6 }) } return o },
  /* on a round plate, holes and louvres are drawn once as a field cut to the disc: only holes wholly inside it, and
     louvres as chords with round ends, never a hole or slot cut by the rim */
  roundHoles: () => PATTERNS.holes().filter((o) => Math.hypot(o.x - 50, o.y - 50) + o.r! <= 44),
  roundLouvres: () => PATTERNS.louvres().flatMap((o) => { const hw = Math.sqrt(Math.max(0, 44 * 44 - (o.y - 50) ** 2)) - 3; return hw < 6 ? [] : [{ ...o, w: hw * 2 }] }),
  bars: () => { const o: Hole[] = []; const R = 44, n = 13; for (let i = 0; i < n; i++) { const x = 50 - R + (i + .5) * (2 * R / n), hh = Math.sqrt(Math.max(0, R * R - (x - 50) ** 2)); o.push({ x, y: 50, w: 2.6, h: Math.max(4, 2 * hh - 6) }) } return o },
}
const shapeOf = (o: Hole, k: number) => o.r != null
  ? <circle key={k} cx={o.x} cy={o.y} r={o.r} />
  : <rect key={k} x={o.x - o.w! / 2} y={o.y - o.h! / 2} width={o.w} height={o.h} rx={Math.min(o.w!, o.h!) / 2} />

/** Holes and louvres repeat to fill any panel with whole holes only (a CSS mask tiled with space), so they suit long
    panels too; on a round plate they are drawn once instead, cut to the disc. The others are a field drawn once: mesh
    fills the panel, cropped at its edges; embossed, rings, split and bars keep their circle, centred. */
const TILED = new Set<GrillePattern>(["holes", "louvres"])

/** Holes cut through: the lit far wall (shifted to the shadow side by the sun, in CSS) under the dark hole. */
function Holes({ pattern, round }: { pattern: Exclude<GrillePattern, "woven">; round: boolean }) {
  const field = round && TILED.has(pattern) ? (pattern === "holes" ? "roundHoles" : "roundLouvres") : pattern
  const all = React.useMemo(() => PATTERNS[field](), [field])
  if (field === "holes" || field === "louvres") return <span className="sk-perf sk-gtile" aria-hidden="true" />
  if (field === "mesh") return <Mesh />
  const holes = all.filter((o) => !o.dim), dims = all.filter((o) => o.dim)
  return (
    <svg className="sk-perf" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g className="sk-perf-lip">{holes.map(shapeOf)}{dims.map(shapeOf)}</g>
      <g className="sk-perf-hole">{holes.map(shapeOf)}</g>
      <g className="sk-perf-dim">{dims.map(shapeOf)}</g>
    </svg>
  )
}

/** Mesh: the fine hex grid of pinholes, drawn as one SVG pattern tile per layer rather than a thousand circles, so a
    large grille stays cheap to restyle when the sun moves. Same pitch and holes as a field drawn hole by hole. */
function Mesh() {
  const id = React.useId().replace(/:/g, "")
  const d = 3.4, h = d * Math.sqrt(3) / 2, r = .9
  const tile = (cls: string) => <>{[[0, 0], [d, 0], [0, 2 * h], [d, 2 * h], [d / 2, h]].map(([x, y], k) => <circle key={k} cx={x} cy={y} r={r} className={cls} />)}</>
  /* the field: the holes' extent, so no part-hole shows at its edges */
  const field = { x: .75, y: 0, width: 98.6, height: 100 }
  return (
    <svg className="sk-perf" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id={`l${id}`} x={1.5} y={1.5} width={d} height={2 * h} patternUnits="userSpaceOnUse">{tile("sk-perf-lipfill")}</pattern>
        <pattern id={`o${id}`} x={1.5} y={1.5} width={d} height={2 * h} patternUnits="userSpaceOnUse">{tile("sk-perf-holefill")}</pattern>
      </defs>
      <g className="sk-perf-lip"><rect {...field} fill={`url(#l${id})`} /></g>
      <rect {...field} fill={`url(#o${id})`} />
    </svg>
  )
}

/** Woven wire over the dark: wires over and under each other, each lit across its round from the sun's side. */
function Woven() {
  const id = React.useId().replace(/:/g, "")
  const p = 5, wd = 2.1
  /* the sun, read from --sk-sun where the grille is drawn: which side of each wire is lit */
  const ref = React.useRef<SVGSVGElement>(null)
  const [sun, setSun] = React.useState(315)
  React.useLayoutEffect(() => { const s = ref.current && parseFloat(getComputedStyle(ref.current).getPropertyValue("--sk-sun")); if (Number.isFinite(s)) setSun(s as number) })
  const lx = Math.sin((sun * Math.PI) / 180), ly = -Math.cos((sun * Math.PI) / 180)
  const end = (v: number) => [`${50 - v * 50}%`, `${50 + v * 50}%`]
  const [x0, x1] = end(lx), [y0, y1] = end(ly)
  const H = `url(#h${id})`, V = `url(#v${id})`
  return (
    <svg ref={ref} className="sk-perf sk-woven" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        {/* stops run lit to shade, from the sun's side across each wire */}
        <linearGradient id={`h${id}`} x1="0" y1={y0} x2="0" y2={y1}><stop offset="0" className="sk-wire-hi" /><stop offset=".45" className="sk-wire" /><stop offset="1" className="sk-wire-lo" /></linearGradient>
        <linearGradient id={`v${id}`} x1={x0} y1="0" x2={x1} y2="0"><stop offset="0" className="sk-wire-hi" /><stop offset=".45" className="sk-wire" /><stop offset="1" className="sk-wire-lo" /></linearGradient>
        <pattern id={`p${id}`} width={p * 2} height={p * 2} patternUnits="userSpaceOnUse">
          {/* a plain weave: at each crossing one wire passes over the other, alternating, so every wire goes over,
              under, over along its length. The wire drawn last at a crossing is the one on top. */}
          <rect x={0} y={p * .5 - wd / 2} width={p} height={wd} fill={H} />
          <rect x={p} y={p * 1.5 - wd / 2} width={p} height={wd} fill={H} />
          <rect x={p * .5 - wd / 2} y={p} width={wd} height={p} fill={V} />
          <rect x={p * 1.5 - wd / 2} y={0} width={wd} height={p} fill={V} />
          <rect x={p * .5 - wd / 2} y={0} width={wd} height={p} fill={V} />
          <rect x={p * 1.5 - wd / 2} y={p} width={wd} height={p} fill={V} />
          <rect x={p} y={p * .5 - wd / 2} width={p} height={wd} fill={H} />
          <rect x={0} y={p * 1.5 - wd / 2} width={p} height={wd} fill={H} />
        </pattern>
      </defs>
      <rect width="100" height="100" className="sk-perf-back" />
      <circle cx="50" cy="50" r="34" className="sk-perf-cone" />
      <rect width="100" height="100" fill={`url(#p${id})`} />
    </svg>
  )
}

export function Grille({ pattern = "holes", shape = "square", flush, screws, material, finish, color, span, at, className, style }: GrilleProps) {
  const part = usePart({ material, finish, color, span, at }, "2x2", false, flush, { name: "Grille", min: "1x1" })
  const round = shape === "round"
  return (
    <div className={cn("sk sk-fixture sk-grille", className)} {...part.attrs} data-flush={flush ? "" : undefined} data-shape={shape} data-pattern={pattern}
      data-screws={screws && !flush && !round ? "" : undefined} aria-hidden="true" style={{ ...part.style, ...style }}>
      <div className="sk-panel">
        {pattern === "woven" ? <Woven /> : <Holes pattern={pattern} round={round} />}
        {screws && !flush && !round && <Screws />}
      </div>
    </div>
  )
}
