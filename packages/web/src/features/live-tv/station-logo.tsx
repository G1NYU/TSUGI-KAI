import React from 'react';
import { BiTv } from 'react-icons/bi';
import { CachedImage } from '@/components/cached-image';
import { logoUrl, posterUrl } from '@/lib/artwork/urls';
import { useSession } from '@/lib/jellyfin/session';
import type { BaseItemDto } from '@/lib/jellyfin/types';

/** Small, intrinsically sized station art. Missing and failed images share the same fallback. */
export function StationLogo({
  channel,
  width,
}: {
  channel: BaseItemDto;
  width: number;
}) {
  const { client } = useSession();
  const sizes = { maxWidth: width };
  const art =
    logoUrl(client, channel, sizes) ?? posterUrl(client, channel, sizes);
  return <StationArtwork key={art} art={art} />;
}

function StationArtwork({ art }: { art: string | null }) {
  const [state, setState] = React.useState<'pending' | 'loaded' | 'failed'>(
    'pending'
  );
  return (
    <span className="tsugi-live-logo-slot" aria-hidden="true">
      {state !== 'loaded' && <BiTv />}
      {art && state !== 'failed' && (
        <CachedImage
          src={art}
          alt=""
          className="tsugi-live-logo-art"
          data-loaded={state === 'loaded' || undefined}
          onLoad={() => setState('loaded')}
          onError={() => setState('failed')}
        />
      )}
    </span>
  );
}
