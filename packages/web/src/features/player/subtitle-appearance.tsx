import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Select } from '@aiostreams/ui/select';
import { Slider } from '@aiostreams/ui/slider';
import { Switch } from '@aiostreams/ui/switch';
import { ColorInput } from '@aiostreams/ui/color-input';
import { currentHost } from '@/lib/hosts';
import { settings, useSetting, SUBTITLE_POSITION_MIN, SUBTITLE_POSITION_MAX, type SubtitleStyle, type SubtitleFont } from '@/lib/settings';
import { subtitleCss, subtitleLine, subtitleScale, outlineThickness } from '@/lib/subtitles/style';
import { DEFAULT_SUBTITLE_STYLE, subtitlePresets, readSubtitlePresets } from '@/lib/subtitles/studio';
import { SettingsCard, SettingsSearch } from '@/app/settings/_components/settings-card';
import { loadSubtitleFont, supportsSubtitleFontFiles } from '@/lib/hosts/shell/subtitle-fonts';
import { SubtitleFontPicker } from './subtitle-font-picker';
import './subtitle-studio.css';

const fonts=()=>[
  {value:'default',label:t`Default`},{value:'sans-serif',label:t`Sans serif`},
  {value:'serif',label:t`Serif`},{value:'monospace',label:t`Monospace`},
  {value:'serif-monospace',label:t`Typewriter`},{value:'casual',label:t`Casual`},{value:'cursive',label:t`Cursive`},
];
const presetLabels=()=>({cinema:t`Cinema`,clean:t`Clean`,contrast:t`High contrast`,anime:t`Anime`});
export function SubtitlePreview({style,text}:{style:SubtitleStyle;text?:string}){
  const [loaded,setLoaded]=React.useState('');
  const id=style.fontFileId, family=style.fontFileFamily;
  React.useEffect(()=>{
    if(!id||!family||!supportsSubtitleFontFiles())return;
    let active=true;
    let attached:FontFace|undefined;
    void loadSubtitleFont(id).then(async font=>{
      if(!active||font.family!==family)return;
      // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS font registration alias
      const preview=new FontFace('TsugiUploadedSubtitle-'+id,font.bytes);
      await preview.load();
      if(!active)return;
      document.fonts.add(preview);
      attached=preview;
      setLoaded(id);
    }).catch(()=>{});
    return ()=>{
      active=false;
      if(attached)document.fonts.delete(attached);
      setLoaded('');
    };
  },[id,family]);
  return <div className="tsugi-subtitle-preview" data-ui="subtitle-preview">
    <img src="/design/watch/watch-movies.webp" alt="" aria-hidden="true"/>
    <div className="tsugi-subtitle-preview-caption" style={{...subtitleCss(style),...(id&&loaded===id?{fontFamily:'TsugiUploadedSubtitle-'+id+', sans-serif'}:{}),fontSize: 'clamp(12px, '+(subtitleScale(style)*2.5)+'cqw, 34px)',bottom:(100-subtitleLine(style))+'%',maxWidth:(100-(style.horizontalMargin??19)/6.4)+'%'}}>{text??t`This is how your subtitles will look.`}</div>
  </div>;
}

