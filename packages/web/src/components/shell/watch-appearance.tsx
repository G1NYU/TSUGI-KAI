import { localGradientArtwork } from '@/components/local-gradient-art';
import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { WatchIcon } from './watch-icons';
import { defaults, useAppearance, type Appearance, type AppearanceProfile } from './watch-preferences';
import { Segments } from './watch-motion';
import { CompactSearch } from './search-controls';
import { HeroQuickSearch, KaiHeroSearch } from './hero-quick-search';
import { settings, useSetting } from '@/lib/settings';
import { hasWords, searchWords } from '@/app/settings/_components/settings-card';
import './watch-appearance.css';
import '@/app/settings/hub-settings-blueprint.css';

function Group({icon,title,description,hidden,children}:{icon:React.ComponentProps<typeof WatchIcon>['name'];title:string;description:string;hidden:boolean;children:React.ReactNode}){
  const id=React.useId();
  return <section className="tsugi-settings-section watch-settings-group" aria-labelledby={id} hidden={hidden}>
    <div className="tsugi-settings-section-header"><WatchIcon name={icon}/><div><h3 id={id}>{title}</h3><p>{description}</p></div></div>
    {children}
  </section>;
}

function Preferences({profile,query,homeMatch,kai=false}:{profile:AppearanceProfile;query:string;homeMatch:boolean;kai?:boolean}){
  const [a,save]=useAppearance(profile);
  const [preview,setPreview]=useSetting(settings.interface.cardPreview);
  const [error,setError]=React.useState(false);
  const helpId=React.useId();
  const update=(patch:Partial<Appearance>)=>setError(!save(patch));
  const sizes=[t`Compact`,t`Small`,t`Standard`,t`Large`,t`Cinema`];
  function slider(label:string,key:'size'|'radius'|'heading'|'player',min:number,max:number){
    const value=key==='size'?sizes[a.size]:a[key]+' px';
    return <label className="range tsugi-settings-row"><span>{label}</span><span className="watch-range-control"><NativeSettingsSlider step={1} tooltipLabel={value} min={min} max={max} value={a[key]} aria-label={label} aria-valuetext={value} onChange={e=>update({[key]:e.target.valueAsNumber})}/><output>{value}</output></span></label>;
  }
  function toggle(label:string,key:'focus'|'expand'|'dock'|'series'|'addons',help?:string){
    const checked=kai&&key==='expand'?preview:a[key];
    return <label className="setting tsugi-settings-row"><span>{label}{help&&<small id={helpId+'-'+key}>{help}</small>}</span>
      <input type="checkbox" className="tsugi-settings-switch" role="switch" aria-label={label} aria-describedby={help?helpId+'-'+key:undefined}
        aria-checked={checked} checked={checked} onChange={event=>{if(kai&&key==='expand')setPreview(event.target.checked);else update({[key]:event.target.checked});}}/>
    </label>;
  }
  function options(label:string,key:'effect'|'quality'|'tv',choices:string[]){
    return <div className="setting tsugi-settings-row" data-watch-choice=""><span>{label}</span><Segments label={label} choices={choices} value={Number(a[key])} change={i=>update(key==='tv'?{tv:!!i}:{[key]:i})}/></div>;
  }
  const groups=[
    {title:t`Poster card style`,description:t`Shape and load artwork on your shelves.`,
      fields:[t`Row card style`,t`Poster size`,t`Corner radius`,t`Load effect`,t`Quality`,t`Poster`,t`TV`,t`Blur up`,t`Fade`,t`Instant`,t`Balanced`,t`High`,t`Maximum`]},
    {title:t`Card behaviour`,description:t`Choose how shelves respond to focus and pointer movement.`,
      fields:[t`Focused Card`,t`Expanding Cards`,t`Poster dock magnification`]},
    {title:t`Title text`,description:t`Tune the type on Home and in the player.`,
      fields:[t`Home headings`,t`Player title`,t`Series name first`]},
    {title:t`Movies Home`,description:t`Manage catalogue rows without changing playback sources.`,
      fields:[t`Show Stremio catalogues`]},
  ];
  const words=searchWords(query);
  const matches=groups.map(({title,description,fields},index)=>(!kai||index!==3)&&hasWords([title,description,...fields].join(' '),words));
  return <>
    {error&&<p role="alert"><Trans>Changes apply for this session only. Storage is unavailable.</Trans></p>}
    <p className="watch-settings-empty" role="status" hidden={matches.some(Boolean)||homeMatch}><Trans>No setting matches.</Trans></p>
    <Group icon="Image" title={groups[0].title} description={groups[0].description} hidden={!matches[0]}>
      {options(t`Row card style`,'tv',[t`Poster`,t`TV`])}
      <div className="sample tsugi-settings-inset"><div key={a.effect} data-effect={a.effect} style={{width:a.tv?164+a.size*22:65+a.size*8,aspectRatio:a.tv?'16/9':'2/3',borderRadius:a.radius}}>
        {!a.tv&&<strong><Trans>Tsugi.</Trans></strong>}
      </div></div>
      {slider(t`Poster size`,'size',0,4)}
      {slider(t`Corner radius`,'radius',0,40)}
      {options(t`Load effect`,'effect',[t`Blur up`,t`Fade`,t`Instant`])}
      {options(t`Quality`,'quality',[t`Balanced`,t`High`,t`Maximum`])}
      <p>{kai?<Trans>Balanced requests smaller server images. High uses the drawn size. Maximum requests originals.</Trans>:<Trans>Balanced requests smaller TMDB images. High uses the supplied size. Maximum requests originals.</Trans>}</p>
    </Group>
    <Group icon="Layers" title={groups[1].title} description={groups[1].description} hidden={!matches[1]}>
      {toggle(t`Focused Card`,'focus',t`Soften surrounding posters on focus.`)}
      {toggle(t`Expanding Cards`,'expand',kai?t`Preview cards when you rest on them or use keyboard focus.`:t`Use Tab or the arrow keys to expand a poster.`)}
      {toggle(t`Poster dock magnification`,'dock',t`Magnify nearby posters as the pointer moves.`)}
    </Group>
    <Group icon="Keyboard" title={groups[2].title} description={groups[2].description} hidden={!matches[2]}>
      {slider(t`Home headings`,'heading',16,32)}
      {slider(t`Player title`,'player',18,40)}
      {toggle(t`Series name first`,'series')}
    </Group>
    {!kai&&<Group icon="WelcomeMat" title={groups[3].title} description={groups[3].description} hidden={!matches[3]}>
      {toggle(t`Show Stremio catalogues`,'addons',t`Add catalogue rows to Home. Your playback sources stay connected either way.`)}
    </Group>}
    {!words.length&&<button className="glass watch-settings-reset" type="button" onClick={()=>{update({...defaults,addons:a.addons});if(kai)setPreview(true);}}><WatchIcon name="RotateCcw"/><Trans>Reset appearance</Trans></button>}
  </>;
}

