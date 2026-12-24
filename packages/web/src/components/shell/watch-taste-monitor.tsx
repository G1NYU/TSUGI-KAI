import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiPower } from 'react-icons/fi';
import { TasteMatrix } from './watch-taste-matrix';

// Port of the supplied CRT-9000 / PHOSPHOR monitor. The casing and glass
// effects are local; content, avatar and search remain TSUGI's actual controls.
const hardwareMark = 'TSUGI';
const hardwareModel = 'CRT-9000';
const hardwareType = 'PHOSPHOR';
const brightnessLevels = [.75, .9, 1, 1.15, 1.3] as const;
const contrastLevels = [.9, 1.05, 1.2, 1.35] as const;

function TasteMonitorClock({active}:{active:boolean}) {
  const [stamp,setStamp]=useState(()=>new Date().toISOString());
  useEffect(()=>{
    if(!active)return;
    const update=()=>{if(!document.hidden)setStamp(new Date().toISOString());};
    update();const tick=window.setInterval(update,1000);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(tick);document.removeEventListener('visibilitychange',update);};
  },[active]);
  return <time dateTime={stamp}>{stamp.slice(11,19)} UTC</time>;
}

export function TasteMonitor({ output, avatar, prompt, settings, active, matrix, telemetry, focusPrompt }: {
  output: ReactNode; avatar: (powered: boolean) => ReactNode; prompt: ReactNode;
  settings: ReactNode; active: boolean; matrix:boolean; telemetry: readonly { label:string; count:number|null }[]; focusPrompt:()=>void;
}) {
  const [powered, setPowered] = useState(true);
  const [switched, setSwitched] = useState(false);
  const [brightness, setBrightness] = useState(2);
  const [contrast, setContrast] = useState(1);
  function togglePower() { setSwitched(true); setPowered(value => !value); }
  useEffect(()=>{if(switched&&powered)focusPrompt();},[switched,powered,focusPrompt]);
  const largestCount=Math.max(1,...telemetry.map(metric=>metric.count??0));
  const display = {'--taste-crt-brightness':brightnessLevels[brightness], '--taste-crt-contrast':contrastLevels[contrast]} as CSSProperties;
  return <div className="tsugi-taste-command-deck" data-monitor-active={active||undefined}>
    <section className="tsugi-taste-command" aria-label={t`TSUGI Command`} data-ui="taste-crt-monitor" data-powered={powered}>
      <div className="tsugi-taste-crt-case">
        <div className="tsugi-taste-crt-vents" aria-hidden>{Array.from({length:12},(_,i)=><i key={i}/>)}</div>
        <div className="tsugi-taste-crt-bevel">
          <div className="tsugi-taste-crt-screen" data-ui="taste-crt-screen" data-switched={switched||undefined} style={display} onClick={event=>{
            if(powered&&event.target instanceof HTMLElement&&!event.target.closest('button,input,select,[role=log],[role=status],[tabindex]')&&window.getSelection()?.isCollapsed)focusPrompt();
          }}>
            <TasteMatrix active={active&&powered&&matrix}/>
            <div className="tsugi-taste-crt-content" inert={!powered} aria-hidden={!powered||undefined}>
              <div className="tsugi-taste-crt-top"><b>{hardwareMark} // <Trans>Taste</Trans></b><TasteMonitorClock active={active&&powered}/></div>
              <div className="tsugi-taste-crt-workspace">
                <div className="tsugi-taste-crt-output">{output}</div>
                <div className="tsugi-taste-crt-avatar">{avatar(powered)}
                  <div className="tsugi-taste-crt-telemetry" aria-label={t`Activity this week`}>
                    <small><Trans>This week</Trans></small>
                    {telemetry.map(metric=><div key={metric.label}><span>{metric.label}</span><i aria-hidden><b style={{width:`${(metric.count??0)/largestCount*100}%`}}/></i><span>{metric.count??'–'}</span></div>)}
                  </div>
                </div>
              </div>
              {prompt}
            </div>
            <div className="tsugi-taste-crt-sweep" aria-hidden/>
            <div className="tsugi-taste-crt-scanlines" aria-hidden/>
            <div className="tsugi-taste-crt-vignette" aria-hidden/>
          </div>
        </div>
        <div className="tsugi-taste-crt-controls">
          <span className="tsugi-taste-crt-brand">{hardwareModel} // <b>{hardwareType}</b></span>
          <div className="tsugi-taste-crt-dials">
            <div><span aria-hidden="true">BRT</span><button type="button" className="tsugi-taste-crt-dial" aria-label={t`Adjust monitor brightness`} aria-description={String(Math.round(brightnessLevels[brightness]*100))+'%'} style={{'--crt-dial-angle':`${(brightness-2)*32}deg`} as CSSProperties} onClick={()=>setBrightness(value=>(value+1)%brightnessLevels.length)}/></div>
            <div><span aria-hidden="true">CNT</span><button type="button" className="tsugi-taste-crt-dial" aria-label={t`Adjust monitor contrast`} aria-description={String(Math.round(contrastLevels[contrast]*100))+'%'} style={{'--crt-dial-angle':`${(contrast-1)*36}deg`} as CSSProperties} onClick={()=>setContrast(value=>(value+1)%contrastLevels.length)}/></div>
          </div>
          <div className="tsugi-taste-crt-power"><i aria-hidden/><button type="button" className="tsugi-taste-crt-power-button" aria-label={t`Monitor power`} aria-pressed={powered} onClick={togglePower}><FiPower aria-hidden/></button></div>
          <header className="tsugi-taste-command-head">{settings}</header>
        </div>
      </div>
    </section>
  </div>;
}
