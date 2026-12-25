import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiBookmark, FiChevronRight, FiFilm, FiGrid, FiMonitor, FiUsers } from 'react-icons/fi';
import { SpotlightField } from '@/components/shell/search-controls';
import { consumeHeroSearchInvoker } from '@/components/shell/hero-quick-search';
import { TsugiIcon } from '@/components/tsugi-icons';
import { usePageShown } from '@/lib/page-shown';
import { goBackInApp, href, itemPath, navigate, to } from '@/lib/paths';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { useSession } from '@/lib/jellyfin/session';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { cardImages, cardShape, landscapeUrl } from '@/lib/artwork/urls';
import { itemSubtitle } from '@/lib/format';
import { CachedImage } from '@/components/cached-image';
import { ItemMenu, ItemMenuHost } from '@/components/media/item-menu';
import { useVersionPicker } from '@/features/versions/version-picker';
import '../../components/shell/apple-spotlight.css';
import './spotlight.css';

type Scope = 'all' | 'movies' | 'shows' | 'people';
export type SpotlightGroup = {
  id: 'mixed' | 'movies' | 'shows' | 'people' | 'episodes' | 'collections' | 'channels';
  label: string;
  items: BaseItemDto[];
};

function canRestoreFocus(element: HTMLElement | null): element is HTMLElement {
  return !!element?.isConnected && !!element.getClientRects().length && !element.closest('[inert]');
}

function railSearchOpener() {
  return [...document.querySelectorAll<HTMLElement>('[data-rail-primary="search"],[data-ui="mobile-nav-item"][data-name="search"]')]
    .find(canRestoreFocus) ?? null;
}

