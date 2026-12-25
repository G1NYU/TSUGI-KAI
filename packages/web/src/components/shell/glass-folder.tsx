import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { CachedImage } from '@/components/cached-image';
import './glass-folder.css';

const BACK_PATH = 'M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z';
const FRONT_PATH = 'M0 22A22 22 0 0 1 22 0L118 0C144 0 146 32 172 32L318 32A22 22 0 0 1 340 54L340 176A22 22 0 0 1 318 198L22 198A22 22 0 0 1 0 176Z';

export type GlassFolderEntry = { id: string; title: string; meta: string; art?: string; icon: ReactNode };
export type GlassFolderGroup = { id: string; title: string; count:number; entries: readonly GlassFolderEntry[]; summary: string; action?: { label: string; icon: ReactNode; run: () => void } };

function GlassFolder({ group, open, onToggle, onEntry }: {group: GlassFolderGroup; open: boolean; onToggle: () => void; onEntry: (id: string) => void}) {
  const panel = useRef<HTMLDivElement>(null);
  const clip = useId();
  const fileId = useId();
  const first = group.entries;
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const resize = () => {
      const width = Math.max(1,node.clientWidth);
      node.style.setProperty('--gf-scale',String(width/340));
      node.style.setProperty('--gf-inverse',String(340/width));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div ref={panel} className="gf-root" data-ui="glass-folder" data-folder={group.id} data-count={group.count} data-open={open ? '' : undefined} onKeyDown={event=>{
      if(event.key==='Escape'&&open){event.stopPropagation();onToggle();panel.current?.querySelector<HTMLButtonElement>('.gf-hit')?.focus();}
    }}>
    <div className="gf-stage">
      <div className="gf-tilt">
        <div className="gf-shadow" />
        <div className="gf-back" style={{clipPath: `path('${BACK_PATH}')`}}>
          {first[0]?.art && <CachedImage src={first[0].art} alt="" className="gf-art" width={364} height={296}/>}
          <div className="gf-back-sheen"/>
        </div>
        <svg aria-hidden className="gf-rim gf-back-rim" viewBox="0 0 340 272"><path d={BACK_PATH}/></svg>
        <div className="gf-front" style={{clipPath:`path('${FRONT_PATH}')`}}>
          <div className="gf-tint"/><div className="gf-spec"/>
          <svg aria-hidden className="gf-rim gf-front-rim" viewBox="0 0 340 198"><defs><linearGradient id={clip} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="white" stopOpacity=".95"/><stop offset=".46" stopColor="white" stopOpacity=".35"/><stop offset="1" stopColor="white" stopOpacity=".12"/></linearGradient></defs><path d={FRONT_PATH} stroke={`url(#${clip})`}/></svg>
          <button type="button" className="gf-hit" aria-label={`${group.title} · ${group.summary}`} aria-expanded={open} aria-controls={fileId} onClick={onToggle}/>
          <span className="gf-label"><span className="gf-title">{group.title}</span><span className="gf-meta">{group.summary}</span></span>
        </div>
        <div className="gf-files" id={fileId} inert={!open}>
          {first.map((entry, index) => {
            const depth = first.length - index - 1;
            const slot = index - (first.length - 1) / 2;
            return <button type="button" className={`gf-sheet${entry.art ? ' gf-sheet--art' : ''}`} key={entry.id} data-file={entry.id}
              style={{'--gf-depth':depth, '--gf-slot':slot, '--gf-jx':'0px', '--gf-jr':'0deg',zIndex:index+1} as CSSProperties}
              tabIndex={open ? 0 : -1} aria-label={`${entry.title} · ${entry.meta}`} onClick={()=>onEntry(entry.id)}>
              {entry.art ? <CachedImage src={entry.art} alt="" className="gf-sheet-art"/> : <span aria-hidden className="gf-file-icon">{entry.icon}</span>}
              <span className="gf-sheet-head"><span className="gf-sheet-name">{entry.title}</span><span className="gf-sheet-meta">{entry.meta}</span></span>
            </button>;
          })}
        </div>
        {group.action && <button type="button" className="gf-key gf-key--more" aria-label={group.action.label} title={group.action.label} onClick={group.action.run}>{group.action.icon}</button>}
      </div>
    </div>
  </div>;
}

/** A controlled view of actual files; the full queue remains the source of truth. */
export function GlassFolderDeck({ groups, open, onOpen, onEntry }: {groups: readonly GlassFolderGroup[];open:string|null;onOpen:(id:string|null)=>void;onEntry:(id:string,group:string)=>void}){
  return <section className="gf-deck" aria-label={t`Download folders`} data-ui="glass-folder-deck" data-preview-count={Math.max(0,...groups.map(group=>group.entries.length))}>
    {groups.map(group=><GlassFolder key={group.id} group={group} open={open===group.id} onToggle={()=>onOpen(open===group.id?null:group.id)} onEntry={id=>onEntry(id,group.id)}/>)}
  </section>;
}
