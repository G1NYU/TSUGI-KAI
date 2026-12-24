import React from 'react';
import { t } from '@lingui/core/macro';
import type { AudioBadge } from '@/lib/music/audio-format';
import { audioBadgeInk, colorPressAccent, stockAudioBadgeAccent, type AudioBadgePack, type AudioBadgeTone } from '@/lib/music/audio-badge-pack';
import { AudioBadgeMark, audioBadgeTone } from './audio-badge-mark';
import './audio-badge-packs.css';

export function AudioBadgeRow({pack,badges,sourceName,quality,ui,lightSurface=false,preview=false}:{
  pack:AudioBadgePack;
  badges?:readonly AudioBadge[];
  sourceName?:string;
  quality?:string;
  ui?:string;
  lightSurface?:boolean;
  preview?:boolean;
}){
  const original=pack.style==='original';
  const providerReported=badges?.some(badge=>badge.origin==='provider');
  return <div className="oto-audio-badges" role={providerReported?'group':undefined}
    aria-label={providerReported?t`Contains provider-reported audio details`:undefined} data-ui={ui} data-audio-badges={preview?undefined:'true'}
    data-audio-pack={pack.id} data-audio-pack-style={original?undefined:pack.style} data-audio-light={lightSurface?'true':undefined}>
    {sourceName && <span className="oto-audio-source">{sourceName}</span>}
    {badges?.length ? <>
      {badges.map(badge=>{
        const tone=audioBadgeTone(badge.label) as AudioBadgeTone;
        const colors=pack.colors[badge.kind==='detail'?'detail':tone];
        const swatch=stockAudioBadgeAccent(pack,badge.label);
        const pressed=pack.style==='color-press'?colorPressAccent(pack,badge.label):undefined;
        const style: React.CSSProperties & Partial<Record<`--${string}`, string>> = original
          ? { '--badge-hue': swatch }
          : { '--c': pressed ?? (swatch?`color-mix(in srgb,${swatch} 44%,#fffdf7)`:colors.accent), '--dark': colors.dark,
            '--light': swatch?`color-mix(in srgb,${swatch} 20%,#fffdf7)`:colors.light,
            '--ink': swatch?`color-mix(in srgb,${swatch} 65%,#0d0f15)`:colors.ink,
            '--badge-hue': pressed ?? swatch ?? colors.accent, '--badge-ink': pressed?audioBadgeInk(pressed):undefined };
        return <span key={badge.label} className={original?undefined:'audio-pack-badge'} style={style} data-kind={badge.kind} data-origin={badge.origin} data-tone={tone}>
          {badge.kind!=='detail'&&(original?<AudioBadgeMark label={badge.label}/>:<span className="audio-pack-mark"><AudioBadgeMark label={badge.label}/></span>)}{badge.label}
        </span>;
      })}
    </>:quality&&quality!==sourceName&&<span>{quality}</span>}
  </div>;
}
