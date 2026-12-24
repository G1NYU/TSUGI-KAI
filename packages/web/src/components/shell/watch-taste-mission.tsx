import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Select } from '@aiostreams/ui/select';
import { FiCompass, FiHeadphones, FiRadio } from 'react-icons/fi';
import { Artwork } from '@/components/media/cards';
import { watchLandscapeSources } from '@/lib/watch-poster-pattern';
import type { WatchCollectionItem, WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import { tasteHistory, type TasteKind, type TasteSeed } from '@/lib/hosts/shell/watch-taste';

const tasteAnswerPreviewLimit = 120;

export function TasteAnswer({ answer }: { answer: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const disclosure = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    if (expanded) disclosure.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [expanded]);
  const id = React.useId();
  const compact = answer.replace(/\s+/gu, ' ').trim();
  const segments = new Intl.Segmenter().segment(compact);
  const boundary = segments.containing(tasteAnswerPreviewLimit)?.index;
  const canExpand = boundary !== undefined || answer.split("\n").length > 2;
  let preview = compact;
  if (boundary !== undefined) {
    const sentence = new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(compact).containing(0)?.segment.trim();
    const prefix = compact.slice(0, boundary);
    const space = prefix.lastIndexOf(' ');
    preview = sentence && sentence.length <= boundary
      ? sentence
      : (space > boundary / 2 ? prefix.slice(0, space) : prefix).trimEnd() + '…';
  }
  return <div className="tsugi-taste-answer" data-answer-state={answer ? 'complete' : 'processing'}>
    <div className="tsugi-taste-crt-status" role={answer ? undefined : 'status'}>
      <i aria-hidden="true"/>{answer ? t`Answer ready` : t`Asking…`}
    </div>
    {!!answer && <article className="tsugi-taste-answer-text">
      <div role="status">
        <small><Trans>AI answer · Not checked against your library or catalogue</Trans></small>
        <p id={id} dir="auto" data-expanded={expanded || undefined} tabIndex={expanded ? 0 : undefined} data-focus="own">{expanded || !canExpand ? answer : preview}</p>
      </div>
      {canExpand && <button type="button" ref={disclosure} className="tsugi-taste-link" data-focus="own" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}>
        {expanded ? t`Collapse answer` : t`Expand answer`}
      </button>}
    </article>}
  </div>;
}

type MissionTitle = {
  key:string; kind:TasteKind; item:WatchCollectionItem; art:string[];
  progress:WatchHistoryEntry['progress']; updatedAt:number; importedStremio?:boolean;
};
type MissionProps = {
  recent:readonly MissionTitle[]; featured?:string; posterPattern?:string;
  busy:boolean;
  onMix?:(cue:string)=>void; onPicks(seed:TasteSeed,kind:TasteKind,signal:AbortSignal):Promise<boolean>; onHype?():void;
};

function isPublicMissionTitle({kind,item}:MissionTitle) {
  return (kind === 'anime'
    ? /^(?:mal|anilist|kitsu):[1-9]\d{0,9}$/
    : /^(?:tt\d{1,12}|tmdb:(?:(?:movie|tv):)?[1-9]\d{0,9})$/).test(item.id);
}

export function TasteMission({recent,featured,onHype,posterPattern,...props}:MissionProps) {
  const panelId=React.useId();
  const [picked,setPicked]=React.useState('');
  const target=recent.find(row=>row.key===(picked || featured)) ?? recent[0];
  return <section className="tsugi-taste-panel tsugi-taste-mission" aria-labelledby={panelId}>
    <header className="tsugi-taste-section-head">
      <h2 id={panelId}><Trans>Mission Brief</Trans></h2>
      {onHype && <button className="tsugi-taste-link" type="button" onClick={onHype}><Trans>Explore Hype</Trans></button>}
    </header>
    {target ? <div className="tsugi-taste-mission-deck">
      <div className="tsugi-taste-mission-target">
        <div className="tsugi-taste-mission-art"><Artwork src={watchLandscapeSources(target.item,posterPattern,...target.art)} alt="" eager standIn={<FiRadio aria-hidden/>}/></div>
        <Select label={t`Briefing title`} aria-label={t`Briefing title`} value={target.key} onValueChange={setPicked}
          options={recent.map(row=>({value:row.key,label:row.item.name}))}
          fieldClass="tsugi-taste-mission-field" className="tsugi-taste-mission-select"
          menuPosition="popper" nativeMenuScroll contentClass="tsugi-scroll-fade-picker"
          viewportClass="tsugi-scroll-fade-viewport"/>
      </div>
      <MissionControls key={target.key} target={target} {...props}/>
    </div> : <p className="tsugi-taste-muted"><Trans>Watch a title to start your first brief.</Trans></p>}
  </section>;
}

type ControlsProps=Omit<MissionProps,'recent'|'featured'|'onHype'|'posterPattern'> & {target:MissionTitle};
function MissionControls({target,busy,onMix,onPicks}:ControlsProps) {
  const flight=React.useRef<AbortController|null>(null);
  const [running,setRunning]=React.useState(false);
  const [message,setMessage]=React.useState('');
  React.useEffect(()=>()=>flight.current?.abort(),[]);
  const publicTitle=isPublicMissionTitle(target) && target.item.name.trim();
  const seed=tasteHistory([target],[])[target.kind].seeds[0];

  async function findFollowUp() {
    if (flight.current || busy || !seed) return;
    const controller=new AbortController();
    const {signal}=controller;
    flight.current=controller;
    setRunning(true); setMessage('');
    try {
      if (!await onPicks(seed,target.kind,signal) && !signal.aborted) setMessage(t`No follow-up titles found in the catalogue.`);
    } catch {
      if (!signal.aborted) setMessage(t`Couldn’t load the follow-up titles. Try again.`);
    } finally {
      if (flight.current===controller) flight.current=null;
      if (!signal.aborted) setRunning(false);
    }
  }

  return <div className="tsugi-taste-mission-controls">
    <div className="tsugi-taste-mission-actions">
      {onMix && <button type="button" data-focus="own" disabled={busy||running||!publicTitle} onClick={()=>{
        if (publicTitle) onMix(Array.from(publicTitle.replace(/\s+/gu,' ').trim()).slice(0,160).join(''));
      }}><FiHeadphones aria-hidden/><span><b><Trans>Build mood mix</Trans></b><small>{publicTitle
        ? t`Find tracks for this title’s mood.` : t`Needs a public catalogue title.`}</small></span></button>}
      <button type="button" data-focus="own" disabled={busy||running||!seed} onClick={()=>void findFollowUp()}><FiCompass aria-hidden/><span><b><Trans>Find a follow-up</Trans></b><small>{seed?t`Unseen picks from the catalogue.`:t`Needs a finished, supported title.`}</small></span></button>
    </div>
    {running && <p className="tsugi-taste-muted" role="status"><Trans>Finding follow-ups…</Trans></p>}
    {message && <p className="tsugi-taste-muted" role="status">{message}</p>}
  </div>;
}
