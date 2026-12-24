/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Blank: a fixture. A plain panel in its own material that fills a slot, like a blanking plate in a rack.
   It never presses, turns or makes a sound. `screws` adds a screw at each corner. To print on it, give a Print the
   Blank's material (or finish and colour) and write it after the Blank; without them the Print is on the case under
   the Blank, hidden, and warns. */
import * as React from "react"
import { cn, OVERLAYS, PLATES, usePart, type PartProps } from "./synthkit"

export type BlankProps = Omit<PartProps, "silent"> & {
  /** Puts a screw in each corner. Default: false. */
  screws?: boolean
  className?: string
  style?: React.CSSProperties
}

/** The four corner screws a panel draws: steel (Lathe), the same as a Screw's default, whatever the panel's material. */
export function Screws() {
  const steel = { className: "sk sk-screw", "data-finish": "brushed", "data-color": "steel", "data-shade": "light" }
  return <><span {...steel} data-at="tl" /><span {...steel} data-at="tr" /><span {...steel} data-at="bl" /><span {...steel} data-at="br" /></>
}

export function Blank({ screws, material, finish, color, span, at, className, style }: BlankProps) {
  const part = usePart({ material, finish, color, span, at }, "1x1")
  return (
    <div className={cn("sk sk-fixture", className)} {...part.attrs} aria-hidden="true" style={{ ...part.style, ...style }}>
      <div className="sk-panel">{screws && <Screws />}</div>
    </div>
  )
}
OVERLAYS.add(Blank)
PLATES.add(Blank)
