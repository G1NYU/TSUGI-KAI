import type { ReactElement } from 'react';
import { FiMoreHorizontal } from 'react-icons/fi';
import { t } from '@lingui/core/macro';
import { animeLookupTitle, myAnimeListSearchUrl } from '@/lib/anime-collection-links';
import { CardActionDropdown, type CardContextAction } from './card-context-menu';

export function openCollectionReference(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function animeSeriesActions(series?: string, searchWatch?: (title: string) => void): CardContextAction[] {
  const title = animeLookupTitle(series ?? '');
  if (!title) return [];
  return [
    ...(searchWatch ? [{id:'search-watch-anime', label:t`Find this anime in Watch`, icon:'video', run:() => searchWatch(title)} as const] : []),
    {id:'mal-search-anime', label:t`Look up anime on MyAnimeList`, icon:'search', run:() => openCollectionReference(myAnimeListSearchUrl(title))},
  ];
}

export function AnimeCollectionMenu({title, actions, className = 'tsugi-read-action tsugi-watch-title-menu-trigger', cinematic}: {
  title: string; actions: CardContextAction[]; className?: string; cinematic?: boolean;
}): ReactElement | null {
  const label = t`More actions for ${title}`;
  return <CardActionDropdown cinematic={cinematic} title={title} align="end" ui="anime-collection-menu" actions={actions}
    trigger={<button type="button" className={className} aria-label={label} title={label}><FiMoreHorizontal aria-hidden/></button>}/>;
}
