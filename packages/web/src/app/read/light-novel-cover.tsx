import { useEffect, useRef, useState } from 'react';
import type { HeroCover } from './series-backdrop';
import { BrushBook } from '@/components/tsugi-icons';
import { cachedNovelCover, fetchSavedNovelCover } from './light-novel-catalogue';

export function NovelCover({ id, cover, local, onHeroCover }: { id?: number; cover?: string; local?: Blob;onHeroCover?(cover:HeroCover|null|undefined):void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [bookUrl, setBookUrl] = useState('');
  const [fetched, setFetched] = useState<{ id: number; src: string }>();
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const known = cover ?? (id ? cachedNovelCover(id) : undefined);
  const source = [bookUrl, known ?? (fetched?.id === id ? fetched?.src : undefined)]
    .find(url => url && !failed.has(url));
  useEffect(() => {
    if (!local) { setBookUrl(''); return; }
    const url = URL.createObjectURL(local);
    setBookUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [local]);
  useEffect(() => {
    if (!id || known || local || !ref.current) return;
    let active = true;
    const target = ref.current;
    const observer = new IntersectionObserver(rows => {
      if (!rows.some(row => row.isIntersecting)) return;
      observer.disconnect();
      void fetchSavedNovelCover(id).then(src => { if (active && src) setFetched({ id, src }); });
    });
    observer.observe(target);
    return () => { active = false; observer.disconnect(); };
  }, [id, known, local]);
  return <span aria-hidden="true" ref={ref} className="tsugi-novel-cover">
    <BrushBook aria-hidden/>
    {source && <img src={source} loading="lazy" decoding="async" referrerPolicy="no-referrer" alt=""
      onLoad={({currentTarget})=>onHeroCover?.(currentTarget.naturalWidth>1&&currentTarget.naturalHeight>1?{url:source,kind:'cover',provider:'catalogue'}:null)}
      onError={()=>{setFailed(current=>new Set([...current,source]));onHeroCover?.(null);}}/>}
  </span>;
}
