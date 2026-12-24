/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Screw: a fixture. One pan head, centred in its span, in its own material (steel by default, the same as the screws a
   Blank or Grille draws). Place it at a corner or along a rail. `drive` cuts a slot, a cross or a hex socket into the
   head; the cut never turns with the sunlight. */
import * as React from "react"
import { cn, OVERLAYS, usePart, type PartProps, type Material } from "./synthkit"

export type ScrewProps = Omit<PartProps, "silent"> & {
  /** Sets the cut in the head, as none (a plain dome), slot, cross or hex (a hex socket). Default: none. */
  drive?: "none" | "slot" | "cross" | "hex"
  /** Sets the head's size. small is 0.16 of a cell across, for a panel screw. large is 0.24, for a rack screw or
   *  chassis bolt. Both fit a quarter cell. Default: small. */
  size?: "small" | "large"
  /** Sets the head's material. A <SynthKit> or Case around the screw doesn't change it. Default: lathe. */
  material?: Material
  className?: string
  style?: React.CSSProperties
}

export function Screw({ drive = "none", size = "small", material = "lathe", finish, color, span, at, className, style }: ScrewProps) {
  const part = usePart({ material, finish, color, span, at }, "0.25x0.25")
  return (
    <div className={cn("sk sk-fixture sk-screwpart", className)} {...part.attrs} aria-hidden="true" style={{ ...part.style, ...style }}>
      <span className="sk-screw" data-at="c" data-size={size} data-drive={drive === "none" ? undefined : drive} />
    </div>
  )
}
OVERLAYS.add(Screw)
