import React from 'react';
import { t } from '@lingui/core/macro';
import { FiExternalLink } from 'react-icons/fi';
import { appBridge } from '@/lib/hosts/shell/bridge';

export function ExplorerOriginal({ token }: { token: string }) {
  const start = React.useRef<{id:number;x:number;y:number} | null>(null);
  const dragged = React.useRef(false);
  const send = (action: 'drag' | 'reveal') => appBridge()?.send({type:'music-original', token, action});
  return <button
    type="button"
    data-ui="music-explorer-original"
    data-nav-native-activation=""
    data-focus="own"
    className="tsugi-icon-action oto-library-explorer cursor-grab active:cursor-grabbing"
    aria-label={t`Show original in Explorer`}
    title={t`Show in Explorer or drag to copy`}
    onPointerDown={(event) => {
      if (!event.nativeEvent.isTrusted || event.button !== 0 || !event.isPrimary) return;
      dragged.current = false;
      if (event.pointerType !== 'mouse') return;
      start.current = {id:event.pointerId,x:event.clientX,y:event.clientY};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const prior = start.current;
      if (!event.nativeEvent.isTrusted || !prior || event.pointerId !== prior.id || !(event.buttons&1)
          || Math.hypot(event.clientX-prior.x,event.clientY-prior.y)<6) return;
      start.current = null;
      dragged.current = true;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      send('drag');
    }}
    onPointerUp={() => { start.current = null; }}
    onPointerCancel={() => { start.current = null; }}
    onLostPointerCapture={() => { start.current = null; }}
    onKeyDown={(event) => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    }}
    onClick={(event) => {
      if (!event.nativeEvent.isTrusted || (event.detail !== 0 && dragged.current)) return;
      send('reveal');
    }}
  ><FiExternalLink aria-hidden/></button>;
}
