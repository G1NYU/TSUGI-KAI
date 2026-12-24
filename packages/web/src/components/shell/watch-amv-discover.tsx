import { ActionMorph } from '@/components/action-morph';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowRight, FiSearch } from 'react-icons/fi';
import { AnimeCollectionMenu, animeSeriesActions, openCollectionReference } from '@/components/media/anime-collection-menu';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { RailGlyph } from '@/components/movie-icons';
import { youtubeAmvUrl } from '@/lib/amv-collection';
import { amvStarterPicks } from '@/lib/amv-starter-picks';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { normalizeAmvTitle, searchYouTubeAmvs, youtubeAmvEmbedUrl, youtubeAmvSearchUrl, type AmvQueryKind, type YouTubeAmv } from '@/lib/amv-youtube-catalogue';
import './watch-amv-discover.css';
import './watch-context-search.css';

const thumbnail = (id: string) => 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
type SearchIssue = { type: 'input' } | { type: 'provider'; anime: string; kind: AmvQueryKind };

export function WatchAmvDiscover({ active, save, savedIds, searchWatch }: {
  active: boolean; searchWatch?: (title: string) => void; save?: (video: YouTubeAmv) => boolean; savedIds: ReadonlySet<string>;
}) {
  const titleId = React.useId();
  const feedbackId = React.useId();
  const searchInputId = React.useId();
  const canSearchInApp = appBridge()?.amvCatalogue === true;
  const titleField = React.useRef<HTMLInputElement>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const playerHeading = React.useRef<HTMLHeadingElement>(null);
  const openButton = React.useRef<HTMLElement | null>(null);
  const request = React.useRef<AbortController | null>(null);
  const [anime, setAnime] = React.useState('');
  const [kind, setKind] = React.useState<AmvQueryKind>('amv');
  const [results, setResults] = React.useState<{ name: string; kind: AmvQueryKind; videos: YouTubeAmv[] } | null>(null);
  const [playing, setPlaying] = React.useState<YouTubeAmv | null>(null);
  const [pending, setPending] = React.useState(false);
  const [issue, setIssue] = React.useState<SearchIssue | null>(null);
  const [savedNotice, setSavedNotice] = React.useState('');

  React.useEffect(() => {
    if (!active) {
      request.current?.abort();
      request.current = null;
      setPending(false);
      setPlaying(null);
    }
    return () => request.current?.abort();
  }, [active]);
  React.useEffect(() => {
    if (playing && active) {
      playerHeading.current?.focus({ preventScroll: true });
      playerHeading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [active, playing]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!active || pending) return;
    const name = normalizeAmvTitle(anime);
    if (!name) {
      setIssue({ type: 'input' });
      titleField.current?.focus();
      return;
    }
    if (!canSearchInApp) {
      window.open(youtubeAmvSearchUrl(name, kind), '_blank', 'noopener,noreferrer');
      return;
    }
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setIssue(null);
    setPending(true);
    setSavedNotice('');
    setPlaying(null);
    try {
      const videos = await searchYouTubeAmvs({ anime: name, kind, signal: controller.signal });
      if (!controller.signal.aborted) {
        setResults({ name, kind, videos });
        requestAnimationFrame(() => {
          if (controller.signal.aborted) return;
          heading.current?.focus({ preventScroll: true });
          heading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        });
      }
    } catch {
      if (!controller.signal.aborted) {
        setIssue({ type: 'provider', anime: name, kind });
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  function closePlayer() {
    setPlaying(null);
    requestAnimationFrame(() => openButton.current?.focus({ preventScroll: true }));
  }
  const videos = results?.videos ?? amvStarterPicks;
  const playingTitle = playing?.title ?? '';
  const resultName = results?.name ?? '';
  const failedAnime = issue?.type === 'provider' ? issue.anime : '';
  const headingLabel = results
    ? results.kind === 'amv' ? t`YouTube AMVs for ${resultName}` : t`YouTube edits for ${resultName}`
    : t`Starter selection`;
  return <section className="tsugi-amv-discover" aria-labelledby={titleId} data-ui="watch-amv-discover">
    <header className="tsugi-amv-discover-heading">
      <div>
        <h2 id={titleId}><Trans>Discover AMVs</Trans></h2>
        <p><Trans>Start with these edits, or search YouTube by anime title.</Trans></p>
      </div>
    </header>
    <form className="tsugi-amv-discover-form" onSubmit={submit} aria-label={t`Search YouTube for anime edits`}>
      <div className="tsugi-amv-discover-field tsugi-amv-discover-term">
        <label htmlFor={searchInputId}><Trans>Anime title</Trans></label>
        <div className="tsugi-watch-context-search" data-tsugi-search="compact" data-search-inline-action>
          <FiSearch aria-hidden />
          <input ref={titleField} id={searchInputId} type="search" placeholder={t`e.g. Frieren`} value={anime} maxLength={100}
            aria-invalid={issue?.type === 'input'} aria-describedby={issue?.type === 'input' ? feedbackId : undefined}
            onChange={event => { setAnime(event.currentTarget.value); if (issue?.type === 'input') setIssue(null); }}/>
          <button type="submit" data-focus="own" data-tsugi-search-action="submit" disabled={!active || pending}
            aria-label={canSearchInApp ? t`Search YouTube` : t`Search on YouTube`}
            title={canSearchInApp ? t`Search YouTube` : t`Search on YouTube`}>
            <FiArrowRight aria-hidden />
          </button>
        </div>
      </div>
      <label className="tsugi-amv-discover-field"><Trans>Search for</Trans>
        <select className="tsugi-menu-select" value={kind} onChange={event => setKind(event.currentTarget.value === 'edit' ? 'edit' : 'amv')}>
          <option value="amv"><Trans>AMVs</Trans></option>
          <option value="edit"><Trans>Edits</Trans></option>
        </select>
      </label>
    </form>
    {issue?.type === 'input' && <p id={feedbackId} className="tsugi-amv-discover-feedback" role="alert"><Trans>Enter an anime title to search YouTube.</Trans></p>}
    {issue?.type === 'provider' && <p className="tsugi-amv-discover-feedback" role="alert">
      <Trans>In-app search is unavailable for {failedAnime}.</Trans>{' '}
      {results ? <Trans>Showing the previous results below.</Trans> : <Trans>The starter selection is still available.</Trans>}{' '}
      <a href={youtubeAmvSearchUrl(issue.anime, issue.kind)} target="_blank" rel="noopener noreferrer"><Trans>Search on YouTube</Trans></a>
    </p>}
    {pending && <p className="tsugi-amv-discover-feedback" role="status"><Trans>Searching YouTube…</Trans></p>}
    {!!savedNotice && <p className="tsugi-amv-discover-feedback" role="status">{savedNotice}</p>}
    {playing && active && <section className="tsugi-amv-discover-player" aria-label={t`YouTube player`}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePlayer(); } }}>
      <header>
        <h3 ref={playerHeading} tabIndex={-1}>{playing.title}</h3>
        <button type="button" className="tsugi-read-action" onClick={closePlayer}><Trans>Close player</Trans></button>
      </header>
      <iframe key={playing.id} src={youtubeAmvEmbedUrl(playing.id)} title={t`YouTube player: ${playingTitle}`}
        allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation"/>
      <p><Trans>If playback is restricted here, <a href={youtubeAmvUrl(playing.id)} target="_blank" rel="noopener noreferrer">open the original on YouTube</a>.</Trans></p>
    </section>}
    <div className="tsugi-amv-discover-heading">
      <h3 ref={heading} tabIndex={-1}>{headingLabel}</h3>
      {results && <button className="tsugi-watch-text-action" type="button" onClick={() => { setResults(null); setIssue(null); setPlaying(null); heading.current?.focus(); }}>
        <Trans>Back to starter selection</Trans>
      </button>}
    </div>
    {!videos.length ? <p className="tsugi-amv-discover-feedback" role="status">
      <Trans>No videos matched. Try a different title or switch between AMVs and edits.</Trans>{' '}
      {results && <a href={youtubeAmvSearchUrl(results.name, results.kind)} target="_blank" rel="noopener noreferrer"><Trans>Search on YouTube</Trans></a>}
    </p>
      : <ul className="tsugi-amv-discover-grid" data-layout={results ? 'results' : 'starter'} aria-label={headingLabel}>
        {videos.map((video, index) => {
          const featured = !results && index === 0;
          const { title } = video;
          const saved = savedIds.has(video.id);
          const actions: CardContextAction[] = [
            ...animeSeriesActions(video.anime, searchWatch),
            {id:'browse-anime-edits', label:t`Find more edits for this anime`, icon:'search',
              run:() => {setAnime(video.anime);setIssue(null);}, focusAfterClose:() => titleField.current},
            {id:'youtube-original', label:t`Open on YouTube`, icon:'expand', run:() => openCollectionReference(youtubeAmvUrl(video.id))},
          ];
          return <CardContextMenu key={video.id} title={title} actions={actions}><li className="tsugi-amv-discover-item" data-featured={featured || undefined}>
            <button type="button" className="tsugi-amv-discover-thumb" aria-label={t`Watch ${title}`}
              aria-pressed={playing?.id === video.id} onClick={event => { openButton.current = event.currentTarget; setPlaying(video); }}>
              <img src={thumbnail(video.id)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                onError={event => { event.currentTarget.style.visibility = 'hidden'; event.currentTarget.parentElement?.setAttribute('data-artwork-unavailable','true'); }}/>
              <RailGlyph name="tv"/>
              {featured && <span className="tsugi-amv-discover-watch-label"><Trans>Watch edit</Trans></span>}
            </button>
            <div className="tsugi-amv-discover-caption">
              <div className="tsugi-amv-discover-byline">
                {featured && <p className="tsugi-amv-discover-kicker"><Trans>Featured edit</Trans></p>}
                <h4 title={title}><bdi>{title}</bdi></h4>
                <p><bdi>{video.creator}</bdi> · <Trans>YouTube</Trans></p>
              </div>
              <div className="tsugi-amv-discover-item-controls">
                <a className="tsugi-watch-text-action" href={youtubeAmvUrl(video.id)} target="_blank" rel="noopener noreferrer"
                  aria-label={t`Open on YouTube: ${title}`}><Trans>Open on YouTube</Trans></a>
                {save && !results && <button className={featured ? 'tsugi-read-action tsugi-amv-save' : 'tsugi-watch-text-action'} type="button" disabled={saved}
                  aria-label={saved ? t`${title} is saved` : t`Save ${title}`} onClick={() => { if (save(video)) setSavedNotice(t`Saved ${title} to your AMVs.`); }}>
                    <ActionMorph active={saved} idle={<Trans>Save</Trans>} selected={<Trans>Saved</Trans>}/>
                </button>}
                <AnimeCollectionMenu title={title} actions={actions} />
              </div>
            </div>
          </li></CardContextMenu>;
        })}
      </ul>}
  </section>;
}
