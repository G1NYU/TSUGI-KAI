/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
"use client"
/* Print: ink on the case. Everything printed on an instrument: its name, a group's title, a word beside a control, and
   the lines that group parts. Text at one of three sizes (a label in small capitals, the instrument's name, or a plain
   line), with an optional subtitle beside a name and a glyph before the text. A line along one edge of its span, or a
   box round it, groups parts; with text, the top line breaks round it. Print has no height: it takes the light of the
   surface it's printed on, so in a Case it takes the case's surface, or Carbon when its centre is on the bed, unless it
   sets its own. */
import * as React from "react"
import { caps, cn, RULES, OVERLAYS, warnOnce, usePart, type PartProps, type Color, type Material, type Finish } from "./synthkit"
import { Glyph, type GlyphName } from "./glyphs"

export type PrintProps = Omit<PartProps, "silent" | "material" | "finish" | "color"> & {
  /** Sets the surface by its colour alone, as material does. */
  color?: Color
  /** Sets the surface by its finish alone, as material does. */
  finish?: Finish
  /** Sets the surface it prints on, when that isn't the case. To print on a Blank, give it the Blank's material and
   *  write it after the Blank, so it prints over it in that surface's ink. Default: none, printed on the case. */
  material?: Material
  /** Sets the text to print. It is also its name for screen readers. */
  text?: string
  /** Sets the type size. label is small capitals, for a group or a control. name is large, for the instrument's
   *  name. body is a plain line, such as a description. Default: label. */
  size?: "label" | "name" | "body"
  /** Prints a small line beside the name, such as what the instrument is. Name size only. */
  subtitle?: string
  /** Prints a glyph from the Glyphs set before the text, such as a power or headphone mark. */
  glyph?: GlyphName
  /** Prints a line along one edge of its span, or a box round all four. With text, a top or box line breaks round
   *  it. Default: none. */
  line?: "none" | "box" | "top" | "bottom" | "left" | "right"
  /** Adds a short tick at each end of a single line, pointing in. Use it to join a knob to its switch. Default:
   *  false. */
  ticks?: boolean
  /** Sets where the text sits across its span, as start, center or end. Default: start. */
  align?: "start" | "center" | "end"
  /** Sets the ink to a palette colour, such as for a coloured name. Pick one with 4.5:1 contrast on its surface. The
   *  lights' colours aren't for print. Default: the surface's own ink. */
  ink?: Color
  className?: string
  style?: React.CSSProperties
}

export function Print({ text, size = "label", subtitle, glyph, line = "none", ticks, align = "start", ink, material, finish, color, span, at, className, style }: PrintProps) {
  const part = usePart({ material, finish, color, span, at }, "2x1", false, true)
  const broken = !!text && (line === "box" || line === "top")
  /* the top line breaks exactly round the text: measure it and mask that much of the line out */
  const lab = React.useRef<HTMLSpanElement>(null)
  const [lw, setLw] = React.useState(0)
  const [pw, setPw] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = lab.current
    if (!el || !broken) return
    const ro = new ResizeObserver(() => {
      setLw(el.offsetWidth)
      setPw(el.parentElement?.offsetWidth ?? 0)
    })
    ro.observe(el)
    if (el.parentElement) ro.observe(el.parentElement)
    return () => ro.disconnect()
  }, [broken])
  /* text cut off by its span is lost from the panel: say so, once the break has its final size */
  React.useEffect(() => {
    const b = lab.current?.querySelector("b")
    if (!broken || !b || !pw) return
    const id = requestAnimationFrame(() => {
      if (b.scrollWidth > b.clientWidth + 1) warnOnce(`the Print "${text}" is wider than its span ("${span ?? "2x1"}") with its line, so it is cut off. Give it a wider span.`)
    })
    return () => cancelAnimationFrame(id)
  }, [broken, pw, lw, text, span])
  const content = (text || glyph) && (
    <span ref={lab} className="sk-print-text" data-size={size}>
      {glyph && <Glyph name={glyph} aria-hidden="true" />}
      {text && <b>{caps(text)}</b>}
      {subtitle && size === "name" && <span className="sk-print-sub">{subtitle}</span>}
    </span>
  )
  return (
    <div className={cn("sk sk-print sk-pr", className)} {...part.attrs} data-line={line} data-align={align} data-on={material || finish || color ? "part" : undefined} data-broken={broken ? "" : undefined}
      data-ticks={ticks && line !== "box" && line !== "none" ? "" : undefined} aria-hidden={text ? undefined : "true"}
      style={{ ...part.style, ...(broken ? { "--_lw": `${lw}px`, ...(pw ? { "--_pw": `${pw}px` } : {}) } : {}), ...(ink ? { "--_ink": `var(--sk-${ink})` } : {}), ...style } as React.CSSProperties}>
      {line !== "none" && <i />}
      {content}
    </div>
  )
}
OVERLAYS.add(Print)
RULES.add(Print)
