import { useLingui } from '@lingui/react';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import type { WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import { tasteKind } from '@/lib/hosts/shell/watch-taste';

export function TasteFlap({value}: {value: number | string}) {
  const text = String(value);
  const [frame,setFrame] = React.useState({previous:text,current:text});
  if (frame.current!==text) setFrame({previous:frame.current,current:text});
  const size = Math.max(frame.previous.length,text.length);
  const previous = frame.previous.padStart(size,' ');
  const current = text.padStart(size,' ');
  return <strong className="tsugi-taste-flap">
    <span className="sr-only">{text}</span>
    <span className="tsugi-taste-flap-digits" aria-hidden="true">
      {Array.from(current,(digit,index)=>/[.:\s]/u.test(digit) && digit!==' '
        ? <span className="tsugi-taste-flap-separator" key={index}>{digit}</span>
        : <span className="tsugi-taste-flap-digit" key={index}>
        <span>{digit}</span>
        {previous[index]!==digit && <React.Fragment key={previous[index]+digit}>
          <i data-flap="old-top">{previous[index]}</i><i data-flap="old-bottom">{previous[index]}</i>
          <i data-flap="new-bottom">{digit}</i>
        </React.Fragment>}
      </span>)}
    </span>
  </strong>;
}

function useTasteTime(active: boolean) {
  const [now,setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      if (document.hidden) return;
      const current = new Date();
      setNow(current);
      timer = setTimeout(tick, 60_000 - (+current % 60_000));
    }
    tick();
    document.addEventListener('visibilitychange',tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',tick);
    };
  },[active]);
  return now;
}

export function TasteGreeting({name,active}: {name?: string; active: boolean}) {
  const hour = useTasteTime(active).getHours();
  const profile = name?.trim();
  const named = profile && profile !== 'Default';
  if (hour < 5 || hour >= 22) return named ? <Trans>Good night, {profile}</Trans> : <Trans>Good night</Trans>;
  if (hour < 12) return named ? <Trans>Good morning, {profile}</Trans> : <Trans>Good morning</Trans>;
  if (hour < 18) return named ? <Trans>Good afternoon, {profile}</Trans> : <Trans>Good afternoon</Trans>;
  return named ? <Trans>Good evening, {profile}</Trans> : <Trans>Good evening</Trans>;
}

export function TasteClock({active}: {active: boolean}) {
  const { i18n: { locale } } = useLingui();
  const now = useTasteTime(active);
  return <time className="tsugi-taste-clock" dateTime={now.toISOString()}>
    <span>{now.toLocaleDateString(locale,{day:'numeric',month:'long',weekday:'long'})}</span>
    <TasteFlap value={now.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23',numberingSystem:'latn'})}/>
  </time>;
}

export function TasteWatchStats({history}: {history: WatchHistoryEntry[] | undefined}) {
  const stats = React.useMemo(() => {
    if (!history) return;
    const titles = {movie:new Set<string>(),series:new Set<string>(),anime:new Set<string>()};
    let finished = 0, inProgress = 0;
    for (const {progress,importedStremio} of history) {
      const kind = tasteKind(progress.mediaType,progress.itemId);
      if (!kind || importedStremio) continue;
      titles[kind].add(progress.itemId);
      if (progress.completed) finished++;
      else if (progress.positionMs > 0) inProgress++;
    }
    const movies = titles.movie.size, series = titles.series.size, anime = titles.anime.size;
    return {movies,series,anime,total:movies + series + anime,finished,inProgress};
  },[history]);

  return <section className="tsugi-taste-panel tsugi-taste-technical" aria-label={t`Technical stats`}>
    <header className="tsugi-taste-section-head"><h2><Trans>Technical stats</Trans></h2><small><Trans>Watch history</Trans></small></header>
    <dl className="tsugi-taste-technical-counts">
      <div><dt><Trans>Unique titles</Trans></dt><dd>{stats?.total ?? '–'}</dd></div>
      <div><dt><Trans>Finished entries</Trans></dt><dd>{stats?.finished ?? '–'}</dd></div>
      <div><dt><Trans>In-progress entries</Trans></dt><dd>{stats?.inProgress ?? '–'}</dd></div>
    </dl>
    <dl className="tsugi-taste-technical-breakdown">
      {([[t`Movies`,'movie',stats?.movies],[t`Series`,'series',stats?.series],[t`Anime`,'anime',stats?.anime]] as const).map(([label,kind,value])=>
        <div key={kind} data-kind={kind}>
          <dt>{label}</dt>
          <dd>{value !== undefined && <span aria-hidden="true" className="tsugi-taste-technical-bar"><i style={{inlineSize:(stats?.total ? value / stats.total * 100 : 0) + '%'}}/></span>}
          <span>{value ?? '–'}</span></dd>
        </div>)}
    </dl>
    <p className="tsugi-taste-muted"><Trans>Recorded movies and episodes for this profile. Imported resumes aren’t counted.</Trans></p>
  </section>;
}
