import React from 'react';
import { Trans } from '@lingui/react/macro';
import { msg, t } from '@lingui/core/macro';
import { i18n } from '@lingui/core';
import { AnimeCollectionMenu, animeSeriesActions, openCollectionReference } from '@/components/media/anime-collection-menu';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { MovieGlyph, RailGlyph } from '@/components/movie-icons';
import {
  addWatchAmv, amvAnimeFilters, AmvCollectionError, AMV_FIELDS, amvFacets, filterWatchAmvs,
  readWatchAmvs, removeWatchAmv, youtubeAmvUrl, type AmvDraft, type AmvFacetField,
  type AmvFailure, type AmvScope, type WatchAmv,
} from '@/lib/amv-collection';
import { WatchAmvDiscover } from './watch-amv-discover';
import type { YouTubeAmv } from '@/lib/amv-youtube-catalogue';
import './watch-amv-library.css';

const EMPTY: AmvDraft = { url: '', title: '', creator: '', anime: '', song: '' };
type CollectionState = { rows: WatchAmv[]; writable: boolean };
const FACET_LABELS = {
  anime: msg`Anime in the edit`,
  creator: msg`Behind the cut`,
  song: msg`From the soundtrack`,
};
const FACET_EMPTY = {
  anime: msg`Add an anime title when saving an edit to browse it here.`,
  creator: msg`Creators of your saved edits appear here.`,
  song: msg`Add a track title when saving an edit to browse it here.`,
};

function loadCollection(profileId?: number): CollectionState {
  try {
    return { rows: readWatchAmvs(window.localStorage, profileId), writable: true };
  } catch {
    return { rows: [], writable: false };
  }
}

function failureMessage(error: AmvFailure) {
  switch (error) {
    case 'link': return t`Paste a link to one YouTube video, not a playlist.`;
    case 'labels': return t`Enter a title and creator using plain text.`;
    case 'duplicate': return t`This video is already saved.`;
    case 'limit': return t`Your AMV collection is full. Remove one to save another.`;
    case 'storage': return t`Could not save your AMV collection on this device.`;
  }
}

function SourceLink({ row, primary = false }: { row: WatchAmv; primary?: boolean }) {
  const { title } = row;
  return <a className={primary ? 'tsugi-read-action tsugi-series-primary' : 'tsugi-watch-text-action'} href={youtubeAmvUrl(row.id)}
    target="_blank" rel="noopener noreferrer" aria-label={t`Open on YouTube: ${title}`}>
    <Trans>Open on YouTube</Trans><MovieGlyph name="forward" />
  </a>;
}

function ArchiveArtwork({ id }: { id: string }) {
  return <span className="tsugi-amv-archive-art" aria-hidden="true">
    <img key={id} src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy"
      decoding="async" referrerPolicy="no-referrer"
      onLoad={event => event.currentTarget.parentElement?.setAttribute('data-artwork-ready', 'true')}
      onError={event => event.currentTarget.style.visibility = 'hidden'} />
    <RailGlyph name="tv" />
  </span>;
}

function VideoTitleLink({ row, showArtwork = false }: { row: WatchAmv; showArtwork?: boolean }) {
  const { title } = row;
  return <a className="tsugi-amv-title-link" title={title} href={youtubeAmvUrl(row.id)}
    target="_blank" rel="noopener noreferrer" aria-label={t`Open saved edit on YouTube: ${title}`}>
    {showArtwork && <ArchiveArtwork id={row.id} />}
    <span className="tsugi-amv-title-label"><bdi>{title}</bdi><MovieGlyph name="forward" /></span>
  </a>;
}

function AmvMeta({ row }: { row: WatchAmv }) {
  return <p className="tsugi-amv-meta">
    <bdi>{row.creator}</bdi>
    {row.anime && <><span aria-hidden>·</span><bdi>{row.anime}</bdi></>}
    {row.song && <><span aria-hidden>·</span><bdi>{row.song}</bdi></>}
  </p>;
}

/** Provider discovery and the local archive keep independent state. */
type AmvLibraryProps = { profileId?: number; active?: boolean; searchWatch?: (title: string) => void };

export function WatchAmvLibrary({ profileId, active = true, searchWatch }: AmvLibraryProps) {
  return <AmvCollection key={profileId ?? 'local'} profileId={profileId} active={active} searchWatch={searchWatch} />;
}

