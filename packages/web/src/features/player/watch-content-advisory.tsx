/*
 * Advisory toast presentation ported from RE-Harbor (MIT).
 * Source: src/components/player/content-advisory-toast.tsx at 02593b5572595970cc9420582a9e13c607c64e52.
 */
import { msg, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useLingui } from '@lingui/react';
import { useEffect, useState } from 'react';
import type { WatchCertification } from '@/lib/hosts/shell/stremio';
import { readWatchHomeLayout } from '@/lib/hosts/shell/watch-home-layout';
import { watchCountryFromLocales } from '@/lib/hosts/shell/watch-presentation';

const SEVERITY = [
  { value: 'severe', label: msg`Severe` },
  { value: 'moderate', label: msg`Moderate` },
  { value: 'mild', label: msg`Mild` },
] as const;
const CATEGORIES = [
  { match: /sex|nudity/i, label: msg`Sex & Nudity` },
  { match: /violen|gore/i, label: msg`Violence & Gore` },
  { match: /profanity|language/i, label: msg`Profanity` },
  { match: /alcohol|drug|smoking/i, label: msg`Alcohol, Drugs & Smoking` },
  { match: /frighten|intense/i, label: msg`Frightening & Intense Scenes` },
];
const HOLD_MS = 8000;
const EXIT_MS = 160;
const LINE_STAGGER_MS = 76;

function advisoryRows(descriptors: string[]) {
  return descriptors.flatMap(descriptor => {
    const [, qualifier, name] = descriptor.match(/^(None|Mild|Moderate|Severe)\s+(.+)$/i) ?? [];
    if (qualifier?.toLowerCase() === 'none') return [];
    const rank = SEVERITY.findIndex(entry => entry.value === qualifier?.toLowerCase());
    const category = CATEGORIES.find(entry => entry.match.test(name ?? descriptor));
    return [{ descriptor, category, rank }];
  }).sort((a, b) => (a.rank < 0 ? SEVERITY.length : a.rank) - (b.rank < 0 ? SEVERITY.length : b.rank));
}

export function WatchContentAdvisory({certifications,profileId,started}: {
  certifications: WatchCertification[]; profileId: number; started: boolean;
}) {
  const { _ } = useLingui();
  const region = readWatchHomeLayout(profileId).region ?? watchCountryFromLocales(navigator.languages);
  const rating = certifications.find(entry => entry.region === region) ?? certifications.find(entry => entry.region === 'US');
  const [phase,setPhase] = useState<'holding' | 'collapsing' | 'done'>('holding');
  const show = started && !!rating;
  useEffect(() => {
    if (!show || phase === 'done') return;
    const id = window.setTimeout(
      () => setPhase(phase === 'holding' ? 'collapsing' : 'done'),
      phase === 'holding' ? HOLD_MS : EXIT_MS,
    );
    return () => window.clearTimeout(id);
  }, [show,phase]);
  if (!show || !rating || phase === 'done') return null;

  const rows = advisoryRows(rating.descriptors ?? []);
  return <aside
    className="tsugi-watch-content-advisory"
    data-phase={phase}
    aria-label={t`Content advisory`} role="status"
  >
    <div className="tsugi-watch-advisory-title">
      <strong>{rating.rating}</strong><span><Trans>Content advisory</Trans></span>
    </div>
    {!!rows.length && <ul>
      {rows.map(({descriptor,category,rank}, index) => {
        const severity = SEVERITY[rank];
        return <li key={descriptor} style={{animationDelay: (index + 1) * LINE_STAGGER_MS + 'ms'}}>
          <span>{severity && category ? _(category.label) : descriptor}</span>
          {severity && <span>{_(severity.label)}</span>}
        </li>;
      })}
    </ul>}
  </aside>;
}
