/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Slide: a square cap that slides along a short coloured channel between two or three named positions, like a
   mixer's mode switch. It fits one cell. Off-centre, the cap shows its side wall toward the middle, as a real cap seen
   from in front of the panel does. The cap snaps to each position with a clunk. Drag it, click a position, or use the arrow keys.
   role="slider" with aria-valuetext naming the position. */
import * as React from "react"
import { caps, cn, usePart, useSpringVar, useDetentSound, useControlled, type PartProps, type Color, capAttrs } from "./synthkit"

export type SlideSwitchProps = PartProps & {
  /** Lists the positions, left to right, two or three in one cell. With three, names print at 9px. At compact
   *  density, keep each to three letters, such as Lo, Mid, Hi. */
  options?: string[]
  /** Sets the position, when you control it. */
  value?: string
  /** Sets the position it starts on, when it controls itself. Default: the first. */
  defaultValue?: string
  /** Runs when the cap lands on a new position, with that position. */
  onValueChange?: (v: string) => void
  /** Prints a label in place of the position names, where labelAt puts them. */
  label?: string
  /** Sets where the position names, or the label, print, as top (over the channel) or bottom (under it), in line
   *  with a Dial's label there. Default: top. */
  labelAt?: "top" | "bottom"
  /** Colours the cap, in any palette colour. Its channel takes a dark shade of it. Default: the active colour. */
  cap?: Color
  /** Drops the body, so the channel is cut straight into the surface under it and the switch takes that surface.
   *  Default: false. */
  flush?: boolean
  /** Locks it. Default: false. */
  disabled?: boolean
  className?: string
  style?: React.CSSProperties
  /** Names it for screen readers, when it has no label. */
  "aria-label"?: string
}

export function SlideSwitch({ options = ["Off", "On"], value, defaultValue, onValueChange, label, labelAt = "top", cap, flush, disabled, material, finish, color, span, at, silent, className, style, ...props }: SlideSwitchProps) {
  const part = usePart({ material, finish, color, span, at, silent }, "1x1", false, !!flush, { name: "SlideSwitch", min: "1x1", max: "1x1", tile: true })
  const [v, setV] = useControlled(value, defaultValue ?? options[0], onValueChange)
  const n = options.length, i = Math.max(0, options.indexOf(v))
  const f = n > 1 ? i / (n - 1) : 0
  const body = React.useRef<HTMLDivElement>(null)
  const chan = React.useRef<HTMLSpanElement>(null)
  const [drag, setDrag] = React.useState<number | null>(null)
  const clunk = useDetentSound(part.silent, "clunk", 0.01, 60)
  useSpringVar(body, "--_f", drag ?? f)
  const go = (k: number) => { const j = Math.min(n - 1, Math.max(0, k)); if (j !== i) { setV(options[j]); clunk(j / Math.max(1, n - 1)) } }
  const fracAt = (x: number) => { const r = chan.current!.getBoundingClientRect(); const c = r.height; return Math.min(1, Math.max(0, (x - r.left - c / 2) / (r.width - c))) }
  return (
    <div className={cn("sk sk-slide", className)} {...part.attrs} data-flush={flush ? "" : undefined} data-cap={capAttrs(cap, "signal")["data-cap"]} data-n={n} data-label-at={labelAt} data-disabled={disabled ? "" : undefined} data-active={drag != null ? "" : undefined} style={{ ...part.style, ...capAttrs(cap, "signal").style, ...style }}>
      <div className="sk-well">
        <div
          ref={body}
          className="sk-body"
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={props["aria-label"] ?? label ?? "Switch"}
          aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={options[i]}
          aria-disabled={disabled || undefined}
          onPointerDown={(e) => {
            if (e.button || disabled) return
            e.preventDefault(); body.current!.focus({ preventScroll: true }); body.current!.setPointerCapture(e.pointerId)
            setDrag(fracAt(e.clientX))
          }}
          onPointerMove={(e) => { if (drag == null) return; const x = fracAt(e.clientX); setDrag(x); go(Math.round(x * (n - 1))) }}
          onPointerUp={(e) => { if (drag == null) return; go(Math.round(fracAt(e.clientX) * (n - 1))); setDrag(null) }}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={(e) => {
            const k = e.key
            if (k === "ArrowRight" || k === "ArrowUp") go(i + 1)
            else if (k === "ArrowLeft" || k === "ArrowDown") go(i - 1)
            else if (k === "Home") go(0)
            else if (k === "End") go(n - 1)
            else if (k === " " || k === "Enter") go(i + 1 > n - 1 ? 0 : i + 1)
            else return
            e.preventDefault()
          }}
        >
          <span className="sk-slide-print" aria-hidden="true">
            {label
              ? <span className="sk-lab">{caps(label)}</span>
              : options.map((o, k) => <span key={o} className="sk-lab" data-on={k === i ? "" : undefined} style={{ left: `calc(var(--_c) / 2 + (100% - var(--_c)) * ${n > 1 ? k / (n - 1) : 0})` }}>{o}</span>)}
          </span>
          <span ref={chan} className="sk-chan"><span className="sk-slcap" /></span>
        </div>
      </div>
    </div>
  )
}