function AmvCollection({ profileId, active, searchWatch }: AmvLibraryProps & { active: boolean }) {
  const [collection, setCollection] = React.useState(() => loadCollection(profileId));
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState(EMPTY);
  const [query, setQuery] = React.useState('');
  const [anime, setAnime] = React.useState('');
  const [scope, setScope] = React.useState<AmvScope>();
  const [sort, setSort] = React.useState<'recent' | 'title'>('recent');
  const [featuredId, setFeaturedId] = React.useState('');
  const [error, setError] = React.useState<AmvFailure>();
  const [feedback, setFeedback] = React.useState<'saved' | 'removed'>();
  const addButton = React.useRef<HTMLButtonElement>(null);
  const formTrigger = React.useRef<HTMLButtonElement | null>(null);
  const linkInput = React.useRef<HTMLInputElement>(null);
  const screeningHeading = React.useRef<HTMLHeadingElement>(null);
  const browseHeading = React.useRef<HTMLHeadingElement>(null);
  const titleId = React.useId();
  const formId = React.useId();
  const messageId = React.useId();
  const savedHeadingId = React.useId();
  const browseHeadingId = React.useId();

  const { rows } = collection;
  const reel = rows.slice(0, 3);
  const featuredIndex = Math.max(0, reel.findIndex(row => row.id === featuredId));
  const featured = reel[featuredIndex];
  const rotation = rows.slice(3, 7);
  const animeFilters = amvAnimeFilters(rows);
  const currentAnime = animeFilters.some(row => row.key === anime) ? anime : '';
  const shown = filterWatchAmvs(rows, query, currentAnime, scope);
  if (sort === 'title') shown.sort((a, b) => a.title.localeCompare(b.title));

  React.useEffect(() => {
    const refresh = (evt: StorageEvent) => {
      if (evt.key === null || evt.key.startsWith('tsugi-watch-amvs-v1:')) setCollection(loadCollection(profileId));
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [profileId]);

  React.useEffect(() => {
    if (adding) linkInput.current?.focus();
  }, [adding]);

  function closeForm() {
    setAdding(false);
    setError(undefined);
    setDraft(EMPTY);
    const trigger = formTrigger.current;
    requestAnimationFrame(() => (trigger?.isConnected ? trigger : addButton.current)?.focus());
  }

  function toggleForm(event: React.MouseEvent<HTMLButtonElement>) {
    if (adding) { closeForm(); return; }
    formTrigger.current = event.currentTarget;
    setAdding(true);
  }

  function update(field: keyof AmvDraft, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
    if (error) setError(undefined);
  }

  function clearFilters() {
    setQuery('');
    setAnime('');
    setScope(undefined);
  }

  function openBrowse(next?: AmvScope) {
    setQuery('');
    setAnime('');
    setScope(next);
    browseHeading.current?.focus();
    browseHeading.current?.scrollIntoView({ block: 'nearest' });
  }

  function rowActions(row: WatchAmv): CardContextAction[] {
    const facet = amvFacets([row], 'anime')[0];
    return [
      ...animeSeriesActions(row.anime, searchWatch),
      ...(facet ? [{id:'browse-saved-anime-edits', label:t`Browse saved edits for this anime`, icon:'list',
        run:() => openBrowse({field:'anime',key:facet.key,label:facet.label}), focusAfterClose:() => browseHeading.current} as const] : []),
      {id:'youtube-original', label:t`Open on YouTube`, icon:'expand', run:() => openCollectionReference(youtubeAmvUrl(row.id))},
    ];
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setFeedback(undefined);
    try {
      const updated = addWatchAmv(window.localStorage, profileId, draft);
      setCollection({ rows: updated, writable: true });
      setFeaturedId(updated[0]?.id ?? '');
      clearFilters();
      setFeedback('saved');
      closeForm();
    } catch (reason) {
      setError(reason instanceof AmvCollectionError ? reason.reason : 'storage');
    }
  }

  function saveDiscovered(video: YouTubeAmv) {
    setError(undefined);
    try {
      const updated = addWatchAmv(window.localStorage, profileId, {
        url: youtubeAmvUrl(video.id), title: video.title.slice(0, AMV_FIELDS.title), creator: video.creator.slice(0, AMV_FIELDS.creator),
        anime: video.anime.slice(0, AMV_FIELDS.anime),
      });
      setCollection({ rows: updated, writable: true });
      return true;
    } catch (reason) {
      setError(reason instanceof AmvCollectionError ? reason.reason : 'storage');
      return false;
    }
  }

  function remove(id: string) {
    setError(undefined);
    setFeedback(undefined);
    try {
      const updated = removeWatchAmv(window.localStorage, profileId, id);
      (updated.length === 0 ? addButton.current : screeningHeading.current)?.focus();
      setCollection({ rows: updated, writable: true });
      if (scope && !amvFacets(updated, scope.field).some(item => item.key === scope.key)) setScope(undefined);
      setFeedback('removed');
    } catch {
      setError('storage');
    }
  }

  return <section className="tsugi-watch-amv" aria-labelledby={titleId} data-ui="watch-amv-library">
    <header className="tsugi-amv-mast">
      <div>
        <p className="tsugi-amv-mast-kicker"><Trans>Screening room</Trans></p>
        <h1 id={titleId}><Trans>AMV archive</Trans></h1>
        <p><Trans>Anime, music and the art of the cut.</Trans></p>
      </div>
      <div className="tsugi-amv-toolbar">
        {!!rows.length && <label className="tsugi-amv-search" data-tsugi-search="compact">
          <span className="sr-only"><Trans>Search AMVs</Trans></span>
          <RailGlyph name="search" />
          <input className="tsugi-read-input" type="search" maxLength={180}
            value={query} onChange={event => setQuery(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              browseHeading.current?.focus();
              browseHeading.current?.scrollIntoView({ block: 'nearest' });
            }}
            placeholder={t`Search your archive`} />
        </label>}
        <button ref={addButton} type="button" className={rows.length ? "tsugi-read-action" : "tsugi-read-action tsugi-series-primary"} aria-expanded={adding}
          aria-controls={adding ? formId : undefined} disabled={!collection.writable}
          onClick={toggleForm}>
          <MovieGlyph name="add" /><Trans>Add video</Trans>
        </button>
      </div>
    </header>

    {adding && <form id={formId} aria-label={t`Save an AMV`} className="tsugi-amv-form" onSubmit={save}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        closeForm();
      }}>
      <label className="tsugi-amv-url"><Trans>YouTube video link</Trans>
        <input ref={linkInput} type="url" required autoComplete="off" maxLength={AMV_FIELDS.url}
          className="tsugi-read-input" value={draft.url} onChange={event => update('url', event.currentTarget.value)}
          aria-invalid={error === 'link' || error === 'duplicate'}
          aria-describedby={error === 'link' || error === 'duplicate' ? messageId : undefined} />
      </label>
      <label><Trans>Video title</Trans>
        <input required autoComplete="off" maxLength={AMV_FIELDS.title} className="tsugi-read-input"
          value={draft.title} onChange={event => update('title', event.currentTarget.value)} />
      </label>
      <label><Trans>Creator</Trans>
        <input required autoComplete="off" maxLength={AMV_FIELDS.creator} className="tsugi-read-input"
          value={draft.creator} onChange={event => update('creator', event.currentTarget.value)} />
      </label>
      <label><Trans>Anime (optional)</Trans>
        <input autoComplete="off" maxLength={AMV_FIELDS.anime} className="tsugi-read-input"
          value={draft.anime} onChange={event => update('anime', event.currentTarget.value)} />
      </label>
      <label><Trans>Song (optional)</Trans>
        <input autoComplete="off" maxLength={AMV_FIELDS.song} className="tsugi-read-input"
          value={draft.song} onChange={event => update('song', event.currentTarget.value)} />
      </label>
      <div className="tsugi-amv-actions">
        <button type="submit" className="tsugi-read-action tsugi-series-primary"><Trans>Save video</Trans></button>
        <button type="button" className="tsugi-watch-text-action" onClick={closeForm}><Trans>Cancel</Trans></button>
      </div>
    </form>}

    {!collection.writable && <p role="alert" className="tsugi-amv-error">
      <Trans>Could not load your saved AMVs. Your collection has not been changed.</Trans>
    </p>}
    {error && <p role="alert" id={messageId} className="tsugi-amv-error">{failureMessage(error)}</p>}
    {feedback && <p role="status" className="sr-only">
      {feedback === 'saved' ? <Trans>Video saved.</Trans> : <Trans>Video removed.</Trans>}
    </p>}

    <WatchAmvDiscover active={active} searchWatch={searchWatch} save={collection.writable ? saveDiscovered : undefined} savedIds={new Set(rows.map(row => row.id))}/>
    {collection.writable && !featured && <section className="tsugi-amv-empty-archive" aria-labelledby={savedHeadingId}>
      <span className="tsugi-amv-empty-icon" aria-hidden="true"><RailGlyph name="amv" /></span>
      <div>
        <h2 id={savedHeadingId}><Trans>No AMVs saved yet.</Trans></h2>
        <p><Trans>Save a starter edit to keep it here, or add a YouTube video you already love.</Trans></p>
      </div>
      <button type="button" className="tsugi-read-action" aria-expanded={adding}
        aria-controls={adding ? formId : undefined} onClick={toggleForm}>
        <MovieGlyph name="add" /><Trans>Add a YouTube link</Trans>
      </button>
    </section>}
    {!!featured && <div className="tsugi-amv-feature-layout">
      <section className="tsugi-amv-feature" aria-label={t`Featured edit`}>
        <div className="tsugi-amv-feature-art"><ArchiveArtwork key={featured.id} id={featured.id} /></div>
        <div className="tsugi-amv-feature-copy">
          <p className="tsugi-amv-kicker"><Trans>From your archive</Trans></p>
          <h2 title={featured.title}><bdi>{featured.title}</bdi></h2>
          <AmvMeta row={featured} />
          <div className="tsugi-amv-feature-actions"><SourceLink row={featured} primary />
            <AnimeCollectionMenu title={featured.title} actions={rowActions(featured)} /></div>
        </div>
        {reel.length > 1 && <div className="tsugi-amv-feature-track">
          <span className="tsugi-amv-index" aria-hidden>{String(featuredIndex + 1).padStart(2, '0')}</span>
          <span className="tsugi-amv-ticks" aria-hidden><span style={{ width: `${(featuredIndex + 1) / reel.length * 100}%` }} /></span>
          <span className="tsugi-amv-index" aria-hidden>{String(reel.length).padStart(2, '0')}</span>
          <button type="button" className="tsugi-watch-text-action" aria-label={t`Previous featured edit`}
            onClick={() => setFeaturedId(reel[(featuredIndex + reel.length - 1) % reel.length].id)}><MovieGlyph name="back" /></button>
          <button type="button" className="tsugi-watch-text-action" aria-label={t`Next featured edit`}
            onClick={() => setFeaturedId(reel[(featuredIndex + 1) % reel.length].id)}><MovieGlyph name="forward" /></button>
        </div>}
      </section>
      {!!reel.length && <aside className="tsugi-amv-reel" aria-label={t`The selection`}>
        <div className="tsugi-amv-reel-heading">
          <h2><Trans>The selection</Trans></h2>
          {!!reel.length && <span className="tsugi-amv-index" aria-hidden>{String(reel.length).padStart(2, '0')}</span>}
        </div>
        <ul>
          {reel.map(row => <li key={row.id}><button type="button" className="tsugi-amv-reel-button"
            aria-pressed={featured.id === row.id} onClick={() => setFeaturedId(row.id)}>
            <ArchiveArtwork id={row.id} />
            <span className="tsugi-amv-reel-text"><strong><bdi>{row.title}</bdi></strong><small><bdi>{row.creator}</bdi></small></span>
          </button></li>)}
        </ul>
      </aside>}
    </div>}

    {!!rotation.length && <section className="tsugi-amv-section" aria-label={t`In rotation`}>
      <h2><Trans>In rotation</Trans></h2>
      <ul className="tsugi-amv-rotation">
        {rotation.map(row => <CardContextMenu key={row.id} title={row.title} actions={rowActions(row)}><li>
          <h3 className="tsugi-amv-rotation-title"><VideoTitleLink row={row} showArtwork /></h3>
          <AmvMeta row={row} />
        </li></CardContextMenu>)}
      </ul>
    </section>}

    {!!rows.length && <div className="tsugi-amv-section tsugi-amv-browse-layout">
      <section className="tsugi-amv-browse" aria-labelledby={browseHeadingId}>
        <h2 ref={browseHeading} id={browseHeadingId} tabIndex={-1}><Trans>Find your cut</Trans></h2>
        <p className="tsugi-amv-subhead"><Trans>Browse the edits you’ve saved on this device.</Trans></p>
        <div className="tsugi-amv-filters">
          {!!animeFilters.length && <label><Trans>Filter by anime</Trans>
            <select className="tsugi-menu-select" value={currentAnime} onChange={event => {
              setScope(undefined);
              setAnime(event.currentTarget.value);
            }}>
              <option value=""><Trans>All anime</Trans></option>
              {animeFilters.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
            </select>
          </label>}
          <label><Trans>Sort by</Trans>
            <select className="tsugi-menu-select" value={sort}
              onChange={event => setSort(event.currentTarget.value === 'title' ? 'title' : 'recent')}>
              <option value="recent"><Trans>Recently saved</Trans></option>
              <option value="title"><Trans>Title (A–Z)</Trans></option>
            </select>
          </label>
          {(scope || currentAnime || query) && <button type="button" className="tsugi-watch-text-action"
            onClick={() => { clearFilters(); browseHeading.current?.focus(); }}><Trans>Clear filters</Trans></button>}
        </div>
        {scope && <p className="tsugi-amv-scope"><Trans>Showing edits for</Trans> <bdi>{scope.label}</bdi></p>}
        {shown.length ? <ul className="tsugi-amv-browse-list" aria-label={t`Matching AMVs`}>
          {shown.map(row => <CardContextMenu key={row.id} title={row.title} actions={rowActions(row)}><li>
            <h3><VideoTitleLink row={row} /></h3><AmvMeta row={row} />
          </li></CardContextMenu>)}
        </ul> : <p className="tsugi-amv-empty-text"><Trans>No saved AMVs match these filters.</Trans></p>}
      </section>
      <aside className="tsugi-amv-anime">
        <FacetSection field="anime" rows={rows} onChoose={openBrowse} />
      </aside>
    </div>}

    {!!rows.length && <div className="tsugi-amv-section tsugi-amv-byline">
      <FacetSection field="creator" rows={rows} onChoose={openBrowse} />
      <FacetSection field="song" rows={rows} onChoose={openBrowse} />
    </div>}

    {collection.writable && !!rows.length && <section className="tsugi-amv-section tsugi-amv-screening" aria-labelledby={savedHeadingId}>
      <h2 ref={screeningHeading} tabIndex={-1} id={savedHeadingId}><Trans>Your screening room</Trans></h2>
      <p className="tsugi-amv-subhead"><Trans>Manage your saved edits. Removing a link doesn’t change the original video.</Trans></p>
      <ul className="tsugi-amv-saved-list" aria-label={t`Saved AMVs`}>
        {rows.map(row => {
          const { title } = row;
          const actions = rowActions(row);
          return <CardContextMenu key={row.id} title={title} actions={actions}><li>
            <div><strong><bdi>{title}</bdi></strong><AmvMeta row={row} /></div>
            <span className="tsugi-amv-saved-actions">
              <button type="button" className="tsugi-watch-text-action"
                aria-label={t`Remove saved video: ${title}`} onClick={() => remove(row.id)}><Trans>Remove</Trans></button>
              <AnimeCollectionMenu title={title} actions={actions} />
            </span>
          </li></CardContextMenu>;
        })}
      </ul>
    </section>}
  </section>;
}

function FacetSection({ field, rows, onChoose }: {
  field: AmvFacetField; rows: WatchAmv[]; onChoose: (scope: AmvScope) => void;
}) {
  const items = amvFacets(rows, field);
  const [showAll, setShowAll] = React.useState(false);
  const id = React.useId();
  return <section className="tsugi-amv-facet" aria-labelledby={id}>
    <h2 id={id}>{i18n._(FACET_LABELS[field])}</h2>
    {items.length ? <>
      <ul>{items.slice(0, showAll ? undefined : 5).map(({ key, label, count }) => <li key={key}>
        <button type="button" className="tsugi-amv-facet-button" onClick={() => onChoose({ field, key, label })}>
          <span className="tsugi-amv-facet-label"><bdi>{label}</bdi></span>
          <span data-count-badge="compact" aria-hidden>{count}</span>
          <span className="sr-only"><Trans>Saved edits: {count}</Trans></span>
          <MovieGlyph name="forward" />
        </button>
      </li>)}</ul>
      {items.length > 5 && <button type="button" className="tsugi-watch-text-action" aria-expanded={showAll}
        onClick={() => setShowAll(value => !value)}>
        {showAll ? <Trans>Show fewer</Trans> : <Trans>Show all</Trans>}
      </button>}
    </> : <p className="tsugi-amv-empty-text">{i18n._(FACET_EMPTY[field])}</p>}
  </section>;
}
