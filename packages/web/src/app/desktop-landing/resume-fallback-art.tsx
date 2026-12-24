import { useState } from 'react';
import musicScene from '@/assets/design/resume/up-next-music-scene.webp';
import bookScene from '@/assets/design/resume/up-next-book-scene.webp';
import novelScene from '@/assets/design/resume/up-next-novel-scene.webp';
import mangaScene from '@/assets/design/resume/up-next-manga-scene.webp';
import { TsugiIcon } from '@/components/tsugi-icons';
import type { ResumeTarget } from '@/lib/up-next';

const illustrations: Partial<Record<ResumeTarget['kind'], string>> = {
  music: musicScene,
  book: bookScene,
  novel: novelScene,
  manga: mangaScene,
};

/** The shared thumbnail fallback. Real covers and hero art are handled upstream. */
export function ResumeFallbackArt({kind}:{kind:ResumeTarget['kind']}) {
  const [unavailable, setUnavailable] = useState<string>();
  const art = illustrations[kind];
  if (art && unavailable !== art) {
    return <img src={art} alt="" decoding="async" loading="lazy"
      data-ui="resume-fallback-art" data-kind={kind} onError={() => setUnavailable(art)}/>;
  }
  return <TsugiIcon name={kind==='watch'?'video':kind==='music'?'music':'book'}
    data-ui="resume-fallback-icon" data-kind={kind} aria-hidden="true"/>;
}
