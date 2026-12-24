import React from 'react';
import { t } from '@lingui/core/macro';
import { FiVolume2, FiVolumeX } from 'react-icons/fi';
import { HiSpeakerWave, HiSpeakerXMark } from 'react-icons/hi2';
import './volume-control.css';
import { useVisuals } from './player-visuals';
import type { FrostedChoice } from '@/lib/music/player-visuals';

export function MusicVolumeSlider({ value, onChange, label, step = 0.01, className = '', accent, quiet = false, theme }: {
  value: number; onChange(value: number): void; label: string; step?: number; className?: string; accent?: string; quiet?: boolean; theme?: FrostedChoice;
}) {
  return <input type="range" min={0} max={1} step={step} value={value}
    onChange={event => onChange(Number(event.currentTarget.value))}
    aria-label={label} aria-valuetext={`${Math.round(value * 100)}%`}
    data-ui={theme === 'frosted' ? "music-volume-frosted" : quiet ? "music-volume-quiet" : "music-volume-fader"}
    data-volume-theme={theme}
    style={{ '--tsugi-level': `${value * 100}%`, '--tsugi-level-ratio': value, '--music-fader-accent': accent } as React.CSSProperties}
    className={`tsugi-volume-range ${theme === 'frosted' ? "tsugi-frosted-fader" : quiet ? "" : "tsugi-music-fader"} ${className}`} />;
}


/** One consistent mute/level control for the compact dock and immersive player. */
export function VolumeControl({
  value, onChange, compact = false, showValue = false, quiet = false, theme,
}: {
  value: number;
  onChange(next: number): void;
  compact?: boolean;
  showValue?: boolean;
  quiet?: boolean;
  theme?: FrostedChoice;
}) {
  const {prefs} = useVisuals();
  const volumeTheme = theme ?? prefs.volumeTheme;
  const prior = React.useRef(0.7);
  const mute = value <= 0.001;
  function toggle() {
    if (!mute) {
      prior.current = value;
      onChange(0);
    } else {
      onChange(prior.current > 0 ? prior.current : 0.7);
    }
  }
  return (
    <div data-ui="tsugi-volume" data-volume-theme={volumeTheme} className={`tsugi-volume flex items-center gap-3 ${compact ? 'tsugi-volume-compact' : ''}`}>
      <button type="button" className="tsugi-control flex size-9 shrink-0 items-center justify-center"
        data-focus={quiet ? "own" : undefined} onClick={toggle} aria-label={mute ? t`Unmute` : t`Mute`}>
        {volumeTheme === 'frosted' ? (mute ? <HiSpeakerXMark aria-hidden className="text-lg" /> : <HiSpeakerWave aria-hidden className="text-lg" />) : mute ? <FiVolumeX aria-hidden className="text-lg" />
          : <FiVolume2 aria-hidden className="text-lg" />}
      </button>
      <MusicVolumeSlider value={value} onChange={onChange} label={t`Volume`} className="w-28 sm:w-36" quiet={quiet} theme={volumeTheme} />
      {showValue && <span className="tsugi-volume-value" aria-hidden="true">{Math.round(value * 100)}%</span>}
    </div>
  );
}
