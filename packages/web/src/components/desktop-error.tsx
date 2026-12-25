import React from 'react';
import { LuffyError as UpstreamError } from '@aiostreams/ui/shared/luffy-error';
import { kaiEdition } from '@/lib/edition';
import { currentHost } from '@/lib/hosts';
import tsugiPictorialMark from '@/assets/design/tsugi-pictorial-mark.svg';

/** Keep upstream branding for ordinary web/server editions. Kai's own desktop
 * application uses the approved product mark on its shared empty/error states. */
export function LuffyError(props: React.ComponentProps<typeof UpstreamError>) {
  return <UpstreamError {...props} imageSrc={kaiEdition && currentHost().name==='desktop' ? tsugiPictorialMark : props.imageSrc}/>;
}
