import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { InkCat } from './ink-cat';
import { hasReadingAudioDemand, paintInkCat, publishReadingAudio, readReadingCat, saveReadingCat,
  subscribeReadingAudio, subscribeReadingAudioDemand, subscribeReadingCat } from '@/lib/ink-cat-motion';
import { nativeMotionLevel, pcmMotionLevel, type NativeMotionSample } from '@/lib/music/player-visuals';
import { useMotionAllowed } from '@/app/music/player-visuals';

const no = () => false;
export const useReadingAudioDemand = () => React.useSyncExternalStore(subscribeReadingAudioDemand, hasReadingAudioDemand, no);
export const useReadingCatEnabled = () => React.useSyncExternalStore(subscribeReadingCat, readReadingCat, no);
const wideReader = () => window.matchMedia('(min-width:1000px)').matches;
function subscribeWideReader(notify: () => void) {
  const query = window.matchMedia('(min-width:1000px)');
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

/** Sample the existing graph/meter only for a visible, opted-in reader. */
export function useReadingAudioSource(enabled: boolean, identity: string, analyser?: AnalyserNode | null,
  meter?: React.RefObject<NativeMotionSample | null>) {
  React.useEffect(() => {
    const quiet = () => publishReadingAudio(0, performance.now());
    quiet();
    if (!enabled || (!analyser && !meter)) return;
    const samples = analyser ? new Uint8Array(analyser.fftSize) : null;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, last = -Infinity;
    const tick = (now: number) => {
      if (now - last >= 1000 / 24) {
        let level = 0;
        if (!document.hidden && !reduce.matches) {
          if (analyser && samples && analyser.context.state === 'running') {
            analyser.getByteTimeDomainData(samples);
            level = pcmMotionLevel(samples);
          } else if (meter) level = nativeMotionLevel(meter.current, now);
        }
        publishReadingAudio(level, now);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      quiet();
      if (!document.hidden && !reduce.matches) { last = -Infinity; frame = requestAnimationFrame(tick); }
    };
    document.addEventListener('visibilitychange', sync);
    reduce.addEventListener('change', sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', sync);
      reduce.removeEventListener('change', sync);
      quiet();
    };
  }, [enabled, identity, analyser, meter]);
}

export function ReaderCatSetting({compact = false}: {compact?: boolean}) {
  const enabled = useReadingCatEnabled();
  const [failed, setFailed] = React.useState(false);
  return <div data-reader-setting="mascot">
    <label className={compact ? undefined : 'tsugi-reader-setting-toggle'}>
      <span>{compact ? <Trans id="Reading cat">Reading cat</Trans> : <><strong><Trans id="Reading cat">Reading cat</Trans></strong><small><Trans id="Show the animated cat beside manga and books on wide windows. This setting applies to all titles on this device.">Show the animated cat beside manga and books on wide windows. This setting applies to all titles on this device.</Trans></small></>}</span>
      <input type="checkbox" className={compact?'tsugi-settings-switch':undefined} aria-label={t({ id: 'Reading cat', message: 'Reading cat' })} checked={enabled}
        onChange={event => setFailed(!saveReadingCat(event.target.checked))} />
    </label>
    {failed && <p role="alert" className="text-xs text-[--tsugi-muted]"><Trans id="Could not save the reading cat preference.">Could not save the reading cat preference.</Trans></p>}
  </div>;
}

/** Page identity comes from a displayed manga page or validated ebook progress.
 * Completion is a confirmed write, not a click or speculative progress. */
export function ReadingCat({visible, pageToken, completedAt = 0}: {
  visible: boolean; pageToken: string | null; completedAt?: number;
}) {
  const enabled = useReadingCatEnabled();
  const wide = React.useSyncExternalStore(subscribeWideReader, wideReader, no);
  const allowed = useMotionAllowed();
  const show = enabled && visible && wide;
  const motion = show && allowed;
  const ref = React.useRef<SVGSVGElement>(null);
  const lastPage = React.useRef<string | null>(null);
  const lastCompletion = React.useRef(0);
  const celebrationUntil = React.useRef(0);
  const energy = React.useRef(0);
  const resting = React.useRef(pageToken === null);
  const turnTimer = React.useRef(0);
  const celebrationTimer = React.useRef(0);
  const paint = React.useCallback((level: number, now: number) => {
    energy.current = level;
    if (ref.current) paintInkCat(ref.current, level, now, true, resting.current, now < celebrationUntil.current);
  }, []);
  React.useLayoutEffect(() => {
    if (!motion) {
      celebrationUntil.current = 0;
      paint(0, performance.now());
      return;
    }
    return subscribeReadingAudio(paint);
  }, [motion, paint]);
  React.useLayoutEffect(() => {
    const cat = ref.current;
    const changed = pageToken !== null && lastPage.current !== null && pageToken !== lastPage.current;
    if (pageToken !== null) lastPage.current = pageToken;
    const finished = completedAt > 0 && completedAt !== lastCompletion.current && Date.now() >= completedAt && Date.now() - completedAt < 5000;
    lastCompletion.current = completedAt;
    resting.current = pageToken === null;
    if (!cat || !motion) { celebrationUntil.current = 0; paint(0, performance.now()); return; }
    if (changed || finished) {
      window.clearTimeout(turnTimer.current);
      cat.classList.remove('turn');
      void cat.getBoundingClientRect();
      cat.classList.add('turn');
      turnTimer.current = window.setTimeout(() => cat.classList.remove('turn'), 340);
    }
    if (finished) {
      window.clearTimeout(celebrationTimer.current);
      celebrationUntil.current = performance.now() + 650;
      celebrationTimer.current = window.setTimeout(() => { celebrationUntil.current = 0; paint(energy.current, performance.now()); }, 650);
    }
    paint(energy.current, performance.now());
  }, [show, motion, pageToken, completedAt, paint]);
  React.useLayoutEffect(() => {
    const cat = ref.current;
    return () => {
      window.clearTimeout(turnTimer.current);
      window.clearTimeout(celebrationTimer.current);
      celebrationUntil.current = 0;
      energy.current = 0;
      cat?.classList.remove('turn');
    };
  }, [show, motion]);
  return show ? <aside className="tsugi-reading-cat-gutter" data-ui="reading-mascot" aria-hidden="true"><InkCat ref={ref} variant="reader" /></aside> : null;
}
