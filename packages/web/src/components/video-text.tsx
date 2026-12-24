// Adapted from Magic UI Video Text (MIT). See public/licenses/magic-ui.txt.
import { useLingui } from '@lingui/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { paintTextMask } from './video-text-mask';
import './video-text.css';

export function VideoText({ scene, still = false, children }: {
  scene: 'welcome' | 'streaming';
  still?: boolean;
  children: ReactNode;
}) {
  const { i18n: { locale } } = useLingui();
  const title = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = layer.current, text = title.current, baseline = marker.current;
    if (still || !video?.parentElement || !text || !baseline) return;
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
    let visible = false, live = true;
    const sync = () => {
      if (!live || !visible || !motion.matches || document.hidden || !video.style.maskImage) {
        video.pause();
        delete video.dataset.playing;
        return;
      }
      if (video.ended || video.error) return;
      if (!video.hasAttribute('src')) video.src = '/design/title-motion/' + scene + '.webm';
      if (video.paused) void video.play().catch(() => { delete video.dataset.playing; });
    };
    const prepare = () => {
      if (live && visible && motion.matches && !document.hidden && !video.ended) paintTextMask(text, baseline, video);
      sync();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .6;
      prepare();
    }, { threshold: .6 });
    const resize = new ResizeObserver(prepare);
    observer.observe(text);
    resize.observe(text);
    void document.fonts.ready.then(prepare);
    motion.addEventListener('change', prepare);
    document.addEventListener('visibilitychange', sync);
    return () => {
      live = false;
      observer.disconnect();
      resize.disconnect();
      motion.removeEventListener('change', prepare);
      document.removeEventListener('visibilitychange', sync);
      video.pause();
      delete video.dataset.playing;
    };
  }, [scene, still, locale]);

  return <span className="tsugi-video-text">
    <span ref={title} className="tsugi-video-text-copy">{children}<span ref={marker} className="tsugi-video-text-baseline" aria-hidden="true"/></span>
    {!still && <video ref={layer} className="tsugi-video-text-film" aria-hidden="true" muted playsInline preload="none"
      onPlaying={event=>{event.currentTarget.dataset.playing = '';}}
      onEnded={event=>{delete event.currentTarget.dataset.playing;}}
      onError={event=>{delete event.currentTarget.dataset.playing;}}/>}
  </span>;
}
