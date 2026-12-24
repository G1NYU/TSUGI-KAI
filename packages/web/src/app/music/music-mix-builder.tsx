import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { MediaPlannerKeyMenu } from '@/components/media-planner-key';
import { mediaPlannerPreference, planMedia } from '@/lib/media-planner';
import type { MusicConnection } from '@/lib/music/connections';
import { buildMoodMix, mixSearchSources, type MixTrack } from '@/lib/music/mood-mix';
import { MusicArtwork } from './music-artwork';
import { providerFor } from '@/lib/music/providers';
import { useNativeMusicDialog } from './use-native-music-dialog';
import { MixPreviewButton } from './mix-preview-button';
import { LOCAL_QUEUE_SOURCE } from '@/lib/music/queue-persistence';

export type { MixTrack } from '@/lib/music/mood-mix';

function firstMixCandidates(rows: MixTrack[]) {
  const seen = new Set<string>();
  return rows.filter(({ sourceId, track }) => {
    const identity = JSON.stringify([sourceId, track.id]);
    if (!track.title.trim() || track.recordingType === 'video' || seen.has(identity)) return false;
    seen.add(identity);
    return true;
  }).slice(0, 60);
}

export function MusicMixBuilder({ library, sources, onAppend, onPlay, onClose, initialPrompt = '', moodTitle }: {
  library: MixTrack[];
  initialPrompt?: string;
  moodTitle?: string;
  sources: MusicConnection[];
  onAppend(rows: MixTrack[]): boolean;
  onPlay?(rows: MixTrack[]): boolean;
  onClose(): void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const request = React.useRef<AbortController | null>(null);
  const titleId = React.useId();
  const promptId = React.useId();
  const seedId = React.useId();
  const [prompt, setPrompt] = React.useState(initialPrompt);
  const [seed, setSeed] = React.useState('');
  const [pending, setPending] = React.useState(!!moodTitle);
  const [problem, setProblem] = React.useState('');
  const [picks, setPicks] = React.useState<MixTrack[]>([]);
  const [excluded, setExcluded] = React.useState(new Set<MixTrack>());
  const [reason, setReason] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const searchSources = mixSearchSources(sources);
  const included = picks.filter(row => !excluded.has(row));
  useNativeMusicDialog(dialog);
  const autoPreview = React.useEffectEvent(() => { if (moodTitle) void previewMood(moodTitle); });
  React.useEffect(() => {
    autoPreview();
    return () => { const active = request.current; request.current = null; active?.abort(); };
  }, [moodTitle]);

  function clearPreview() {
    setPicks([]);
    setReason('');
    setProblem('');
    setNotice('');
  }

  async function previewMood(title: string) {
    if (request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setPending(true);
    clearPreview();
    setExcluded(new Set());
    try {
      const result = await buildMoodMix(title, sources, library, signal);
      signal.throwIfAborted();
      setPicks(result.tracks);
      if (result.tracks.length) {
        setNotice(result.aiSuggested ? t`AI-guided catalogue search` : t`Matched to the selected title`);
      } else {
        setProblem(!result.hasSources ? t`Connect an Eclipse music source in Music settings to find more tracks.`
          : result.sourcesFailed ? t`The connected sources didn’t respond. Try again.`
            : t`No matching tracks found. Try a different briefing title.`);
      }
    } catch {
      if (!signal.aborted) setProblem(t`Couldn’t build this mood mix. Try again.`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!signal.aborted) setPending(false);
      }
    }
  }

  async function preview() {
    if (!prompt.trim() || request.current) return;
    if (/[\x00-\x1f\x7f]|:\/\//.test(seed)) {
      setProblem(t`Enter an artist or track name, not a link.`);
      return;
    }
    const preference = mediaPlannerPreference();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    clearPreview();
    setExcluded(new Set());
    try {
      const term = seed.trim();
      const results = term ? await Promise.allSettled(searchSources.map(async source => {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18_000)]);
        const result = await providerFor(source).search(term, signal);
        signal.throwIfAborted();
        return result.tracks.slice(0, 8).map(track => ({ sourceId: source.id, sourceName: source.manifest.name, track }));
      })) : [];
      controller.signal.throwIfAborted();
      const found = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      const pool = firstMixCandidates([...found, ...library]);
      if (!pool.length) {
        setProblem(results.length > 0 && results.every(result => result.status === 'rejected')
          ? t`The connected Eclipse sources couldn’t search right now. Try again, or add tracks from your library.`
          : t`No tracks are available for this mix. Add tracks to your library or search a connected Eclipse source.`);
        return;
      }
      const candidates = pool.map(({ track, sourceId }, index) => ({
        id: String(index + 1), title: track.title,
        detail: [track.artist, sourceId === LOCAL_QUEUE_SOURCE ? undefined : track.album].filter(Boolean).join(' · ').slice(0, 200),
      }));
      const byId = new Map(candidates.map((candidate, index) => [candidate.id, pool[index]] as const));
      const result = await planMedia({ kind: 'mix', prompt: prompt.trim(), candidates, signal: controller.signal,
        preference: mediaPlannerPreference() === preference ? preference : undefined });
      controller.signal.throwIfAborted();
      if (result.provider === 'provider-unavailable') setNotice(t`AI ranking was unavailable. This mix was made on this device.`);
      else if (results.some(result => result.status === 'rejected')) setNotice(t`Some Eclipse sources didn’t respond. This preview uses the tracks that were available.`);
      const rows = [...new Set(result.ids)].flatMap(id => {
        const row = byId.get(id);
        return row ? [row] : [];
      }).slice(0, 12);
      if (!rows.length) {
        setProblem(t`No matching tracks in this set. Try a different cue or Eclipse search.`);
        return;
      }
      setReason(result.reason ?? '');
      setPicks(rows);
    } catch {
      if (!controller.signal.aborted) setProblem(t`Couldn’t make this mix. Try again or clear the optional provider key.`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  return <dialog ref={dialog} className="tsugi-global-settings tsugi-track-download" data-ui={moodTitle ? 'mood-mix' : undefined} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <h2 id={titleId}>{moodTitle ? t`Mood Mix` : t`Make me a mix`}</h2>
      <button type="button" className="tsugi-read-action" data-focus={moodTitle ? 'own' : undefined} onClick={onClose}><Trans>Close</Trans></button>
    </header>
    {moodTitle ? <div className="mt-2">
      <p className="break-words font-medium" dir="auto">{moodTitle}</p>
      <p className="mt-1 text-sm text-[--tsugi-muted]"><Trans>From your connected sources. Nothing plays or queues until you choose.</Trans></p>
    </div> : <>
    <p className="mt-2 text-sm text-[--tsugi-muted]"><Trans>Pick from your library and connected Eclipse sources. Previewing a mix won’t touch your queue.</Trans></p>
    <form className="mt-5 grid gap-3" onSubmit={event => { event.preventDefault(); void preview(); }}>
      <label htmlFor={promptId}><Trans>What do you want to hear?</Trans></label>
      <input id={promptId} autoComplete="off" className="tsugi-library-input w-full min-w-0" maxLength={240} value={prompt}
        placeholder={t`Eve, then something darker`} disabled={pending} onChange={event => { setPrompt(event.currentTarget.value); clearPreview(); }} />
      {searchSources.length > 0 && <div className="grid gap-2">
        <label htmlFor={seedId}><Trans>Search Eclipse too (optional)</Trans></label>
        <input id={seedId} className="tsugi-library-input w-full min-w-0" maxLength={100} value={seed}
          placeholder={t`Artist or track name`} disabled={pending} onChange={event => { setSeed(event.currentTarget.value); clearPreview(); }} />
      </div>}
      <MixPreviewButton available={!!prompt.trim()} pending={pending}/>
    </form>
    <div className="mt-3"><MediaPlannerKeyMenu disabled={pending}/></div>
    </>}
    {pending && <p className="mt-3 text-sm text-[--tsugi-muted]" role="status"><Trans>Finding tracks for the preview…</Trans></p>}
    {notice && <p className="mt-3 text-sm text-[--tsugi-muted]" role="status">{notice}</p>}
    {problem && <p className="mt-3 text-sm" role="alert">{problem}</p>}
    {moodTitle && problem && !pending && searchSources.length > 0 &&
      <button type="button" className="tsugi-read-action mt-3" data-focus="own" onClick={() => void previewMood(moodTitle)}><Trans>Try again</Trans></button>}
    {picks.length > 0 && !pending && <section>
      <h3 className="mt-3 font-semibold">{moodTitle ? t`Track preview` : t`Mix preview`}</h3>
      {reason && <p className="mt-1 break-words text-sm text-[--tsugi-muted]">{reason}</p>}
      <ol className="my-3 max-h-[34vh] overflow-y-auto" aria-label={t`Tracks in this mix`}>
        {picks.map((row, index) => <li key={JSON.stringify([row.sourceId, row.track.id])}>
          <label className="flex min-h-11 items-center gap-3 py-1">
            <input type="checkbox" data-focus="own" className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[--tsugi-accent]" checked={!excluded.has(row)} onChange={event => {
              const next = new Set(excluded);
              if (event.currentTarget.checked) next.delete(row); else next.add(row);
              setExcluded(next);
            }} />
            {moodTitle && row.track.artworkURL
              ? <MusicArtwork source={row.track.artworkURL} target={96} loading="lazy" className="size-9 shrink-0 rounded-md object-cover"/>
              : <span className="tabular-nums text-[--tsugi-muted]" aria-hidden="true">{index + 1}</span>}
            <span className="min-w-0 break-words"><span className="block">{row.track.title}</span>
              <small className="text-[--tsugi-muted]">{[row.track.artist, row.sourceName].filter(Boolean).join(' · ')}</small></span>
          </label>
        </li>)}
      </ol>
      <div className="flex flex-wrap gap-2">
        {onPlay && <button type="button" data-ui="mood-mix-play" className="tsugi-read-action" data-focus="own" disabled={!included.length}
          onClick={() => { if (onPlay(included)) onClose(); }}><Trans>Play mix</Trans></button>}
        <button type="button" className="tsugi-read-action" data-focus={moodTitle ? 'own' : undefined} disabled={!included.length}
          onClick={() => { if (onAppend(included)) onClose(); }}><Trans>Add to Up Next</Trans></button>
      </div>
    </section>}
  </dialog>;
}
