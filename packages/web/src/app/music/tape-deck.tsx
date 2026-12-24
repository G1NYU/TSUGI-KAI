import type { CSSProperties, ReactNode, Ref } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { musicTime } from '@/lib/music/player-visuals';
import type { MusicPlayerProps } from './player';
import { TransportStudyGlyph } from './transport-study-glyph';
import './tape-deck.css';

const reelSlots = [0, 60, 120, 180, 240, 300];

function Reel({ center, fill }: { center: number; fill: number }) {
  return <g transform={`translate(${center} 40)`}>
    <circle r={17 + 20 * fill} className="oto-tape-pack" />
    <g className="oto-tape-reel">
      <circle r="26" fill="#f3f2ed" />
      {reelSlots.map(angle => <path key={angle} d="M0-27v7" transform={`rotate(${angle})`} stroke="#282827" strokeWidth="4" strokeLinecap="round" />)}
    </g>
  </g>;
}

// Visual reference: https://www.dqnamo.com/lab/cassette-player. Playback stays in TSUGI.
export function TapeDeck({ p, artwork, metadata, source, volume, status, queueOpen, queueRef, lyricRef, onQueue, onLyrics }: {
  p: MusicPlayerProps;
  artwork: ReactNode; metadata: ReactNode; source: ReactNode; volume: ReactNode; status: ReactNode;
  queueOpen: boolean; queueRef: Ref<HTMLButtonElement>; lyricRef: Ref<HTMLButtonElement>;
  onQueue(): void; onLyrics(): void;
}) {
  const hasDuration = Number.isFinite(p.duration) && p.duration > 0;
  const rawTime = Number.isFinite(p.position) ? Math.max(0, p.position) : 0;
  const position = hasDuration ? Math.min(rawTime, p.duration) : rawTime;
  const progress = hasDuration ? position / p.duration : 0;
  const elapsed = musicTime(position), total = musicTime(p.duration);
  const active = !p.paused && !p.loading && !p.error && p.visible !== false;
  const repeat = { off: t`Repeat off`, all: t`Repeat all`, one: t`Repeat one` };
  const state = p.error ? t`Unavailable` : p.loading ? t`Loading` : active ? t`Playing` : t`Paused`;

  return <section className="oto-tape" data-ui="tape-deck" data-playing={active}>
    <div className="oto-tape-case">
      {['tl', 'tr', 'bl', 'br'].map(corner => <i key={corner} className="oto-tape-fastener" data-corner={corner} aria-hidden="true" />)}
      <div className="oto-tape-cartridge-label">
        <header className="oto-tape-print">
          <div className="oto-tape-track"><span className="oto-tape-stamp">{t`TSUGI / MUSIC`}</span>{metadata}</div>
          <div className="oto-tape-side"><strong><Trans id="Side A">Side A</Trans></strong><span>{state}</span></div>
        </header>
        <div className="oto-tape-stripes">
          <svg className="oto-tape-cassette" data-ui="tape-reels" viewBox="0 0 300 80" aria-hidden="true">
            <rect width="300" height="80" rx="40" fill="#191919" />
            <rect x="4" y="4" width="292" height="72" rx="36" fill="none" stroke="#42413e" />
            <rect x="85" y="10" width="130" height="60" rx="4" fill="#2c2924" stroke="#48443d" strokeWidth="2" />
            <path d="M105 14v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52m9-52v52" stroke="#191814" />
            <path d="M130 28v24m20-24v24m20-24v24" stroke="#797368" strokeWidth="1.5" />
            <path d="M85 17h130M85 63h130" stroke="#777064" opacity=".22" />
            <Reel center={40} fill={1 - progress} /><Reel center={260} fill={progress} />
          </svg>
        </div>
        <div className="oto-tape-ribbon">
          <input type="range" min={0} max={hasDuration ? p.duration : 1} step="any"
            value={hasDuration ? position : 0} disabled={!hasDuration || p.loading}
            aria-label={t`Seek position`} aria-valuetext={hasDuration ? t`${elapsed} of ${total}` : undefined}
            style={{ '--tape-progress': `${100 * progress}%` } as CSSProperties}
            onChange={event => p.onSeek(event.currentTarget.valueAsNumber)} />
          <div className="oto-tape-time"><span aria-label={t({ id: "Elapsed time", message: "Elapsed time" })}>{elapsed}</span><span aria-label={t({ id: "Total time", message: "Total time" })}>{hasDuration ? total : '—'}</span></div>
        </div>
      </div>
      <div className="oto-tape-transport">
        <button type="button" aria-label={t`Previous track`} data-transport-action="previous" onClick={p.onPrevious}><TransportStudyGlyph action="previous" paused={p.paused} /></button>
        <button type="button" aria-label={p.paused ? t`Play` : t`Pause`} data-transport-action="toggle"
          disabled={p.loading} onClick={p.onToggle}><TransportStudyGlyph action="toggle" paused={p.paused} /></button>
        <button type="button" aria-label={t`Next track`} data-transport-action="next" onClick={() => p.onNext()}><TransportStudyGlyph action="next" paused={p.paused} /></button>
      </div>
    </div>
    <div className="oto-tape-accessories">
      <div className="oto-tape-source">{artwork}{source}</div>
      {status}
      <div className="oto-tape-options">
        <button type="button" aria-pressed={p.shuffle} onClick={() => p.onShuffle(!p.shuffle)}><Trans>Shuffle</Trans></button>
        <button type="button" aria-label={t`Repeat`} aria-description={repeat[p.repeat]} title={repeat[p.repeat]} aria-pressed={p.repeat !== 'off'}
          onClick={() => p.onRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}>
          {p.repeat === 'one' ? <Trans id="Repeat 1">Repeat 1</Trans> : <Trans>Repeat</Trans>}
        </button>
        <button type="button" aria-pressed={p.isFavorite} disabled={!p.canFavorite} onClick={p.onFavorite}><Trans>Favorite</Trans></button>
        <button type="button" ref={lyricRef} onClick={onLyrics}><Trans>Lyrics</Trans></button>
        <button type="button" ref={queueRef} aria-expanded={queueOpen} onClick={onQueue}><Trans>Queue</Trans></button>
      </div>
      {volume}
    </div>
  </section>;
}
