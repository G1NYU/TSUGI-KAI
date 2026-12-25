import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import React from 'react';
import { FiChevronDown, FiCheck, FiSliders } from 'react-icons/fi';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { portablePlayerAccent, isPlayerAccent, type PlayerAccentId } from '@/lib/music/player-theme';
import './appearance-picker.css';

// Avara's shared expanding tray, adapted to the existing settings surfaces.
export function AppearancePickerTray({label,note,fill,children,defaultOpen=true}:{label:string;note:string;fill:string;children:React.ReactNode;defaultOpen?:boolean}) {
  const [open,setOpen]=React.useState(defaultOpen);
  const id=React.useId();
  const trigger=React.useRef<HTMLButtonElement>(null);
  return <div className="tsugi-appearance-tray" data-open={open} onKeyDown={event=>{
    if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}
  }}>
    <button className="tsugi-appearance-tray-trigger" type="button" ref={trigger} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      <span className="tsugi-appearance-preview" aria-hidden style={{background:fill}}/>
      <span className="tsugi-appearance-current"><strong>{label}</strong><small>{note}</small></span>
      <span className="tsugi-appearance-chevron" aria-hidden><FiChevronDown/></span>
    </button>
    <div id={id} className="tsugi-appearance-tray-panel" inert={!open} aria-hidden={!open}>
      <div className="tsugi-appearance-tray-inner">{children}</div>
    </div>
  </div>;
}

type HSV={h:number;s:number;v:number};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function fromHex(hex:string):HSV {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const v=Math.max(r,g,b), d=v-Math.min(r,g,b);
  const h=d===0?0:v===r?60*((g-b)/d%6):v===g?60*((b-r)/d+2):60*((r-g)/d+4);
  return {h:(h+360)%360,s:v?d/v:0,v};
}
function toHex({h,s,v}:HSV):`#${string}` {
  const f=(n:number)=>{const k=(n+h/60)%6;return Math.round((v-v*s*Math.max(0,Math.min(k,4-k,1)))*255).toString(16).padStart(2,'0');};
  return `#${f(5)}${f(3)}${f(1)}`.toUpperCase() as `#${string}`;
}

/** Avara's saturation/brightness area, hue track and typed color field.
 * Draft moves stay local; Apply changes the global palette once. */
export function AccentStudio({value,onApply}:{value:string;onApply:(id:PlayerAccentId)=>void}) {
  const [open,setOpen]=React.useState(false);
  const [color,setColor]=React.useState(()=>fromHex(value));
  const [text,setText]=React.useState(value);
  const [error,setError]=React.useState(false);
  const title=React.useId();
  const trigger=React.useRef<HTMLButtonElement>(null);
  React.useEffect(()=>{setColor(fromHex(value));setText(value);setError(false);},[value]);
  const setDraft=(next:HSV)=>{setColor(next);setText(toHex(next));setError(false);};
  const parse=(input:string)=>{const result=portablePlayerAccent(input.trim());return result&&!isPlayerAccent(result)?result:undefined;};
  const updateText=(input:string)=>{
    setText(input);setError(false);
    const valid=parse(input);if(valid)setColor(fromHex(valid));
  };
  const apply=()=>{const valid=parse(text);if(!valid){setError(true);return;}onApply(valid);};
  const point=(event:React.PointerEvent<HTMLDivElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();setDraft({...color,s:clamp((event.clientX-rect.left)/rect.width),v:clamp(1-(event.clientY-rect.top)/rect.height)});
  };
  return <div className="tsugi-accent-studio" data-open={open} onKeyDown={event=>{if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}}}>
    <button ref={trigger} type="button" className="tsugi-accent-studio-trigger" aria-expanded={open} aria-controls={title} onClick={()=>setOpen(!open)}><FiSliders aria-hidden/><Trans>Custom color</Trans><FiChevronDown aria-hidden/></button>
    <div id={title} className="tsugi-appearance-tray-panel" inert={!open} aria-hidden={!open}>
      <div className="tsugi-appearance-tray-inner tsugi-accent-studio-inner">
        <div className="tsugi-color-area" role="slider" tabIndex={0} aria-label={t`Saturation and brightness`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(color.s*100)} aria-valuetext={`${Math.round(color.s*100)}%, ${Math.round(color.v*100)}%`}
          style={{backgroundColor:`hsl(${color.h} 100% 50%)`}}
          onPointerDown={event=>{if(event.button===0){event.currentTarget.focus();event.currentTarget.setPointerCapture(event.pointerId);point(event);}}}
          onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId))point(event);}}
          onKeyDown={event=>{const step=event.shiftKey?.1:.01;const keys:Record<string,[number,number]>={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};const delta=keys[event.key];if(delta){event.preventDefault();setDraft({...color,s:clamp(color.s+delta[0]),v:clamp(color.v+delta[1])});}}}>
          <span aria-hidden style={{left:`${color.s*100}%`,top:`${(1-color.v)*100}%`,background:toHex(color)}}/>
        </div>
        <label className="tsugi-color-hue"><span><Trans>Hue</Trans></span><NativeSettingsSlider spectrum tooltipLabel={`${Math.round(color.h)}°`} aria-label={t`Hue`} min={0} max={359} step={1} value={Math.round(color.h)} onChange={event=>setDraft({...color,h:Number(event.target.value)})}/></label>
        <div className="tsugi-color-field"><span className="tsugi-color-preview" aria-hidden style={{background:toHex(color)}}/><label><span>HEX</span><input aria-label={t`Color hex code`} value={text} onChange={event=>updateText(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();apply();}}} maxLength={7} spellCheck={false} aria-invalid={error}/></label><button type="button" className="tsugi-color-apply" onClick={apply}><FiCheck aria-hidden/><Trans>Apply</Trans></button></div>
        {error&&<p role="alert"><Trans>Enter a six-digit hex color.</Trans></p>}
      </div>
    </div>
  </div>;
}
