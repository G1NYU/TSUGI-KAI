import type { CSSProperties } from 'react';

type ProgressState = 'running' | 'paused' | 'error' | 'done' | 'queued';
type ProgressStage = { id: string; label: string };
const fractionOf = (value: number, max: number) => Number.isFinite(value) && Number.isFinite(max) && max > 0
  ? Math.max(0, Math.min(1, value / max)) : 0;

function ProgressHead({ label, fraction, state, anchor = fraction }: { label: string; fraction?: number; state: ProgressState; anchor?: number }) {
  const position = Math.max(0, Math.min(100, (anchor ?? 0) * 100));
  const style = {
    '--job-position': position + '%',
    '--job-before': position + 'cqw',
    '--job-after': (100 - position) + 'cqw',
  } as CSSProperties;
  // Match the supplied component: beyond the first 14%, the trailing edge
  // follows the measured fill. CSS clamps the capsule inside even narrow
  // tracks, and mirrors the same alignment for RTL without layout reads.
  return <div className="tsugi-progress-head"><span className="tsugi-progress-pill" data-state={state}
    data-align={position < 14 ? 'leading' : 'trailing'} style={style}>
    <span key={label} className="tsugi-progress-label" title={label}>{label}</span>
    {fraction !== undefined && <span className="tsugi-progress-percent">{Math.round(fraction * 100)}%</span>}
  </span></div>;
}

/** A single measured task; unknown totals stay indeterminate, never guessed. */
export function TaskProgress({ label, stage, value, max = 1, state = 'running' }: {
  label: string; stage: string; value?: number; max?: number; state?: ProgressState;
}) {
  const measured = value !== undefined && Number.isFinite(value) && Number.isFinite(max) && max > 0;
  const fraction = measured ? fractionOf(value, max) : undefined;
  // Only an explicit engine completion may replace the progress rail.
  // A fully filled but still running job never advertises completion.
  if (state === 'done') return <div className="tsugi-task-progress" data-state={state}>
    <div className="tsugi-progress-done" role="progressbar" aria-label={label} aria-valuetext={stage}
      aria-valuemin={0} aria-valuemax={measured ? max : undefined} aria-valuenow={measured ? Math.min(max, Math.max(0, value)) : undefined}>
      <span className="tsugi-progress-done-pill">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.75 8 2.8 2.8 5.7-5.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        <span className="tsugi-progress-label" title={stage}>{stage}</span>
      </span>
    </div>
  </div>;
  return <div className="tsugi-task-progress" data-state={state}>
    <ProgressHead label={stage} fraction={fraction} state={state}/>
    <progress className="tsugi-task-track" aria-label={label} max={measured ? max : undefined}
      value={measured ? Math.min(max, Math.max(0, value)) : undefined} aria-valuetext={measured ? undefined : stage}/>
  </div>;
}

/** Completed stages and current-stage measurements are separate from overall completion. */
export function StagedProgressBar({ stages, current, label, value, max = 1, valueText, state = 'running' }: {
  stages: readonly ProgressStage[]; current: number; label: string; value?: number; max?: number;
  valueText?: string; state?: ProgressState;
}) {
  const measured = value !== undefined && Number.isFinite(value) && Number.isFinite(max) && max > 0;
  const fraction = measured ? fractionOf(value, max) : undefined;
  const position = stages.length ? (current + (fraction ?? 0)) / stages.length : 0;
  const stage = stages[current];
  return <div className="tsugi-staged-progress" data-state={state}>
    <ProgressHead label={stage?.label ?? label} fraction={fraction} anchor={position} state={state}/>
    <div className="tsugi-stage-track" role="progressbar" aria-label={label} aria-valuemin={0}
      aria-valuemax={measured ? max : undefined} aria-valuenow={measured ? Math.min(max, Math.max(0, value)) : undefined} aria-valuetext={valueText ?? stage?.label}>
      <div className="tsugi-stage-segments" aria-hidden="true">
        {stages.map((s, i) => <span key={s.id} data-stage={s.id} data-stage-state={i < current ? 'complete' : i === current ? 'active' : 'pending'}>
          {i === current && fraction === undefined && state === 'running' && <i className="tsugi-stage-pulse"/>}
        </span>)}
        <i className="tsugi-stage-fill" style={{ inlineSize: Math.min(100, Math.max(0, position * 100)) + '%' }}/>
      </div>
    </div>
    <ol className="tsugi-stage-labels" aria-hidden="true">{stages.map((s,i) =>
      <li key={s.id} data-stage-state={i < current ? 'complete' : i === current ? 'active' : 'pending'}>{s.label}</li>)}</ol>
    {/* The percentage belongs to the active stage, not to the total job. */}
  </div>;
}
