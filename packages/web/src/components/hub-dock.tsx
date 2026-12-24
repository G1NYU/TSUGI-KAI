import React from 'react';
import { TsugiMediaIcon } from '@/components/tsugi-brand';
import './hub-dock.css';

type HubDestination = {
  id: 'video' | 'music' | 'read' | 'vault';
  label: string;
  detail: string;
  open: () => void;
};

// The supplied liquid-glass tab design is a navigation preview here, not a
// selected workspace: the real destinations still launch on click or Enter.
export function HubDock({ destinations, still = false }: { destinations: HubDestination[]; still?: boolean }) {
  const [preview, setPreview] = React.useState<HubDestination['id']>();
  const active = Math.max(0, destinations.findIndex(item => item.id === preview));
  return <div className="tsugi-hub-dock-slot">
    <div className="tsugi-hub-dock" data-still={still || undefined} style={{'--dock-index': active} as React.CSSProperties}>
      <span className="tsugi-hub-dock-lens" aria-hidden="true" />
      {destinations.map(({id, label, detail, open}, index) => <button key={id} type="button"
        className="tsugi-hub-dock-button tsugi-world-card" data-focus="own" data-world={id} data-preview={index === active}
        aria-label={label} aria-description={detail} title={label}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setPreview(id); }}
        onFocus={() => setPreview(id)} onClick={open}>
        <span className="tsugi-hub-dock-glyph" aria-hidden="true"><TsugiMediaIcon area={id}/></span>
        <span className="tsugi-hub-dock-label" aria-hidden="true">{label}</span>
      </button>)}
    </div>
  </div>;
}
