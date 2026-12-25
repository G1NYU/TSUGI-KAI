import * as React from 'react';

// The M3 Expressive visual layer is shared by the existing native input and
// Radix controls. It never replaces their pointer, keyboard or form semantics.
export function expressiveSliderGeometry(min: number, max: number, value: number, step?: number) {
  const span = max - min;
  const ratio = span > 0 && Number.isFinite(value) ? Math.min(1, Math.max(0, (value - min) / span)) : 0;
  // Avoid hundreds of markers on ordinary continuous-ish settings.
  const increment = Number(step);
  const count = increment > 0 && Number.isFinite(increment) ? Math.floor(span / increment + 1e-8) + 1 : 0;
  const ticks = count > 1 && count <= 12 ? Array.from({ length: count }, (_, i) => {
    const at = i === count - 1 && Math.abs(min + i * increment - max) < 1e-8 ? 1 : i * increment / span;
    return { at, active: at <= ratio + 1e-8 };
  }) : [];
  return { ratio, ticks };
}

type MaterialProps = { min: number; max: number; value: number; step?: number; spectrum?: boolean; tooltip?: boolean; tooltipLabel?: string };
export function ExpressiveSliderMaterial({ min, max, value, step, spectrum, tooltip = true, tooltipLabel }: MaterialProps) {
  const { ratio, ticks } = expressiveSliderGeometry(min, max, value, step);
  return <span aria-hidden="true" className="tsugi-slider-material" data-spectrum={spectrum || undefined}
    data-ticks={ticks.length > 0 || undefined} style={{ '--slider-percent': `${ratio * 100}%` } as React.CSSProperties}>
    <span className="tsugi-slider-segment tsugi-slider-segment-active"/>
    <span className="tsugi-slider-segment tsugi-slider-segment-inactive"><span className="tsugi-slider-limit"/></span>
    {ticks.length > 0 && <span className="tsugi-slider-ticks">{ticks.map(({ at, active }) => <i key={at} data-active={active || undefined} style={{ '--tick-position': `${at * 100}%` } as React.CSSProperties}/>)}</span>}
    <span className="tsugi-slider-handle-anchor"><span className="tsugi-slider-handle"/></span>
    {tooltip && <span className="tsugi-slider-tooltip">{tooltipLabel ?? String(value)}</span>}
  </span>;
}

export type NativeSettingsSliderProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue'> & {
  value: number | string;
  spectrum?: boolean;
  tooltip?: boolean;
  tooltipLabel?: string;
};

export const NativeSettingsSlider = React.forwardRef<HTMLInputElement, NativeSettingsSliderProps>(function NativeSettingsSlider(
  { min = 0, max = 100, step, value, disabled, className, dir, spectrum, tooltip, tooltipLabel, ...props }, ref,
) {
  const low = Number(min), high = Number(max);
  const current = Number(value);
  return <span data-ui="settings-slider" data-native="" data-disabled={disabled || undefined} data-no-liquid-glass=""
    className={['tsugi-expressive-slider', className].filter(Boolean).join(' ')} dir={dir}>
    <input {...props} ref={ref} className="tsugi-expressive-slider-input" type="range" min={min} max={max} step={step} value={value}
      disabled={disabled} dir={dir}/>
    <ExpressiveSliderMaterial min={low} max={high} value={current} step={step === undefined ? undefined : Number(step)} spectrum={spectrum}
      tooltip={tooltip} tooltipLabel={tooltipLabel}/>
  </span>;
});
