/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Lamp: a light on the panel. One lens, lit or unlit in a tone, with its name printed beside it; or a ladder of
   lenses lit from one end, for a level or a run of steps. It sits straight on the surface under it, like print, and
   takes that surface's ink for its name. A lit lens is solid colour with a darker ring and a pin of specular, and spills
   a little of its tone onto the panel round it, centred whatever the sun. It shows state and does nothing when pressed. */
import * as React from "react"
import { caps, cn, usePart, type PartProps, type Tone, DEFAULT_SPANS, warnPlain } from "./synthkit"

export type LampProps = Omit<PartProps, "silent"> & {
  /** Sets the colour it lights in. Default: active. */
  tone?: Tone
  /** Lights a single lamp. A ladder uses level instead. Default: false. */
  on?: boolean
  /** Names the lamp for screen readers. A single lamp also prints it beside itself, in the ink of the surface under
   *  it; a ladder doesn't print it. */
  label?: string
  /** Sets how many lenses it has, 1 for a single lamp or more for a ladder. Default: 1. */
  count?: number
  /** Sets how many of a ladder's lenses are lit, from the bottom, or from the left when horizontal. Default: 0. */
  level?: number
  /** Sets how many lenses at a ladder's far end light in the alert tone, as on a level meter. Default: 0. */
  peak?: number
  /** Sets which way a ladder runs. Default: vertical. */
  orientation?: "vertical" | "horizontal"
  /** Sets the lens shape, as round or a bar like a level meter's. Default: round. */
  shape?: "round" | "bar"
  className?: string
  style?: React.CSSProperties
}

const warned = new Set<string>()
const warnOnce = (msg: string) => { if (!warned.has(msg)) { warned.add(msg); console.warn(`SynthKit: ${msg}`) } }

export function Lamp({ tone = "active", on, label, count = 1, level = 0, peak = 0, orientation = "vertical", shape = "round", material, finish, color, span, at, className, style }: LampProps) {
  const part = usePart({ material, finish, color, span, at }, "0.25x0.25", false, true, { name: "Lamp", min: "0.25x0.25" })
  warnPlain(tone, part.color, "Lamp")
  const n = Math.max(1, Math.round(count))
  if (n > 1 && on) warnOnce("a Lamp with a count of more than 1 is a ladder; it lights by level, not on.")
  if (level > n) warnOnce(`a Lamp ladder of ${n} can't light ${level}; it lights all ${n}.`)
  const lit = n === 1 ? !!on : Math.min(n, Math.max(0, Math.round(level)))
  const lenses = Array.from({ length: n }, (_, i) => {
    const isLit = n === 1 ? lit === true : i < (lit as number)
    const hot = n > 1 && i >= n - peak
    return <span key={i} className="sk-lamp-lens" data-on={isLit ? "" : undefined} data-tone={hot ? "alert" : tone} />
  })
  const a11y = n === 1
    ? { role: "img", "aria-label": `${label ?? "Lamp"}: ${lit ? "on" : "off"}` }
    : { role: "meter", "aria-label": label ?? "Level", "aria-valuemin": 0, "aria-valuemax": n, "aria-valuenow": lit as number }
  return (
    <div className={cn("sk sk-print sk-lamp", className)} {...part.attrs} data-count={n > 1 ? "" : undefined} data-orientation={orientation} data-shape={shape} style={{ ...part.style, ...style }} {...a11y}>
      <span className="sk-lamp-lenses">{orientation === "vertical" && n > 1 ? lenses.reverse() : lenses}</span>
      {n === 1 && label && <span className="sk-lamp-label" aria-hidden="true">{caps(label)}</span>}
    </div>
  )
}
DEFAULT_SPANS.set(Lamp, "0.25x0.25")
