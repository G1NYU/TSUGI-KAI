import type React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushDisc } from '@/components/tsugi-icons';
import { galleryQueueWindow } from '@/lib/music/gallery';
import { MusicArtwork } from './music-artwork';
import type { MusicPlayerProps } from './player';

/** The current sleeve keeps the existing crossfade anchor. Adjacent sleeves
 * are real source-owned queue entries, not a second selection or audio state.
 * Cover Flow perspective/depth reference: Swiper v11.2.10, independently
 * implemented here without a carousel dependency. */
export function GalleryCoverFlow({p,children}:{p:MusicPlayerProps;children:React.ReactNode}){
  const current=p.queue[p.index];
  const matches=!!current&&current.id===p.track?.id&&(!p.sourceId||current.queueSourceId===p.sourceId);
  const neighbors=matches?galleryQueueWindow(p.queue,p.index):[];
  return <section className="oto-gallery" data-ui="gallery-coverflow" aria-label={t`Queue artwork`}>
    <div className="oto-gallery-flow">
      {neighbors.map(({item,index,offset})=>{
        const title=item.title,artist=item.artist;
        return <button key={JSON.stringify([item.queueSourceId,item.id,index])}
          type="button" className="oto-gallery-neighbor" data-offset={offset}
          data-queue-index={index} disabled={p.loading}
          aria-label={t`Play ${title} by ${artist}`} title={title}
          onClick={()=>p.onQueue(index)}>
          {item.artworkURL?<MusicArtwork source={item.artworkURL} target={320} className="oto-gallery-side-art"/>:
            <span className="oto-gallery-side-art oto-gallery-placeholder"><BrushDisc aria-hidden/></span>}
          <span className="oto-gallery-sleeve-edge" aria-hidden="true"/>
        </button>;
      })}
      <div className="oto-gallery-current" data-ui="gallery-current-sleeve">{children}</div>
    </div>
    {matches&&<p className="oto-gallery-queue-index"><Trans>Queue</Trans> <span>{p.index+1} / {p.queue.length}</span></p>}
  </section>;
}