export function AppearanceTools({profile,homeLayoutMount,kai=false}:{profile:AppearanceProfile;homeLayoutMount?:(node:HTMLDivElement|null)=>void;kai?:boolean}){
  const dialog=React.useRef<HTMLDialogElement>(null);
  const [transparentSettings]=useSetting(settings.theme.transparentSettings);
  const [opened,setOpened]=React.useState(false);
  const [query,setQuery]=React.useState('');
  const [tab,setTab]=React.useState(0);
  const words=searchWords(query);
  const homeMatch=!!homeLayoutMount&&!!words.length&&hasWords([t`Home layout`,t`Titles on Home`,t`All titles`,t`Movies`,t`Series`,t`Cinematic hero`,t`Catalogue region`,t`Home sections`,t`Continue watching`,t`Next episodes`,t`Popular movies`,t`Popular series`,t`Discover`,t`Streaming Services`,t`Genres`,t`Refresh catalogues`,t`Restore default layout`,t`Pin`,t`Unpin`,t`Move up`,t`Move down`].join(' '),words);
  const headingId=React.useId(), dialogId=React.useId();
  function filter(value:string){
    setQuery(value);
    dialog.current?.scrollTo({top:0,behavior:'instant'});
  }
  return <div className={kai?"watch-tools kai-hero-quick-tools":"watch-tools"} onPointerDown={kai?event=>event.stopPropagation():undefined}>
    {kai?<KaiHeroSearch/>:<HeroQuickSearch onSearch={(query,form)=>{
      form.closest('.tsugi-watch-hub')?.dispatchEvent(new CustomEvent('watch-search',{detail:query}));
    }}/>}
    <button type="button" data-ui={kai?'kai-home-appearance-trigger':undefined} aria-expanded={opened} aria-label={t`Appearance`} title={t`Appearance`} aria-haspopup="dialog" aria-controls={dialogId} onClick={()=>{setOpened(true);dialog.current?.showModal();dialog.current?.scrollTo(0,0);}}><WatchIcon name="SlidersHorizontal"/>{!kai&&<span><Trans>Appearance</Trans></span>}</button>
    <dialog ref={dialog} id={dialogId} className={'watch-panel tsugi-settings-surface'+(kai&&transparentSettings?' tsugi-settings-transparent':'')} aria-labelledby={headingId}
      style={kai?{'--tsugi-watch-art':`url('${localGradientArtwork('/design/watch/watch-hero.webp')}')`} as React.CSSProperties:undefined}
      onClose={()=>{setOpened(false);setQuery('');setTab(0);}}
      onScroll={event=>event.currentTarget.toggleAttribute('data-settings-scrolled',event.currentTarget.scrollTop>1)}
      onClick={event=>{
        if(event.target!==event.currentTarget)return;
        const bounds=event.currentTarget.getBoundingClientRect();
        if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)event.currentTarget.close();
      }}>
      <header className="ph">
        <h2 id={headingId}><Trans>Theme &amp; appearance</Trans></h2>
        <button data-focus="own" type="button" aria-label={t`Close settings`} onClick={()=>dialog.current?.close()}><WatchIcon name="X"/></button>
        <CompactSearch fieldClass="watch-settings-search" type="search" autoComplete="off" maxLength={120} value={query} aria-label={t`Search settings`} placeholder={t`Search settings`}
          onChange={event=>filter(event.currentTarget.value)}
          onKeyDown={event=>{if(event.key==='Escape'&&query&&!event.nativeEvent.isComposing){event.preventDefault();filter('');}}}/>
      </header>
      {opened&&homeLayoutMount&&<div className="watch-settings-destinations">
        <Segments label={t`Appearance sections`} choices={[t`Appearance`,t`Home layout`]} value={tab} change={next=>{setTab(next);filter('');}}/>
      </div>}
      {opened&&(!homeLayoutMount||tab===0||!!words.length)&&<Preferences profile={profile} query={query} homeMatch={homeMatch} kai={kai}/>}
      {opened&&homeLayoutMount&&(words.length?homeMatch:tab===1)&&<div ref={homeLayoutMount} data-ui="watch-appearance-home"/>}
    </dialog>
  </div>;
}
