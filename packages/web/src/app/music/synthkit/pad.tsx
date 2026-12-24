/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Pad: a drum pad. A square of rubber that fills its cell in a dark well, struck rather than pressed: it goes down
   half the travel every part shares, on the same spring, and reports how hard it was hit (velocity) and, while held, how
   hard it is pressed (aftertouch), where the device can tell. It lights in its tone while pressed, or while lit: one
   light under its middle fills the rubber, brightest over the light (indicator="cap"), or the rubber stays unlit and
   the light shows round it as a ring (indicator="ring"). Either way a little leaks into the gap and stops at the well's edge.
   The rubber is drawn in synthkit.css, shared with a rubber Key. */
import * as React from "react"
import { caps, cn, usePart, usePress, useShortcut, useSpringVar, type Color, type Finish, type Material, type PartProps, type Tone, warnPlain } from "./synthkit"

export type PadProps = Omit<PartProps, "material" | "finish" | "color"> & {
  /** Sets the rubber's colour alone. Default: graphite, or the material's. */
  color?: Color
  /** Sets the rubber's finish alone. Default: matte, or the material's. */
  finish?: Finish
  /** Sets the rubber's material, a named finish and colour. Default: matte graphite. */
  material?: Material
  /** Prints small text in the top-left corner of the rubber, such as a pad number or a sound. It is also its name
   *  for screen readers. */
  legend?: string
  /** Sets the colour it lights in. Default: active. */
  tone?: Tone
  /** Sets the indicator's form. cap lights the rubber from one light under its middle. ring leaves the rubber unlit
   *  and lights round its edge. Default: cap. */
  indicator?: "cap" | "ring"
  /** Keeps the light on, for state held elsewhere, such as a step that plays or a sound that is loaded. Default:
   *  false. */
  lit?: boolean
  /** Runs with true and a velocity from 0 to 1 when struck, and with false when let go. Velocity comes from pen or
   *  touch pressure where the device reports it. A mouse or a key strikes at full velocity, 1. */
  onPressedChange?: (pressed: boolean, velocity: number) => void
  /** Runs while it is held, with how hard it is pressed (aftertouch), from 0 to 1. Only pens and some touch screens
   *  report it, so a mouse or a key never runs it. */
  onPressureChange?: (pressure: number) => void
  /** Sets a computer key that strikes it from anywhere on the page, at full velocity. It prints small in the
   *  top-right corner, opposite the legend. */
  shortcut?: string
  /** Locks it. Default: false. */
  disabled?: boolean
  className?: string
  style?: React.CSSProperties
  /** Names it for screen readers, when it has no legend. */
  "aria-label"?: string
  "aria-pressed"?: boolean
  "aria-expanded"?: boolean
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  controlRef?: React.Ref<HTMLButtonElement>
}

/** How hard a pointer struck: its pressure where the device reports one, or full for a mouse or a device that can't. */
const force = (e: React.PointerEvent) => (e.pointerType === "mouse" || !e.pressure || e.pressure === 0.5 ? 1 : Math.min(1, Math.max(0.05, e.pressure)))

export function Pad({ legend, tone = "active", indicator = "cap", lit, onPressedChange, onPressureChange, shortcut, disabled, material, finish, color, span, at, silent, className, style, controlRef, ...props }: PadProps) {
  /* rubber: matte graphite unless given its own material, finish or colour */
  const part = usePart({ material, finish: finish ?? (material ? undefined : "matte"), color: color ?? (material ? undefined : "graphite"), span, at, silent }, "1x1", false, false, { name: "Pad", min: "0.5x0.5" })
  warnPlain(tone, part.color, "Pad")
  const ref = React.useRef<HTMLButtonElement>(null)
  React.useImperativeHandle(controlRef, () => ref.current!)
  const { down, press, release, handlers } = usePress({ silent: part.silent, disabled, sound: ["padDown", "padUp"] })
  useShortcut(shortcut, ref, press, release)
  useSpringVar(ref, "--_p", down ? 1 : 0, { min: -0.08, max: 1 })
  const velocity = React.useRef(1)
  const cb = React.useRef({ onPressedChange, onPressureChange }); cb.current = { onPressedChange, onPressureChange }
  const was = React.useRef(false)
  React.useEffect(() => {
    if (down === was.current) return
    was.current = down
    cb.current.onPressedChange?.(down, down ? velocity.current : 0)
    if (!down) velocity.current = 1
  }, [down])
  return (
    <div className={cn("sk sk-pad", className)} {...part.attrs} data-tone={tone} data-indicator={indicator === "ring" ? "ring" : undefined} data-lit={down || lit ? "" : undefined} data-disabled={disabled ? "" : undefined} style={{ ...part.style, ...style }}>
      <div className="sk-well">
        <button
          ref={ref}
          type="button"
          className="sk-body"
          disabled={disabled}
          aria-label={props["aria-label"] ?? legend ?? "Pad"}
          aria-keyshortcuts={shortcut}
          /* lit is state held elsewhere, not a toggle, so it is described rather than announced as pressed */
          aria-description={lit ? "lit" : undefined}
          {...handlers}
          aria-pressed={props["aria-pressed"]}
          aria-expanded={props["aria-expanded"]}
          onClick={props.onClick}
          onPointerDown={(e) => { velocity.current = force(e); handlers.onPointerDown(e) }}
          onPointerMove={(e) => { if (down && e.pointerType !== "mouse" && e.pressure && e.pressure !== 0.5) cb.current.onPressureChange?.(Math.min(1, e.pressure)) }}
        >
          {legend && <span className="sk-pad-legend" aria-hidden="true">{caps(legend)}</span>}
          {shortcut && <span className="sk-pad-sc" aria-hidden="true">{shortcut === " " || shortcut === "Space" ? "␣" : shortcut === "Enter" ? "↵" : shortcut.length === 1 ? shortcut.toUpperCase() : shortcut}</span>}
        </button>
      </div>
    </div>
  )
}
