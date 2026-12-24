// Adapted from Magic UI Dither's waves field and Bayer thresholds (MIT).
import { useEffect, useRef } from 'react';

const bayer = Array.from({ length: 64 }, (_, index) => {
  let x = index % 8, y = index >> 3, value = 0;
  for (const weight of [16, 4, 1]) {
    value += weight * (((x & 1) * 2 + (y & 1) * 3) % 4);
    x >>= 1;
    y >>= 1;
  }
  return (value + .5) / 64;
});

export function Dither({ active, processing }: { active: boolean; processing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    const field = canvas?.parentElement;
    if (!active || !canvas || !ctx || !field) return;
    let visible = false, frame = 0, start = 0, last = -Infinity;
    const media = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
    let color = '';

    function draw(time: number) {
      if (!canvas || !ctx) return;
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = color;
      for (let y = 0; y < height; y++) {
        const v = y / height;
        for (let x = 0; x < width; x++) {
          const u = x / width;
          const fade = Math.max(0, 1 - Math.hypot((u - .5) * 2, (v - .66) * 1.8)) ** 1.7;
          const warp = .36 * Math.sin(u * 5 + v * 3);
          const swell = .5 + .5 * Math.sin(u * 14 + v * 6 + warp - time * 2.4);
          const light = (swell ** 4 * (.5 + .5 * v) + .09) * fade;
          if (light >= bayer[(y % 8) * 8 + x % 8]) ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    function tick(now: number) {
      if (!start) start = now;
      const time = Math.min(1.25, (now - start) / 1000);
      if (now - last >= 62 || time === 1.25) { draw(time); last = now; }
      frame = time < 1.25 ? requestAnimationFrame(tick) : 0;
    }

    function sync() {
      if (!canvas || !field) return;
      cancelAnimationFrame(frame);
      frame = 0;
      const show = visible && !document.hidden && media.matches;
      field.toggleAttribute('data-tint-running', show && !processing);
      if (!show) return;
      const width = Math.min(160, Math.round(canvas.clientWidth / 3));
      const height = Math.min(76, Math.round(canvas.clientHeight / 3));
      if (!width || !height) return;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      color = getComputedStyle(canvas).color;
      draw(start && processing ? Math.min(1.25, (performance.now() - start) / 1000) : 0);
      // A static alpha mask lets CSS move the color without redrawing the particles.
      if (!processing) {
        field.style.setProperty('--taste-dither-mask', `url("${canvas.toDataURL()}")`);
        field.setAttribute('data-tint-ready', '');
      }
      if (processing && (!start || performance.now() - start < 1250)) frame = requestAnimationFrame(tick);
    }

    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    const resize = new ResizeObserver(sync);
    observer.observe(canvas);
    resize.observe(canvas);
    media.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(frame);
      field.removeAttribute('data-tint-running');
      field.removeAttribute('data-tint-ready');
      field.style.removeProperty('--taste-dither-mask');
      observer.disconnect();
      resize.disconnect();
      media.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active, processing]);

  return <span className="tsugi-taste-dither" data-processing={processing||undefined} aria-hidden="true"><canvas ref={ref} data-taste-dither/></span>;
}
