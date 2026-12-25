import React from 'react';
import { TsugiMediaIcon } from '@/components/tsugi-brand';
import './hub-dock.css';

type HubDestination = {
  id: 'video' | 'music' | 'read' | 'vault';
  label: string;
  detail: string;
  open: () => void;
};
type DockEntry= {
  id:string;
  label:string;
  detail?:string;
  icon:React.ReactNode;
  open:()=>void;
};

/** One lens, tray, hover/keyboard preview and motion system for Home and
 * the profile chooser. Actions retain visible labels, including on touch. */
export function GlassDock({ entries, still=false, actions=false }:{entries:readonly DockEntry[];still?:boolean;actions?:boolean}) {
  const [preview,setPreview]=React.useState<string>();
  const active=Math.max(0,entries.findIndex(item=>item.id===preview));
  if(!entries.length)return null;
  return <div className="tsugi-hub-dock-slot">
    <div className="tsugi-hub-dock" data-still={still||undefined} data-action-dock={actions||undefined} style={{'--dock-index':active} as React.CSSProperties}>
      <span className="tsugi-hub-dock-lens" aria-hidden="true"/>
      {entries.map(({id,label,detail,icon,open},index)=><button key={id} type="button"
        className={'tsugi-hub-dock-button'+(actions?'':' tsugi-world-card')} data-focus="own" data-world={actions?undefined:id} data-dock-action={actions?id:undefined} data-preview={index===active}
        aria-label={label} aria-description={detail} title={label}
        onPointerEnter={event=>{if(event.pointerType==='mouse')setPreview(id);}}
        onFocus={()=>setPreview(id)} onClick={open}>
        <span className="tsugi-hub-dock-glyph" aria-hidden="true">{icon}</span>
        <span className="tsugi-hub-dock-label" aria-hidden="true">{label}</span>
      </button>)}
    </div>
  </div>;
}

// The supplied liquid-glass tab design is a navigation preview here, not a
// selected workspace: the real destinations still launch on click or Enter.
export function HubDock({ destinations, still = false }: { destinations: HubDestination[]; still?: boolean }) {
  return <GlassDock still={still} entries={destinations.map(item=>({...item,icon:<TsugiMediaIcon area={item.id}/> }))}/>;
}