export function SubtitleAppearance(){
  const [style,setStyle]=useSetting(settings.subtitle.style);
  const [rawPresets,setPresets]=useSetting(settings.subtitle.customPresets);
  const [name,setName]=React.useState('');
  const [advanced,setAdvanced]=React.useState(false);
  const words=React.useContext(SettingsSearch);
  const sizePercent=Math.round(subtitleScale(style)*100),outlineValue=outlineThickness(style).toFixed(2);
  const shadowOpacity=style.shadowOpacity??100,shadowOffset=style.shadowOffset??3,letterSpacing=style.letterSpacing??0,lineSpacing=style.lineSpacing??0,margin=style.horizontalMargin??19;
  const presetInputId=React.useId();
  const {position,backgroundOpacity}=style;
  const desktop=currentHost().name==='desktop';
  const custom=readSubtitlePresets(rawPresets);
  const labels=presetLabels();
  function write<K extends keyof SubtitleStyle>(key:K,value:SubtitleStyle[K]){
    setStyle({...style,[key]:value});
  }
  const save=()=>{
    const clean=name.trim().slice(0,50);
    if(!clean)return;
    const next=[...custom.filter(p=>p.name!==clean),{name:clean,style:{...style,fontFileId:undefined,fontFileFamily:undefined}}].slice(-20);
    setPresets(JSON.stringify(next));setName('');
  };
  return <div className="tsugi-subtitle-appearance" data-ui="subtitle-appearance">
    <div className="tsugi-subtitle-preview-column" hidden={words.length>0}>
      <div className="tsugi-subtitle-section-kicker"><Trans>Live preview</Trans></div>
      <SubtitlePreview style={style}/>
      <div className="tsugi-subtitle-presets">
        {(Object.keys(subtitlePresets) as (keyof typeof subtitlePresets)[]).map(id=><button type="button" className="tsugi-subtitle-preset" key={id} onClick={()=>setStyle({...subtitlePresets[id],overrideStyled:style.overrideStyled})}>
          <span style={{...subtitleCss(subtitlePresets[id]),fontSize:24}} aria-hidden="true">{t`Aa`}</span>
          <span>{labels[id]}</span>
        </button>)}
      </div>
      <div className="tsugi-subtitle-preset-save">
        <label htmlFor={presetInputId}><Trans>Custom preset</Trans></label>
        <div className="tsugi-subtitle-inline"><input id={presetInputId} value={name} onChange={e=>setName(e.target.value)} maxLength={50} placeholder={t`Preset name`}/><button type="button" disabled={!name.trim()} onClick={save}><Trans>Save</Trans></button></div>
        {custom.map(p=>{const presetName=p.name;return <div key={p.name} className="tsugi-subtitle-inline"><button type="button" onClick={()=>setStyle(p.style)}>{p.name}</button><button type="button" aria-label={t`Delete preset ${presetName}`} onClick={()=>setPresets(JSON.stringify(custom.filter(v=>v.name!==p.name)))}>×</button></div>;})}
      </div>
      <button type="button" className="tsugi-subtitle-text-button" onClick={()=>setStyle({...DEFAULT_SUBTITLE_STYLE})}><Trans>Reset to defaults</Trans></button>
    </div>
    <div className="tsugi-subtitle-controls-column">
      <SettingsCard name="text" title={t`Typography`} holds="profile" plain>
        <Select label={t`Font`} options={fonts()} value={style.font} onValueChange={v=>setStyle({...style,font:v as SubtitleFont,customFont:'',fontFileId:'',fontFileFamily:''})}/>
        {desktop&&<label className="tsugi-subtitle-field"><span><Trans>Installed font name</Trans></span><input aria-label={t`Installed font name`} value={style.customFont??''} placeholder={t`Use selected font`} maxLength={64} onChange={e=>{if(/^[\p{L}\p{N} _.-]*$/u.test(e.target.value))setStyle({...style,customFont:e.target.value,fontFileId:'',fontFileFamily:''});}}/></label>}
        {supportsSubtitleFontFiles()&&<SubtitleFontPicker selected={style.fontFileId}
          onSelect={font=>setStyle({...settings.subtitle.style.read(),fontFileId:font?.id??'',fontFileFamily:font?.family??''})}/>}
        <Slider expressive label={t`Size: ${sizePercent}%`} min={50} max={200} step={5} value={[Math.round(subtitleScale(style)*100)]} onValueChange={([v])=>write('scalePercent',v)}/>
        <Switch side="right" label={t`Bold`} value={style.bold} onValueChange={v=>write('bold',v)}/>
        <ColorInput picker={!currentHost().tv} label={t`Text colour`} value={style.textColor} onValueChange={v=>write('textColor',v)}/>
        <Slider expressive label={t`Vertical position: ${position}%`} min={SUBTITLE_POSITION_MIN} max={SUBTITLE_POSITION_MAX} step={1} value={[style.position]} onValueChange={([v])=>write('position',v)}/>
      </SettingsCard>
      <SettingsCard name="outline-and-shadow" title={t`Outline and shadow`} holds="profile" plain>
        {desktop?<Slider expressive label={t`Outline: ${outlineValue}`} min={0} max={6} step={0.25} value={[outlineThickness(style)]} onValueChange={([v])=>write('outlineThickness',v)}/>:<Select label={t`Outline width`} options={[{value:'none',label:t`None`},{value:'thin',label:t`Thin`},{value:'normal',label:t`Normal`},{value:'thick',label:t`Thick`}]} value={style.outline} onValueChange={v=>setStyle({...style,outline:v as SubtitleStyle['outline'],outlineThickness:-1})}/>}
        <ColorInput picker={!currentHost().tv} label={t`Outline colour`} value={style.outlineColor} onValueChange={v=>write('outlineColor',v)}/>
        <Switch side="right" label={t`Shadow`} value={style.shadow} onValueChange={v=>write('shadow',v)}/>
        {desktop&&style.shadow&&<><ColorInput picker={!currentHost().tv} label={t`Shadow colour`} value={style.shadowColor??style.outlineColor} onValueChange={v=>write('shadowColor',v)}/><Slider expressive label={t`Shadow opacity: ${shadowOpacity}%`} min={0} max={100} step={5} value={[style.shadowOpacity??100]} onValueChange={([v])=>write('shadowOpacity',v)}/><Slider expressive label={t`Shadow offset: ${shadowOffset}`} min={0} max={10} step={0.5} value={[style.shadowOffset??3]} onValueChange={([v])=>write('shadowOffset',v)}/></>}
      </SettingsCard>
      <SettingsCard name="background" title={t`Background`} holds="profile" plain>
        <ColorInput picker={!currentHost().tv} label={t`Background colour`} value={style.backgroundColor} onValueChange={v=>write('backgroundColor',v)}/>
        <Slider expressive label={t`Opacity: ${backgroundOpacity}%`} min={0} max={100} step={5} value={[style.backgroundOpacity]} onValueChange={([v])=>write('backgroundOpacity',v)}/>
      </SettingsCard>
      {desktop&&<SettingsCard name="spacing" title={t`Advanced`} holds="profile" plain>
        <button type="button" className="tsugi-subtitle-text-button" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{advanced?t`Hide spacing controls`:t`Show spacing controls`}</button>
        {(advanced||words.length>0)&&<><Slider expressive label={t`Letter spacing: ${letterSpacing}`} min={-2} max={8} step={0.5} value={[style.letterSpacing??0]} onValueChange={([v])=>write('letterSpacing',v)}/><Slider expressive label={t`Line spacing: ${lineSpacing}`} min={0} max={16} step={1} value={[style.lineSpacing??0]} onValueChange={([v])=>write('lineSpacing',v)}/><Slider expressive label={t`Horizontal margin: ${margin}`} min={0} max={160} step={1} value={[style.horizontalMargin??19]} onValueChange={([v])=>write('horizontalMargin',v)}/></>}
        <Switch side="right" label={t`Apply to styled subtitles too`} help={t`Anime and other styled subtitles normally keep their original design. Bitmap subtitles retain their original appearance.`} value={style.overrideStyled} onValueChange={v=>write('overrideStyled',v)}/>
      </SettingsCard>}
    </div>
  </div>;
}
