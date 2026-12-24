/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Ribbon: a touch strip. A flat strip set into the surface; touch it and the value jumps to your finger, slide along it
   and the value follows. A row of lights in the strip shows the value. With spring it is a pitch strip: lift your
   finger and the value returns to the centre. Without, it holds where you left it, like a mod strip. Arrow keys move
   it too. role="slider". */
import * as React from "react"
import { caps, cn, usePart, useControlled, useSpringReturn, warnOnce, DEFAULT_SPANS, type PartProps, type Tone } from "./synthkit"

export type RibbonProps = PartProps & {
  /** Sets the value, when you control it. */
  value?: number
  /** Sets the value it starts at, when it controls itself. Default: the centre with spring, min without. */
  defaultValue?: number
  /** Runs as it moves and as it returns, with the new value. */
  onValueChange?: (v: number) => void
  /** Sets the low end of the range. Default: 0. */
  min?: number
  /** Sets the high end of the range. Default: 100. */
  max?: number
  /** Returns to the centre of its range when you lift your finger, like a pitch strip. Its lights then run from the
   *  centre to the value. Default: false. */
  spring?: boolean
  /** Sets which way it runs. The default span is 1x3 vertical and 3x1 horizontal. Default: horizontal. */
  orientation?: "vertical" | "horizontal"
  /** Prints a label on the body, which is also its name for screen readers. A horizontal Ribbon with a label needs a
   *  cell's height, such as span="3x1"; under that, name it with aria-label. */
  label?: string
  /** Sets the colour of its lights. Default: active. */
  tone?: Tone
  /** Drops the body, so the strip is set straight into the surface under it and takes that surface. Default: false. */
  flush?: boolean
  /** Locks it in place. Default: false. */
  disabled?: boolean
  className?: string
  style?: React.CSSProperties
  /** Names it for screen readers, when it has no label. */
  "aria-label"?: string
  "aria-valuetext"?: string
}

const LIGHTS = 15

export function Ribbon({ value: vIn, defaultValue, onValueChange, min = 0, max = 100, spring = false, orientation = "horizontal", label, tone = "active", flush, disabled, material, finish, color, span, at, silent, className, style, ...p }: RibbonProps) {
  const h = orientation === "horizontal"
  const part = usePart({ material, finish, color, span, at, silent }, h ? "3x1" : "1x3", false, flush, { name: "Ribbon", min: h ? "2x0.5" : "0.5x2", tile: true })
  /* a strip in a half-height body fills it, leaving its label no room */
  if (h && label && part.rows < 1) warnOnce(`a horizontal Ribbon with a label needs a cell's height, such as span="3x1"; at ${part.cols}x${part.rows} its label "${label}" has no room. Name it with aria-label instead.`)
  const mid = (min + max) / 2, range = max - min || 1
  const [v, setV] = useControlled(vIn, defaultValue ?? (spring ? mid : min), onValueChange)
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const vRef = React.useRef(v); vRef.current = v
  const el = React.useRef<HTMLDivElement>(null)
  const down = React.useRef(false)
  const [touched, setTouched] = React.useState(false)
  const ret = useSpringReturn((x) => setV(mid + x))
  const release = () => { down.current = false; setTouched(false); if (spring) ret.release(vRef.current - mid) }
  const hold = () => { down.current = true; setTouched(true); ret.hold() }
  /* where the finger is along the strip, as a value */
  const at1 = (e: React.PointerEvent) => {
    const r = el.current!.getBoundingClientRect()
    const t = h ? (e.clientX - r.left) / r.width : 1 - (e.clientY - r.top) / r.height
    return clamp(min + Math.min(1, Math.max(0, t)) * range)
  }
  /* the lights: lit from the start to the value, or from the centre with spring */
  const f = (v - min) / range
  const lit = (i: number) => {
    const c = (i + 0.5) / LIGHTS
    if (!spring) return c <= f + 0.5 / LIGHTS && f > 0
    const lo = Math.min(0.5, f), hi = Math.max(0.5, f)
    return Math.abs(c - 0.5) < 0.5 / LIGHTS || (c >= lo - 0.5 / LIGHTS && c <= hi + 0.5 / LIGHTS)
  }
  return (
    <div className={cn("sk sk-ribbon", className)} {...part.attrs} data-orientation={orientation} data-flush={flush ? "" : undefined} data-disabled={disabled ? "" : undefined} data-touched={touched ? "" : undefined} style={{ ...part.style, ...style }}>
      <div className="sk-well">
        <div className="sk-body">
          <div
            ref={el}
            className="sk-ribbon-strip"
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={p["aria-label"] ?? label}
            aria-disabled={disabled || undefined}
            aria-orientation={orientation}
            aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(v)}
            aria-valuetext={p["aria-valuetext"]}
            onPointerDown={(e) => { if (e.button || disabled) return; el.current!.focus({ preventScroll: true }); el.current!.setPointerCapture(e.pointerId); hold(); setV(at1(e)) }}
            onPointerMove={(e) => { if (down.current) setV(at1(e)) }}
            onPointerUp={() => { if (down.current) release() }}
            onLostPointerCapture={() => { if (down.current) release() }}
            onKeyDown={(e) => {
              if (disabled) return
              const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 } as Record<string, number>
              if (k[e.key]) { e.preventDefault(); hold(); setV(clamp(vRef.current + (k[e.key] * range) / 20)) }
              else if (e.key === "Home") { e.preventDefault(); hold(); setV(min) }
              else if (e.key === "End") { e.preventDefault(); hold(); setV(max) }
            }}
            onKeyUp={() => { if (down.current) release() }}
            onBlur={() => { if (down.current) release() }}
          >
            <span className="sk-ribbon-lights" aria-hidden="true" data-tone={tone}>
              {Array.from({ length: LIGHTS }, (_, i) => <i key={i} data-on={lit(i) ? "" : undefined} />)}
            </span>
          </div>
          {label && <span className="sk-lab">{caps(label)}</span>}
        </div>
      </div>
    </div>
  )
}
DEFAULT_SPANS.set(Ribbon, (p) => (p.orientation === "vertical" ? "1x3" : "3x1"))
