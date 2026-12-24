import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { BrushDisc } from '@/components/tsugi-icons';
import type { EclipseCatalogItem } from '@/lib/music/eclipse';
import type { FollowedArtist } from '@/lib/music/followed-artists';
import { loadFollowedReleases, type FollowedReleasesResult } from '@/lib/music/followed-releases';
import type { CatalogueOpener } from './queue-track-menu';
import { MusicArtwork } from './music-artwork';

export function FollowedReleases({ artists, getAlbums, catalogueOpener }: {
  artists: FollowedArtist[];
  getAlbums(artist: FollowedArtist, signal: AbortSignal): Promise<EclipseCatalogItem[]>;
  catalogueOpener?: CatalogueOpener;
}) {
  const operation = React.useRef<AbortController | null>(null);
  const [results, setResults] = React.useState<FollowedReleasesResult>();
  const [busy, setBusy] = React.useState(false);
  const scope = JSON.stringify(artists.map(artist => [artist.sourceId, artist.artistId]));
  React.useLayoutEffect(() => {
    setResults(undefined);
    setBusy(false);
    return () => { operation.current?.abort(); operation.current = null; };
  }, [scope]);
  const cancel = () => { operation.current?.abort(); operation.current = null; setBusy(false); };
  async function check(offset = 0) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    try {
      const result = await loadFollowedReleases(artists, offset, getAlbums, controller.signal);
      if (controller.signal.aborted) return;
      setResults(previous => {
        if (!offset || !previous) return result;
        const rows = new Map([...previous.items, ...result.items].map(row => [row.artist.sourceId + '/' + row.album.id, row]));
        return { ...result, items: [...rows.values()].sort((a, b) => b.year - a.year),
          checked: previous.checked + result.checked, failed: previous.failed + result.failed };
      });
    } catch { /* The only thrown case is a cancelled group. */ }
    finally { if (operation.current === controller) { operation.current = null; setBusy(false); } }
  }
  if (!artists.length) return null;
  const checked = results?.checked ?? 0;
  return <section aria-label={t`Releases from followed artists`} className="mb-6">
    <div className="tsugi-library-section-head">
      <h2><Trans>Releases from followed artists</Trans></h2>
      <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void check()}>
        <Trans>Check releases</Trans>
      </button>
    </div>
    {busy && <div className="mb-3 flex flex-wrap items-center gap-2">
      <p role="status" className="tsugi-library-muted"><Trans>Checking connected artists…</Trans></p>
      <button type="button" className="tsugi-read-action" onClick={cancel}><Trans>Cancel</Trans></button>
    </div>}
    {results && <>
      <p role="status" className="tsugi-library-muted mb-3"><Trans>Checked {checked} artists. Sorted by release year.</Trans></p>
      {!results.items.length && <p className="tsugi-library-muted"><Trans>No releases with a verified year were returned.</Trans></p>}
      {results.failed > 0 && <p className="tsugi-library-muted"><Trans>Some artist catalogues could not be reached.</Trans></p>}
      <div className="tsugi-library-card-grid">
        {results.items.map(({ artist, album, year }) => {
          const open = catalogueOpener?.(artist.sourceId);
          return <button type="button" className="tsugi-library-card" key={artist.sourceId + '/' + album.id}
            disabled={!open} data-music-nav-key={'followed-release:' + artist.sourceId + ':' + album.id} onClick={() => open?.(album)}>
            <span className="tsugi-library-cover">{album.artworkURL
              ? <MusicArtwork source={album.artworkURL} target={384} loading="lazy" className="size-full object-cover" />
              : <BrushDisc aria-hidden />}</span>
            <strong>{album.title}</strong><small>{artist.title} · {year}</small>
          </button>;
        })}
      </div>
      {results.next !== undefined && <button type="button" className="tsugi-read-action mt-3" disabled={busy}
        onClick={() => void check(results.next)}><Trans>Check more artists</Trans></button>}
    </>}
  </section>;
}
