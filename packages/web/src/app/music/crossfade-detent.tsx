import { t } from '@lingui/core/macro';
import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import type { NativeCrossfadeSeconds } from '@/lib/music/youtube-music';
import './crossfade-detent.css';

const stops = [0, 3, 5, 8] as const;
const firstAngle = -120;
const anglePerStop = 80;
const clamp = (index: number) => Math.min(stops.length - 1, Math.max(0, index));

function angleAt(event: PointerEvent<HTMLSpanElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  return Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180 / Math.PI;
}

// Motion reference: https://www.dqnamo.com/lab/detent-knob. The native range owns keyboard and AT behavior.
export function CrossfadeDetent({ value, onChange }: { value: NativeCrossfadeSeconds; onChange(value: NativeCrossfadeSeconds): void }) {
  const control = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const gesture = useRef<{ id: number; angle: number; travel: number; index: number } | null>(null);
  const index = stops.indexOf(value);
  const names = [t`Off`, t`3 seconds`, t`5 seconds`, t`8 seconds`];

  useEffect(() => {
    const node = control.current;
    let wheel = 0;
    function turn(event: WheelEvent) {
      if (document.activeElement !== input.current || event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      wheel += event.deltaMode ? Math.sign(event.deltaY) * 48 : event.deltaY;
      if (Math.abs(wheel) < 40) return;
      const next = clamp(index - Math.sign(wheel));
      wheel = 0;
      if (next !== index) onChange(stops[next]);
    }
    node?.addEventListener('wheel', turn, { passive: false });
    return () => node?.removeEventListener('wheel', turn);
  }, [index, onChange]);

  return <div className="tsugi-crossfade-detent" data-ui="crossfade-detent">
    <span ref={control} className="tsugi-crossfade-knob"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        input.current?.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { id: event.pointerId, angle: angleAt(event), travel: index, index };
      }}
      onPointerMove={event => {
        const drag = gesture.current;
        if (!drag || drag.id !== event.pointerId) return;
        const angle = angleAt(event);
        const delta = (angle - drag.angle + 540) % 360 - 180;
        drag.angle = angle;
        drag.travel = clamp(drag.travel + delta / anglePerStop);
        const next = Math.round(drag.travel);
        if (next !== drag.index) {
          drag.index = next;
          onChange(stops[next]);
        }
      }}
      onLostPointerCapture={event => { if (gesture.current?.id === event.pointerId) gesture.current = null; }}>
      <input ref={input} type="range" min={0} max={stops.length - 1} step={1} value={index} className="sr-only"
        aria-label={t`Crossfade duration`} aria-valuetext={names[index]}
        onChange={event => onChange(stops[event.currentTarget.valueAsNumber])} />
      <span className="tsugi-crossfade-bezel" aria-hidden="true">
        {Array.from({ length: 13 }, (_, tick) => <i key={tick} data-active={index > 0 && tick <= index * 4}
          style={{ '--tick-angle': `${firstAngle + tick * anglePerStop / 4}deg` } as CSSProperties} />)}
      </span>
      <span className="tsugi-crossfade-cap" aria-hidden="true" style={{ rotate: `${firstAngle + index * anglePerStop}deg` }} />
    </span>
    <div className="tsugi-crossfade-readout">
      <span>{t`Crossfade`}</span><strong aria-hidden="true">{names[index]}</strong>
    </div>
  </div>;
}
