import React from 'react';
import { t } from '@lingui/core/macro';
import type { PlayerPalette } from '@/lib/music/player-theme';
import { musicTime, parseSeekColor, seekColorInk, type SeekTheme } from '@/lib/music/player-visuals';
import { HeatmapInk, KineticInk } from './seek-spectrum';
import './seek-themes.css';

type Props = {
  position: number;
  duration: number;
  paused: boolean;
  palette: PlayerPalette;
  theme: SeekTheme;
  color?: string;
  reactive?: boolean;
  seekFeedback?: ReturnType<typeof import('@/components/interaction-motion').useSeekTilt>['range'];
} & ({ preview?: false; onSeek(seconds: number): void } | { preview: true; onSeek?: never });
const trace = (segments: number, fn: (x: number) => number, start = 0, end = 1) =>
  Array.from({length:segments+1},(_,i)=>{
    const x=start+i/segments*(end-start);
    return (i?'L':'M')+(x*1000).toFixed(2)+','+fn(x).toFixed(2);
  }).join(' ');
const ribbon = (amp: (x: number) => number) =>
  trace(150,x=>23-amp(x))+' '+trace(150,x=>23+amp(x),1,0).replace('M','L')+' Z';
const envelope=(x:number)=>5+7*Math.pow(Math.sin(x*5.2*Math.PI+.4),2)+5*Math.pow(Math.sin(x*12*Math.PI+.7),2);
const wave=ribbon(x=>envelope(x)*(.56+.44*Math.pow(Math.sin(x*24*Math.PI),2)));
// The wave stays the same physical size on compact and expanded transports.
// A full extra period at each end lets the clipped stroke travel continuously.
function waveLineShape(width:number){
  const cycles=Math.max(6,Math.round(width/28)), period=1000/cycles;
  // eslint-disable-next-line lingui/no-unlocalized-strings -- SVG path commands, not visible text.
  const path='M'+(-period)+' 23'+(' q'+(period/4)+' -12 '+(period/2)+' 0 t'+(period/2)+' 0').repeat(cycles+2);
  return {path,shift:(-100/cycles)+'%'};
}

function SeekShape({theme,width,active}:{theme:SeekTheme;width:number;active:boolean}){
  if(theme==='pixel'){
    const count=Math.max(14,Math.min(192,Math.floor(width/7))), span=1000/count;
    return Array.from({length:count},(_,i)=>{
      const x=(i+.5)/count;
      const envelope=.18+.82*Math.pow(Math.sin(Math.PI*x),1.25);
      const peaks=.25+.75*Math.abs(Math.sin(i*.61+.6)*Math.cos(i*.23-.4));
      const cells=1+2*Math.round(4*envelope*peaks), cellHeight=3.2, pitch=4.4;
      return Array.from({length:cells},(_,j)=>
        <rect key={i+':'+j} x={(i+.14)*span} y={23+(j-(cells-1)/2)*pitch-cellHeight/2}
          width={span*.72} height={cellHeight} rx={.55} fill="currentColor"/>);
    });
  }
  if(theme==='dots'){
    const count=Math.max(15,Math.floor(width/9)),r=active?2.45:2.05;
    return Array.from({length:count},(_,i)=><ellipse key={i} cx={(i+.5)*1000/count} cy={23} rx={r*1000/width} ry={r} fill="currentColor" />);
  }
  if(theme==='wave')return <path d={wave} fill="currentColor" opacity={active ? .92 : .6}/>;
  if(theme==='wave-line'&&active){
    const {path,shift}=waveLineShape(width);
    return <g className="tsugi-seek-wave-line-amplitude">
      <path className="tsugi-seek-wave-line-phase" d={path} fill="none" stroke="currentColor"
        style={{'--seek-wave-shift':shift} as React.CSSProperties}
        strokeWidth={1.8} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
    </g>;
  }
  return <path d="M0 23 H1000" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke"/>;
}
const MemoShape=React.memo(SeekShape);

/** One continuous native range on every built-in layout. Themes are paint
 * only; the playhead, focus, keyboard, and seek request never use the sampler. */
