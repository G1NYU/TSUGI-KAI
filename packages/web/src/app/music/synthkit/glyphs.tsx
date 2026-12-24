/* eslint-disable -- vendored SynthKit code; see SOURCE.md */
import * as React from "react"

/* Glyphs: our own small icon set, printed as key legends and lit on an lcd Display. Each is drawn in a 24-unit box in
   one style: solid shapes, with round-capped lines about 2 units wide where a shape needs an outline. They take the
   colour of the ink they are printed in (currentColor). A design names a glyph by its key, so the names are kept. */
export const GLYPHS = {
  play: <path d="M6 4 L20 12 L6 20 Z" />,
  stop: <rect x="5" y="5" width="14" height="14" rx="1.5" />,
  pause: <><rect x="5.5" y="5" width="4.5" height="14" rx="1" /><rect x="14" y="5" width="4.5" height="14" rx="1" /></>,
  record: <circle cx="12" cy="12" r="8" />,
  previous: <><rect x="4.5" y="5" width="3" height="14" rx="1" /><path d="M19.5 5 L9 12 L19.5 19 Z" /></>,
  next: <><rect x="16.5" y="5" width="3" height="14" rx="1" /><path d="M4.5 5 L15 12 L4.5 19 Z" /></>,
  loop: <path d="M4 12a8 7 0 0 1 14-4M20 12a8 7 0 0 1-14 4" fill="none" strokeWidth="2.4" />,
  up: <path d="M12 5 L20 17 L4 17 Z" />,
  down: <path d="M12 19 L20 7 L4 7 Z" />,
  left: <path d="M5 12 L17 4 L17 20 Z" />,
  right: <path d="M19 12 L7 4 L7 20 Z" />,
  plus: <path d="M12 5v14M5 12h14" fill="none" strokeWidth="3" />,
  minus: <path d="M5 12h14" fill="none" strokeWidth="3" />,
  power: <><path d="M7.4 7.2a7.2 7.2 0 1 0 9.2 0" fill="none" strokeWidth="2.4" /><path d="M12 3.5v8" fill="none" strokeWidth="2.4" /></>,
  undo: <><path d="M8.5 9.5h6.5a5 5 0 0 1 0 10h-4.5" fill="none" strokeWidth="2.4" /><path d="M10 4 L4 9.5 L10 15 Z" /></>,
  copy: <><rect x="8.5" y="3" width="12.5" height="12.5" rx="2" fill="none" strokeWidth="2" /><rect x="3" y="8.5" width="12.5" height="12.5" rx="2" /></>,
  cut: <><circle cx="6.5" cy="17.5" r="3" fill="none" strokeWidth="2.2" /><circle cx="17.5" cy="17.5" r="3" fill="none" strokeWidth="2.2" /><path d="M8.6 15.3 L18.5 3.5M15.4 15.3 L5.5 3.5" fill="none" strokeWidth="2.2" /></>,
  metronome: <><path d="M8 21 L12 3 L16 21 Z" fill="none" strokeWidth="2" /><path d="M12 15 L19 6" strokeWidth="2.4" /></>,
  swing: <path d="M2 12c3-8 6-8 8 0s5 8 8 0 3-4 4-4" fill="none" strokeWidth="2.4" />,
  steps: <>{[0, 1, 2, 3].map((i) => <rect key={i} x={2 + i * 5.2} y="8" width="4" height="8" rx="1" opacity={i === 1 ? 1 : 0.55} />)}</>,
  quantise: <><circle cx="11" cy="11" r="7" fill="none" strokeWidth="2.4" /><path d="M14 14 L20 20" strokeWidth="2.6" /></>,
  levels: <><rect x="3" y="13.5" width="4" height="7" /><rect x="10" y="8.5" width="4" height="12" /><rect x="17" y="3.5" width="4" height="17" /></>,
  mute: <><path d="M3 9h4l6-5v16l-6-5H3z" /><path d="M16 9l5 6M21 9l-5 6" strokeWidth="2" /></>,
  stereo: <><circle cx="9" cy="12" r="6" fill="none" strokeWidth="2.2" /><circle cx="15" cy="12" r="6" fill="none" strokeWidth="2.2" /></>,
  fx: <text x="12" y="17.5" textAnchor="middle" fontSize="14" fontWeight="700" style={{ fontFamily: "var(--sk-font, Archivo, sans-serif)" }} stroke="none">FX</text>,
  ring: <><path d="M12 2a10 10 0 0 1 10 10h-5a5 5 0 0 0-5-5z" /><path d="M22 12a10 10 0 0 1-10 10v-5a5 5 0 0 0 5-5z" opacity={0.85} /><path d="M12 22A10 10 0 0 1 2 12h5a5 5 0 0 0 5 5z" opacity={0.7} /><path d="M2 12A10 10 0 0 1 12 2v5a5 5 0 0 0-5 5z" opacity={0.55} /></>,
  drum: <><ellipse cx="12" cy="8" rx="8.5" ry="3.5" /><path d="M3.5 8v8c0 1.9 3.8 3.5 8.5 3.5s8.5-1.6 8.5-3.5V8" fill="none" strokeWidth="2" /><path d="M7.5 11.5 L10 19M16.5 11.5 L14 19" fill="none" strokeWidth="1.6" /></>,
  wave: <path d="M4 10v4M8 7v10M12 3.5v17M16 7.5v9M20 10.5v3" fill="none" strokeWidth="2.4" />,
  headphones: <><path d="M4 15v-3.5a8 8 0 0 1 16 0V15" fill="none" strokeWidth="2.2" /><rect x="2.5" y="12" width="5.5" height="8" rx="2" /><rect x="16" y="12" width="5.5" height="8" rx="2" /></>,
  mic: <><rect x="8" y="2" width="8" height="13" rx="4" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" fill="none" strokeWidth="2" /></>,
  keys: <><rect x="2" y="4" width="20" height="16" rx="1.5" fill="none" strokeWidth="2" /><path d="M8 4v16M14 4v16" strokeWidth="1.6" /><rect x="6.5" y="4" width="3" height="9" /><rect x="12.5" y="4" width="3" height="9" /></>,
  tape: <><circle cx="7" cy="12" r="4.5" fill="none" strokeWidth="2" /><circle cx="17" cy="12" r="4.5" fill="none" strokeWidth="2" /><path d="M7 16.5 H17" strokeWidth="2" /></>,
  battery: <><rect x="2" y="7" width="17" height="10" rx="2" fill="none" strokeWidth="2" /><rect x="20" y="10" width="2" height="4" /><rect x="4" y="9" width="10" height="6" /></>,
} satisfies Record<string, React.ReactNode>

/** A glyph's name: one of our own icons. */
export type GlyphName = keyof typeof GLYPHS
/** Every glyph name, in the order the docs show them: transport, then navigation, then the rest. */
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[]

export type GlyphProps = Omit<React.ComponentProps<"svg">, "children"> & {
  /** Which glyph to draw. */
  name: GlyphName
}

/** One glyph, as an SVG that fills the box it is given and takes the colour of the ink round it. Hidden from screen
 *  readers: name the key or status it marks instead. */
export function Glyph({ name, className, ...props }: GlyphProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className ? `sk-glyph ${className}` : "sk-glyph"} data-glyph={name} {...props}>
      {GLYPHS[name]}
    </svg>
  )
}
