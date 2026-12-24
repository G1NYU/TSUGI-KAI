import { FiArrowRight } from 'react-icons/fi';
import type { IconType } from 'react-icons';

type DiscoveryTone = 'violet' | 'coral' | 'gold' | 'teal';
export type DiscoveryTile = readonly [title:string, description:string, icon:IconType, action:()=>void, tone?:DiscoveryTone];

export function CinematicDiscoveryTiles({items,appearance='cards'}:{items:readonly DiscoveryTile[];appearance?:'cards'|'rail'}) {
  return <div className="discovery-grid" data-appearance={appearance}>
    {items.map(([title,copy,Icon,action,tone])=><button type="button" className="discover-tile" data-surface-finish={appearance==='cards'&&!tone?'glass-pill':undefined} data-tone={tone} key={title} onClick={action}>
      <span className="tile-icon"><Icon aria-hidden/></span><span><strong>{title}</strong><small>{copy}</small></span><FiArrowRight className="tile-arrow" aria-hidden/>
    </button>)}
  </div>;
}