export function DotSeeker({position,duration,paused,palette,onSeek,theme,color,reactive=false,preview=false,seekFeedback}:Props){
  const available=Number.isFinite(duration)&&duration>0;
  const max=available?duration:1;
  const value=available&&Number.isFinite(position)?Math.min(max,Math.max(0,position)):0;
  const progress=value/max;
  const waveLine=theme==='wave-line';
  const kinetic=theme==='kinetic-soundwave';
  const custom = parseSeekColor(color);
  const accent = custom ?? palette.accent;
  const surfaceTheme = theme === 'ferric' || theme === 'glass' || theme === 'splice' || theme === 'frosted';
  const elapsed = musicTime(value);
  const total = musicTime(duration);
  const handleWidth = `max(39px, calc(${elapsed.length}ch + 9px))`;
  const id=React.useId(), svg=React.useRef<SVGSVGElement>(null);
  const [width,setWidth]=React.useState(700);
  const waveEnd=Math.max(.01,progress*1000), waveJoin=Math.max(0,waveEnd-10*1000/width);
  React.useLayoutEffect(()=>{
    if(!kinetic&&theme!=='pixel'&&theme!=='dots'&&theme!=='wave-line')return;
    const node=svg.current;
    if(!node)return;
    const sync=(next:number)=>{if(next>0)setWidth(Math.max(60,Math.min(4096,Math.round(next))));};
    sync(node.getBoundingClientRect().width);
    const observer=new ResizeObserver(([entry])=>sync(entry.contentRect.width));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[theme,kinetic]);
  return <div className="tsugi-theme-seeker" data-seek-motion={reactive?'on':'off'} data-seek-style={theme}
      data-seek-preview={preview || undefined} aria-hidden={preview || undefined}
      data-seek-color={custom ? 'custom' : undefined} data-playing={!paused&&available?'true':'false'} style={{'--seek-progress':progress*100+'%','--seek-accent':accent,'--seek-label-ink':custom ? seekColorInk(custom) : undefined,'--seek-handle-width':handleWidth,'--seek-elapsed-chars':elapsed.length,'--seek-muted':palette.muted,'--seek-ink':palette.foreground,'--seek-base':palette.surface} as React.CSSProperties}>
    <div className="tsugi-theme-seek-ink" aria-hidden="true">
      {kinetic ? <KineticInk id={id} svgRef={svg} width={width} progress={progress} available={available}/>
      : theme === 'heatmap-energy-ribbon' ? <HeatmapInk id={id} elapsed={elapsed} available={available}/>
      : surfaceTheme ? <>
        <div className="tsugi-seek-material-rail" />
        <div className="tsugi-seek-material-fill" />
        {available && <span className="tsugi-seek-material-head">
          {(theme === 'splice' || theme === 'frosted') && elapsed}
        </span>}
      </> : theme === 'regular' ? <>
        <div className="tsugi-seek-regular-line tsugi-theme-seek-base" />
        <div className="tsugi-seek-regular-line tsugi-theme-seek-played" />
        {available && <i className="tsugi-theme-seek-thumb" />}
      </> : <>
        <svg ref={svg} viewBox="0 0 1000 46" preserveAspectRatio="none" focusable="false">
          <defs>
            <clipPath id={id+'-played'}><rect width={progress*1000} height="46"/></clipPath>
            {waveLine&&<>
              <clipPath id={id+'-unplayed'}><rect x={progress*1000} width={(1-progress)*1000} height="46"/></clipPath>
              {/* Crossfade just the last 10 px into a straight join. The mask
                  stays at the real playhead while the wave moves underneath. */}
              <linearGradient id={id+'-wave-end'} gradientUnits="userSpaceOnUse" x1={waveJoin} x2={waveEnd} y1={0} y2={0}>
                <stop offset={0} stopColor="white"/><stop offset={1} stopColor="white" stopOpacity={0}/>
              </linearGradient>
              <mask id={id+'-wave-mask'} maskUnits="userSpaceOnUse" x={0} y={0} width={1000} height={46}>
                <rect width={1000} height={46} fill={'url(#'+id+'-wave-end)'}/>
              </mask>
              <linearGradient id={id+'-wave-join'} gradientUnits="userSpaceOnUse" x1={waveJoin} x2={waveEnd} y1={0} y2={0}>
                <stop offset={0} stopColor="var(--seek-accent)" stopOpacity={0}/><stop offset={1} stopColor="var(--seek-accent)"/>
              </linearGradient>
            </>}
          </defs>
          <g className="tsugi-theme-seek-base" clipPath={waveLine?'url(#'+id+'-unplayed)':undefined}><MemoShape theme={theme} width={width} active={false}/></g>
          <g clipPath={'url(#'+id+'-played)'}><g className="tsugi-theme-seek-played">{waveLine?<>
            <path className="tsugi-seek-wave-line-rest" d="M0 23 H1000" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke"/>
            <g className="tsugi-seek-wave-line-moving" mask={'url(#'+id+'-wave-mask)'}><MemoShape theme={theme} width={width} active/></g>
            <path className="tsugi-seek-wave-line-moving" d="M0 23 H1000" stroke={'url(#'+id+'-wave-join)'} strokeWidth={1.8} vectorEffect="non-scaling-stroke"/>
          </>:<MemoShape theme={theme} width={width} active/>}</g></g>
        </svg>
        {available&&<i className="tsugi-theme-seek-thumb"/>}
      </>}
    </div>
    {!preview && <input type="range" {...seekFeedback} min={0} max={max} step={0.1} value={value}
      disabled={!available} onChange={event=>onSeek?.(Number(event.target.value))}
      aria-label={t`Seek position`}
      aria-valuetext={available ? t`${elapsed} of ${total}` : undefined} />}
  </div>;
}
