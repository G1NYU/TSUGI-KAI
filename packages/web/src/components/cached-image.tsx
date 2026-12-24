import React from 'react';
import { CataloguePoster } from './media/catalogue-poster';
import { useSavedSrc } from '@/lib/cache/images';
import { useNear } from '@/hooks/use-in-view';

/** An `<img>` that shows the device's saved copy, and saves what it loads. */
export function CachedImage({
  src,
  loading,
  style,
  ref,
  ...props
}: React.ComponentProps<'img'>) {
  // A lazy image waits until it nears the screen, as the browser would.
  const [view, near] = useNear<HTMLImageElement>('300px', loading !== 'lazy');
  const saved = useSavedSrc(src, near);
  const shown = near ? saved : undefined;
  const refs = React.useCallback(
    (el: HTMLImageElement | null) => {
      view.current = el;
      if (typeof ref === 'function') return ref(el);
      if (ref) ref.current = el;
    },
    [view, ref]
  );
  const image = (
    <img
      {...props}
      ref={refs}
      src={shown}
      // Without a source an image would show its alt text while looking.
      style={shown === undefined ? { ...style, visibility: 'hidden' } : style}
    />
  );
  // Mount the zero-sized surface with its shelf. Attaching it after the lazy
  // image enters view would force a second round of ancestor style checks.
  if (loading !== 'lazy' || typeof src !== 'string' || !src.startsWith('http://tsugi-addon-art.localhost/poster/')) return image;
  return (
    <>
      {image}
      <CataloguePoster key={src} url={shown} source={view} originalVisibility={style?.visibility} alt={props.alt} className={props.className} />
    </>
  );
}
