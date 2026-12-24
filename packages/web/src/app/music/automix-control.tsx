import { MorphingText } from '@/components/morphing-text';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import './automix-control.css';

export type AutoMixState = { enabled:boolean; onChange(enabled:boolean):void; addon?:boolean; relatedMetadata?:boolean; soundtrack?:boolean; suspended?:boolean };

/** The native listening header owns the visible toggle. Its queue retains the
 * explanation, while Discover uses the same tooltip without inline copy. */
export function AutoMixControl({state, variant='standard'}:{
  state:AutoMixState; variant?:'standard'|'header'|'description'|'hero';
}){
  const standby=state.enabled&&state.suspended;
  const description=standby
    ? state.addon ? t({ id: "Automix is on standby while repeat is enabled.", message: "Automix is on standby while repeat is enabled." }) : t`Automix is on standby while shuffle or repeat is enabled.`
    : state.addon
      ? state.soundtrack
        ? t`Soundtrack picks join Up Next. Audio stays on Eclipse.`
        : state.relatedMetadata
        ? t({ id: "Related songs join Up Next. Audio stays on Eclipse.", message: "Related songs join Up Next. Audio stays on Eclipse." })
        : t({ id: "More from this artist joins Up next. Audio stays on Eclipse.", message: "More from this artist joins Up next. Audio stays on Eclipse." })
      : t`Continue with radio after the queue ends.`;
  const [on,off,waiting]=[t`On`,t`Off`,t`Standby`];
  const status=standby?waiting:state.enabled?on:off;
  const reserve=[on,off,waiting].reduce((longest,label)=>label.length>longest.length?label:longest);
  const toggle=<button type="button" className={variant==='header'?'oto-reference-automix':variant==='hero'?'oto-discover-secondary oto-discover-automix':'tsugi-read-action oto-automix-toggle'}
    data-surface-finish={variant==='hero'?'glass-pill':undefined}
    data-no-liquid-glass={variant==='header'||undefined}
    data-automix-state={standby?'standby':state.enabled?'on':'off'}
    aria-pressed={state.enabled} aria-label={t`Automix`} aria-description={description} title={description}
    onClick={()=>state.onChange(!state.enabled)}><span className="oto-automix-caption"><Trans>Automix</Trans><span className="oto-automix-state" aria-hidden="true"> · <MorphingText text={status} reserve={variant==='hero'?undefined:reserve}/></span></span></button>;
  if(variant==='header'||variant==='hero')return toggle;
  if(variant==='description')return <small className="text-[--tsugi-muted]">{description}</small>;
  return <div className="flex flex-wrap items-center gap-2">
    {toggle}<small className="text-[--tsugi-muted]">{description}</small>
  </div>;
}
