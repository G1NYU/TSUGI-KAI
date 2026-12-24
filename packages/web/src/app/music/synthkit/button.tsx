/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Button: the everyday button. Its own look (a rounded label with an optional status indicator),
   with exactly the same behaviour as a Key: the same well, press travel, spring and sound. */
import * as React from "react"
import { cn, compose, usePart, usePress, useShortcut, useSpringVar, type PartProps, type Tone, warnPlain } from "./synthkit"

export type ButtonProps = Omit<PartProps, "span" | "at"> &
  React.ComponentProps<"button"> & {
    /** Adds a light before the label, in this tone. */
    tone?: Tone
    /** Turns the light on. Default: false. */
    active?: boolean
    /** Drops the rim, so the body fills its well. Pressed, it opens a dark slit along its top edge. Default:
     *  false. */
    flush?: boolean
    /** Sets a computer key that presses it from anywhere on the page. */
    shortcut?: string
    /** Sets the label. */
    children?: React.ReactNode
    /** Runs when it acts, on release, so sliding off before you let go cancels it. */
    onClick?: React.MouseEventHandler<HTMLButtonElement>
  }

export function Button({ tone, active, flush, shortcut, material, finish, color, silent, className, style, children, ...props }: ButtonProps) {
  const part = usePart({ material, finish, color, silent })
  warnPlain(tone, part.color, "Button")
  const ref = React.useRef<HTMLButtonElement>(null)
  const { down, press, release, handlers, early, fireNow } = usePress({ silent: part.silent, disabled: props.disabled, trigger: "up" })
  useShortcut(shortcut, ref, press, release, early ? fireNow : undefined)
  useSpringVar(ref, "--_p", down ? 1 : 0, { min: -0.08, max: 1 })
  return (
    <div className={cn("sk sk-button", className)} {...part.attrs} data-flush={flush ? "" : undefined} style={style}>
      <div className="sk-well">
        <button
          ref={ref}
          type="button"
          className="sk-body"
          aria-keyshortcuts={shortcut}
          {...props}
          {...handlers}
          onPointerDown={compose(handlers.onPointerDown, props.onPointerDown)}
          onKeyDown={compose(handlers.onKeyDown, props.onKeyDown)}
          onKeyUp={compose(handlers.onKeyUp, props.onKeyUp)}
        >
          {tone && <span className="sk-pip" data-tone={tone} data-on={active ? "" : undefined} />}
          <span>{children}</span>
        </button>
      </div>
    </div>
  )
}