export function AioSpotlight({
  term, query, loading, groups, peopleFirst, voice, listening, onTerm, onChoose,
  onResult, suggestions, history,
}: {
  term: string; query: string; loading: boolean; groups: SpotlightGroup[]; peopleFirst: boolean;
  voice?: React.ReactNode; listening: boolean; onTerm(value: string): void; onChoose(value: string): void;
  onResult(): void; suggestions: React.ReactNode; history(container: HTMLElement | null): React.ReactNode;
}) {
  const shown = usePageShown();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const opener = React.useRef<HTMLElement|null>(null);
  const heroInvoker = React.useRef(false);
  const dismissing = React.useRef(false);
  const [scope,setScope] = React.useState<Scope>('all');
  const [hint,setHint] = React.useState('');
  const idle = !term.trim();
  const { client } = useSession();
  const picker = useVersionPicker();
  const close = () => {
    if(dismissing.current)return;
    dismissing.current=true;goBackInApp(to.home);
  };
  const filters = [
    { id: 'all', label: t`All`, icon: FiGrid },
    { id: 'movies', label: t`Movies`, icon: FiFilm },
    { id: 'shows', label: t`Shows`, icon: FiMonitor },
    { id: 'people', label: t`People`, icon: FiUsers },
  ] as const;
  const [container,setContainer] = React.useState<HTMLDialogElement|null>(null);
  const setDialog = React.useCallback((node:HTMLDialogElement|null)=>{ dialog.current=node;setContainer(node); },[]);
  React.useEffect(() => {
    const node=dialog.current;
    if (!shown || !node) return;
    if(consumeHeroSearchInvoker()) heroInvoker.current=true;
    if(!opener.current?.isConnected){
      const active=document.activeElement;
      opener.current=active instanceof HTMLElement&&active!==document.body&&canRestoreFocus(active)?active:railSearchOpener();
    }
    if(!node.open) node.showModal();
    input.current?.focus({preventScroll:true});
    return () => {
      if(node.open)node.close();
      // Back from a title reopens this retained page. Keep the original opener,
      // not the unrelated element that briefly owned focus on the title route.
      if(dismissing.current || heroInvoker.current){
        const shouldRestoreHero=heroInvoker.current;
        const wasDismissing=dismissing.current;
        dismissing.current=false;
        const previous=opener.current;
        // Native dialog removal can remount compact navigation or Home.
        // Restore after the active underlay has returned, not on a result page.
        requestAnimationFrame(()=>{
          if(document.querySelector('dialog[data-aio-search][open]'))return;
          const trigger=shouldRestoreHero
            ? document.querySelector<HTMLElement>('[data-page="home"]:not([inert]) [data-ui="hero-quick-search"] button')
            : null;
          if(canRestoreFocus(trigger))trigger.focus({preventScroll:true});
          else if(wasDismissing)(canRestoreFocus(previous)?previous:railSearchOpener())?.focus({preventScroll:true});
        });
      }
    };
  },[shown]);
  const directions = React.useCallback((e:KeyboardEvent|React.KeyboardEvent) => {
    if(e.target === input.current) return ['ArrowDown','ArrowUp'].includes(e.key);
    return e.target instanceof Element && e.target.matches('[data-aio-result]') && ['ArrowDown','ArrowUp','Home','End'].includes(e.key);
  },[]);
  React.useEffect(()=>ownDirectionalKeys(e=>!!dialog.current?.open && e.target instanceof Node && dialog.current.contains(e.target) && directions(e),{insideOverlay:true}),[directions]);
  const navigation=(e:React.KeyboardEvent<HTMLDialogElement>)=>{
    // Same as Watch Spotlight: native search inputs may swallow Escape before
    // the dialog's cancel event. Context menus and IME own their keys first.
    if(e.key==='Escape'&&!e.nativeEvent.isComposing){
      if(e.defaultPrevented||e.target instanceof Element&&e.target.closest('[role="menu"]'))return;
      e.preventDefault();e.stopPropagation();close();return;
    }
    if(!directions(e))return;
    const elements=[...e.currentTarget.querySelectorAll<HTMLElement>('[data-aio-result]')];
    if(!elements.length)return;
    const index=elements.indexOf(document.activeElement as HTMLElement);
    const next=e.key==='Home'?0:e.key==='End'?elements.length-1:e.key==='ArrowDown'?index+1:index<0?elements.length-1:index-1;
    e.preventDefault();
    if(next<0)input.current?.focus({preventScroll:true});
    else elements[Math.min(next,elements.length-1)]?.focus();
  };
  const visible = groups.flatMap(group => {
    const items = group.items.filter(item => item.Id && (scope==='all' || scope==='movies'&&item.Type==='Movie' || scope==='shows'&&item.Type==='Series' || scope==='people'&&item.Type==='Person'));
    return items.length ? [{...group,items}] : [];
  });
  const ordered=peopleFirst?[...visible.filter(group=>group.id==='people'),...visible.filter(group=>group.id!=='people')]:visible;
  const matches=ordered.flatMap(group=>group.items);
  const titleOf=(item:BaseItemDto)=>(item.Name??'').trim().toLocaleLowerCase();
  const needle=term.trim().toLocaleLowerCase();
  const top=matches.find(item=>titleOf(item)===needle)??matches.find(item=>titleOf(item).startsWith(needle))??matches[0];
  const open=(item:BaseItemDto)=>{
    onResult();
    if(item.Type==='TvChannel')picker.play(item);
    else navigate(item.Type==='Person'?to.person(item.Id!):itemPath(item));
  };
  const topArt=top&&landscapeUrl(client,top,{maxWidth:800});
  const resultRows = ordered.map(group=><section key={group.id} className="aio-spotlight-group" aria-label={group.label}>
    <h2>{group.label}<span data-count-badge="heading">{group.items.length}</span></h2>
    {group.items.map(item => {
      const art=cardImages(client,item,cardShape(item),{maxWidth:100})[0];
      const body=<>
        <span className="aio-spotlight-art">{art&&<CachedImage src={art} alt="" loading="lazy"/>}</span>
        <span className="aio-spotlight-copy"><strong>{item.Name}</strong>{itemSubtitle(item)&&<small>{itemSubtitle(item)}</small>}</span>
        <FiChevronRight className="aio-spotlight-cue" aria-hidden/>
      </>;
      const person=item.Type==='Person';
      return <ItemMenu key={item.Id} item={item}>
        {item.Type==='TvChannel'?<button type="button" className="aio-spotlight-result" data-aio-result onClick={()=>open(item)}>{body}</button>:
          <a className="aio-spotlight-result" data-aio-result href={href(person?to.person(item.Id!):itemPath(item))} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();open(item);}}>{body}</a>}
      </ItemMenu>;
    })}
  </section>);
  return <dialog ref={setDialog} data-aio-search="" data-spotlight="" data-spotlight-idle={idle||undefined}
    className="aio-spotlight" aria-label={t`Search connected server`} onKeyDown={navigation}
    onCancel={event=>{event.preventDefault();if(!event.currentTarget.querySelector('[role="menu"][data-state="open"]'))close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <ItemMenuHost portalContainer={container}>
      <div className="aio-spotlight-inner" onClick={event=>event.stopPropagation()}>
        <header className="aio-spotlight-header tsugi-spotlight-entry">
          <div className="aio-spotlight-bar">
            <SpotlightField ref={input} value={term} onChange={event=>onTerm(event.currentTarget.value)}
              onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();onChoose(term);}}} aria-label={t`Search`} data-ui="search-input"
              autoComplete="off" enterKeyHint="search" placeholder={listening?t`Listening…`:idle&&hint?hint:t`Search`} onClear={()=>{onChoose('');input.current?.focus({preventScroll:true});}}/>
            {voice}
            <button type="button" className="tsugi-spotlight-close" aria-label={t`Close search`} onClick={close}><TsugiIcon name="close"/></button>
          </div>
          <div className="aio-spotlight-pods tsugi-spotlight-pods" aria-label={t`Search categories`}>
            {filters.map(({id,label,icon:Icon})=><button type="button" key={id} data-spotlight-shortcut aria-pressed={scope===id}
              title={label} onPointerEnter={()=>setHint(label)} onPointerLeave={()=>setHint('')} onFocus={()=>setHint(label)} onBlur={()=>setHint('')}
              onClick={()=>{setScope(id);input.current?.focus({preventScroll:true});}}><Icon aria-hidden/><span>{label}</span></button>)}
            <button type="button" data-spotlight-shortcut title={t`Favourites`} onPointerEnter={()=>setHint(t`Favourites`)} onPointerLeave={()=>setHint('')}
              onClick={()=>navigate(to.favourites())}><FiBookmark aria-hidden/><span><Trans>Favourites</Trans></span></button>
          </div>
        </header>
        <div className="tsugi-spotlight-results aio-spotlight-results" data-ui="search-results">
          {idle?history(container):suggestions}
          {!idle && query.trim().length>=2 && (query!==term.trim()||loading)&&<p className="aio-spotlight-status" role="status"><Trans>Searching…</Trans></p>}
          {!idle && query===term.trim() && <>
            {top&&<section className="aio-spotlight-best-section">
              <h2><Trans>Search results</Trans><span data-count-badge="compact">{matches.length}<span className="sr-only"> <Trans>titles</Trans></span></span></h2>
              <button type="button" className="aio-spotlight-best" data-aio-result onClick={()=>open(top)}>
                {topArt&&<CachedImage className="aio-spotlight-best-art" src={topArt} alt=""/>}
                <span className="aio-spotlight-best-copy">
                  <small><Trans>Top match</Trans>{itemSubtitle(top)?' · '+itemSubtitle(top):''}</small>
                  <strong>{top.Name}</strong>
                  {top.Overview&&<span className="aio-spotlight-best-description">{top.Overview}</span>}
                  <span className="aio-spotlight-best-action"><Trans>View top match</Trans></span>
                </span>
              </button>
            </section>}
            {resultRows}
            {query.length>=2&&!loading&&!ordered.length&&<p className="aio-spotlight-status" role="status"><Trans>Nothing found for “{query}”.</Trans></p>}
          </>}
        </div>
        {!idle&&<footer className="aio-spotlight-keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd><Trans>Navigate</Trans><kbd>{t`Enter`}</kbd><Trans>Open selected</Trans><kbd>{t`Esc`}</kbd><Trans>Close</Trans></footer>}
      </div>
    </ItemMenuHost>
  </dialog>;
}
