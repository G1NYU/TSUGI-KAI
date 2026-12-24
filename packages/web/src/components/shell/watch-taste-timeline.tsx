import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useEffect, useRef } from 'react';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { TsugiMediaIcon } from '@/components/tsugi-brand';

export const tasteMedia = ['watch', 'read', 'listen'] as const;
export type TasteMedium = (typeof tasteMedia)[number];

export function tasteMediumLabel(kind: TasteMedium) {
  return kind === 'read' ? t`Read` : kind === 'listen' ? t`Listen` : t`Watch`;
}

type Day = { date: Date; entries: readonly { medium: TasteMedium }[] };

export function TasteTimeline({ days, selected, known, locale, onSelect }: {
  days: readonly Day[];
  selected: number;
  known: (medium: TasteMedium) => boolean;
  locale: string;
  onSelect(index: number): void;
}) {
  const chartRef=useRef<HTMLDivElement>(null);
  useEffect(()=>ownDirectionalKeys(event=>!event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey &&
    ['ArrowLeft','ArrowRight','Home','End'].includes(event.key) &&
    event.target instanceof HTMLButtonElement && event.target.parentElement===chartRef.current, {insideOverlay:true}),[]);
  const formatDay = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const formatDate = new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const counts = days.map(({entries}) => tasteMedia.map(medium => entries.filter(entry => entry.medium === medium).length));
  const max = Math.max(1, ...counts.flat());
  return <div className="tsugi-taste-timeline" data-ui="taste-timeline">
    <div className="tsugi-taste-timeline-labels" aria-hidden="true">
      <span><Trans>Last 7 days</Trans></span>
      {tasteMedia.map(kind => <span key={kind} data-kind={kind}>
        <TsugiMediaIcon area={kind === 'watch' ? 'video' : kind === 'read' ? 'read' : 'music'} />{tasteMediumLabel(kind)}
      </span>)}
    </div>
    <div className="tsugi-taste-timeline-days" role="group" aria-label={t`Activity by day`} ref={chartRef}>
      {days.map(({date}, i) => <button key={+date} type="button" aria-pressed={i === selected}
        aria-label={formatDate.format(date) + ': ' + tasteMedia.map((kind, lane) => {
          const n = counts[i][lane];
          return tasteMediumLabel(kind) + ' ' + (n || known(kind) ? n.toLocaleString(locale) : t`unavailable`);
        }).join(', ')}
        onClick={() => onSelect(i)}
        onKeyDown={event => {
          const key = event.key;
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
          const parent = event.currentTarget.parentElement;
          const step = (key === 'ArrowLeft' ? -1 : 1) * (parent && getComputedStyle(parent).direction === 'rtl' ? -1 : 1);
          const target = key === 'Home' ? 0 : key === 'End' ? days.length - 1 : Math.max(0, Math.min(days.length - 1, i + step));
          event.preventDefault();
          onSelect(target);
          parent?.querySelectorAll('button')[target]?.focus();
        }}>
        <span className="tsugi-taste-timeline-date" aria-hidden="true">{formatDay.format(date)} <b>{date.getDate().toLocaleString(locale)}</b></span>
        {tasteMedia.map((kind, lane) => {
          const n = counts[i][lane];
          const available = n > 0 || known(kind);
          return <span className="tsugi-taste-timeline-cell" data-kind={kind} data-available={available} key={kind} aria-hidden="true">
            <span>{available ? n.toLocaleString(locale) : '–'}</span>
            <span className="tsugi-taste-timeline-track">
              {n > 0 && <i style={{inlineSize: Math.max(8, n / max * 100) + '%'}}/>}
            </span>
          </span>;
        })}
      </button>)}
    </div>
  </div>;
}
