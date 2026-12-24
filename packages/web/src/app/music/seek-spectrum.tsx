import React from 'react';

// Artwork, not a decoded waveform: use fixed envelopes so the same track
// position never jumps when live meter input changes or is unavailable.
const peaks = [[.09,1,.015],[.16,.85,.013],[.26,1,.016],[.38,.95,.02],[.49,1,.017],[.583,.92,.013],[.73,.65,.013],[.78,.57,.011],[.875,.68,.014],[.945,.61,.017]];

const Bars = React.memo(function Bars({width}: {width:number}) {
  const count=Math.max(16,Math.min(192,Math.round(width/8.3)));
  const pitch=1000/count;
  const weight=pitch*.42;
  return Array.from({length:count},(_,i)=>{
    const x=(i+.5)/count;
    const crest=Math.max(...peaks.map(([center,amount,spread])=>amount*Math.exp(-.5*((x-center)/spread)**2)));
    const micro=.79+.21*Math.sin(i*1.73+.8)**2;
    const height=5+39*crest*micro+(1-crest)*7*Math.sin(i*.65)**4;
    return <rect key={i} x={x*1000-weight/2} y={23-height/2} width={weight} height={height} rx={weight/2} ry={3.5}/>;
  });
});

export function KineticInk({id,svgRef,width,progress,available}:{
  id:string;svgRef:React.Ref<SVGSVGElement>;width:number;progress:number;available:boolean;
}) {
  const pathEnd=progress*1000;
  const gradient=id+'-kinetic-spectrum';
  const played=id+'-kinetic-played';
  const unplayed=id+'-kinetic-unplayed';
  return <>
    <svg ref={svgRef} viewBox="0 0 1000 46" preserveAspectRatio="none" focusable="false">
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={0} x2={Math.max(1,pathEnd)} y1={0} y2={0}>
          <stop offset={0} stopColor="var(--seek-spectrum-start)"/>
          <stop offset=".52" stopColor="var(--seek-spectrum-mid)"/>
          <stop offset={1} stopColor="var(--seek-spectrum-end)"/>
        </linearGradient>
        <clipPath id={played}><rect width={pathEnd} height={46}/></clipPath>
        <clipPath id={unplayed}><rect x={pathEnd} width={1000-pathEnd} height={46}/></clipPath>
      </defs>
      <g clipPath={`url(#${unplayed})`}><g className="tsugi-kinetic-rest"><Bars width={width}/></g></g>
      <g clipPath={`url(#${played})`}><g className="tsugi-kinetic-played" fill={`url(#${gradient})`}><Bars width={width}/></g></g>
    </svg>
    {available&&<i className="tsugi-kinetic-head"/>}
  </>;
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- SVG path geometry, not visible text.
const ridge = 'M0 26 C30 26 63 18 105 19 S145 24 198 16 S251 10 301 17 S344 24 410 8 S471 2 521 13 S567 20 611 9 S669 5 720 15 S757 17 797 14 S854 25 909 25 Q962 26 1000 26';

export function HeatmapInk({id,elapsed,available}:{id:string;elapsed:string;available:boolean}) {
  const gradient=id+'-heatmap-spectrum';
  return <>
    <svg className="tsugi-heatmap-ridge" viewBox="0 0 1000 26" preserveAspectRatio="none" focusable="false">
      <defs>
        <linearGradient id={gradient} x1={0} x2={1} y1={0} y2={0}>
          <stop offset={0} stopColor="var(--seek-spectrum-start)" stopOpacity={.11}/>
          <stop offset=".42" stopColor="var(--seek-spectrum-end)" stopOpacity={.7}/>
          <stop offset=".7" stopColor="var(--seek-spectrum-start)" stopOpacity={.62}/>
          <stop offset={1} stopColor="var(--seek-spectrum-mid)" stopOpacity={0}/>
        </linearGradient>
      </defs>
      <path d={ridge+' Z'} fill={`url(#${gradient})`} opacity={.45}/>
      <path d={ridge} stroke={`url(#${gradient})`} strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none"/>
    </svg>
    <div className="tsugi-heatmap-rail"/>
    <div className="tsugi-heatmap-fill"/>
    {available&&<>
      <i className="tsugi-heatmap-head"/>
      <span className="tsugi-heatmap-time">{elapsed}</span>
    </>}
  </>;
}
