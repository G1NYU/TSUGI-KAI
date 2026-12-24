/** Format identifiers, not device or playback certification.
 * Dolby and DTS paths: Simple Icons (CC0), icons/dolby.svg blob
 * d45ffa28fa8ac297a12b53d897035d30660ae7b8 and icons/dts.svg blob
 * 67112ed96dda382a104443f141ef1110c028fb20. Trademarks belong to their owners.
 * All other technical symbols below are original TSUGI glyphs. */
export function audioBadgeTone(label: string) {
  if (label.startsWith('Dolby ')) return 'dolby';
  if (label === 'DTS') return 'dts';
  if (label === 'Hi-Res') return 'resolution';
  if (['Lossless','FLAC','ALAC','PCM','WAV','AIFF','DSD'].includes(label)) return 'lossless';
  return 'codec';
}
export function AudioBadgeMark({label}: {label:string}) {
  if (label.startsWith('Dolby ')) return <svg aria-hidden="true" data-mark="dolby" viewBox="0 0 24 24" fill="currentColor"><path d="M0 3.564v16.872h2.488c4.648 0 8.438-3.788 8.438-8.436s-3.79-8.436-8.438-8.436H0zm21.512 0c-4.648 0-8.438 3.788-8.438 8.436s3.79 8.436 8.438 8.436H24V3.564h-2.488z"/></svg>;
  if (label === 'DTS') return <svg aria-hidden="true" data-mark="dts" viewBox="0 0 24 24" fill="currentColor"><path d="m23.556 14.346-1.194-1.173a.841.841 0 0 1 .604-1.445h.59a.346.346 0 0 0 .349-.343v-.636H18.97a1.492 1.492 0 0 0-1.507 1.477v.003c0 .396.16.775.444 1.05l1.201 1.18a.841.841 0 0 1-.604 1.446h-1.849a1.306 1.306 0 0 1-1.317-1.294v-2.876h1.135a.346.346 0 0 0 .35-.343v-.636h-1.485V7.587l-3.866 1.66v1.494h-1.87V7.123h-2.87a.986.986 0 0 0-.997.98v2.638H3.67C1.514 10.741 0 11.893 0 13.81c0 1.71 1.776 3.068 3.676 3.068h4.615a1.306 1.306 0 0 0 1.318-1.294v-3.855h1.863v2.503c0 1.423.874 2.646 2.65 2.646h8.371A1.492 1.492 0 0 0 24 15.4v-.003a1.444 1.444 0 0 0-.444-1.051zM5.729 15.683a.217.217 0 0 1-.219.214h-.13c-1.34 0-1.835-.908-1.85-2.088.015-1.216.525-2.088 1.85-2.088h.349v3.962z"/></svg>;
  const mark = label === 'Hi-Res' ? 'hi-res' : label === 'Lossless' ? 'lossless' : label === 'AAC' ? 'aac' : label === 'Opus' ? 'opus' : label === 'PCM' || label === 'WAV' || label === 'AIFF' ? 'samples' : label === 'FLAC' || label === 'ALAC' || label === 'DSD' ? 'lossless' : 'codec';
  return <svg aria-hidden="true" data-mark={mark} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {mark === 'hi-res' ? <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 15v-4m3 4V8m4 7V6.5m3 8.5v-5"/></> :
      mark === 'aac' ? <><path d="M3 16c3-10 7-10 11-2M7 17c3-7 6-7 10-1m-6 2c2-4 4-4 7-1"/><path d="M20 17h1"/></> :
      mark === 'lossless' ? <><path d="M2 12c3 0 3-7 6-7s3 14 6 14 3-7 8-7"/><path d="M2 12c3 0 3 3 6 3s3-6 6-6 3 3 8 3" opacity=".55"/></> :
      mark === 'opus' ? <><path d="M3 12c3-9 5-9 8 0s5 9 10 0"/><path d="M3 12c3 5 5 5 8 0s5-5 10 0" opacity=".6"/></> :
      mark === 'samples' ? <path d="M3 18h4v-8h4V6h4v11h3V9h3"/> :
      <><path d="M3 12h3l3-7 4 14 3-10 2 3h3"/><path d="M3 21h18" opacity=".35"/></>}
  </svg>;
}
