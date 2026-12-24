import React from 'react';
import { appBridge } from '@/lib/hosts/shell/bridge';
import type { NativeMotionSample } from '@/lib/music/player-visuals';
import { useMotionAllowed } from './player-visuals';

/** The opaque media element keeps its original transport. Only the desktop
 * shell's measured WebView audio levels are requested; never fake PCM/FFT. */
export function useBrowserAudioMeter(active: boolean, identity: string) {
  const meter = React.useRef<NativeMotionSample | null>(null);
  const [status, setStatus] = React.useState<'inactive'|'waiting'|'available'|'unavailable'>('inactive');
  const motionAllowed = useMotionAllowed();
  React.useLayoutEffect(() => {
    meter.current = null;
    setStatus('inactive');
    const bridge = appBridge();
    if (!active || !motionAllowed || !bridge?.browserAudioMeter) return;
    const request = 'browser-meter-' + crypto.randomUUID();
    let closed = false;
    let lastMeasured = performance.now();
    const clear = () => {
      meter.current = null;
      setStatus(performance.now()-lastMeasured >= 1200 ? 'unavailable' : 'waiting');
    };
    setStatus('waiting');
    const unsubscribe = bridge.subscribe(message => {
      if (closed || message.type !== 'music-browser-meter' || message.request !== request) return;
      if (message.level === null || !Number.isFinite(message.level)) { clear(); return; }
      lastMeasured = performance.now();
      meter.current = { level: Math.min(1, Math.max(0, message.level)), at: lastMeasured };
      setStatus('available');
    });
    const poll = () => {
      if (closed || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { meter.current = null; setStatus('inactive'); return; }
      if (!meter.current || performance.now() - meter.current.at >= 650) clear();
      try { bridge.send({ type: 'music-browser-meter', request }); } catch { clear(); }
    };
    poll();
    const timer = window.setInterval(poll, 80);
    return () => {
      closed = true;
      window.clearInterval(timer);
      unsubscribe();
      meter.current = null;
    };
  }, [active, identity, motionAllowed]);
  return { meter, available: active && motionAllowed && status === 'available',
    unavailable: active && motionAllowed && status === 'unavailable' };
}
