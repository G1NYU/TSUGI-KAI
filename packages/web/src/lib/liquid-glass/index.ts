import { createRefractionMap } from './refraction-map';

const controls = 'button, a[href][role="button"], [role="tab"], [role="switch"], [role="slider"], [role="checkbox"]';
const namespace = 'http://www.w3.org/2000/svg';
const filterId = 'tsugi-liquid-control-refraction';
const disabled = ':disabled, [aria-disabled="true"], [aria-busy="true"], [data-disabled]:not([data-disabled="false"])';
const protectedSurface = '[role="switch"], [data-no-liquid-glass], [role="menu"], [role="listbox"], [role="grid"], iframe, [data-drag-region]';

// At most one refracting control. Reuse its map until the target changes; no
// per-control renderer, DOM snapshots, frame loop, or document-wide observer.
export function installLiquidGlass() {
  const effects = matchMedia('(prefers-reduced-motion: no-preference) and (prefers-reduced-transparency: no-preference) and (forced-colors: none) and (hover: hover) and (pointer: fine)');
  if (!CSS.supports('backdrop-filter', 'url("#tsugi-liquid-control-refraction")')) return;

  let current: HTMLElement | null = null;
  let filter: SVGSVGElement | null = null;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let selected: HTMLElement | null = null;
  let resize: ResizeObserver | null = null;
  const clear = () => {
    clearTimeout(pending);
    selected = null;
    resize?.disconnect();
    resize = null;
    current?.removeAttribute('data-liquid-refracting');
    current = null;
    filter?.remove();
    filter = null;
  };

  function show(target: HTMLElement) {
    if (!target.isConnected || target.matches(disabled) || target.closest('[inert]')) return;
    const w = target.offsetWidth;
    const h = target.offsetHeight;
    if (w < 10 || h < 10 || w > 240 || h > 72) return;
    const style = getComputedStyle(target);
    const corner = style.borderTopLeftRadius;
    const radius = corner.endsWith('%') ? Math.min(w, h) * parseFloat(corner) / 100 : parseFloat(corner) || 0;
    const map = createRefractionMap('rounded', w, h, radius, .17, { width: h, height: h });
    if (!map) return;
    filter = document.createElementNS(namespace, 'svg');
    filter.setAttribute('aria-hidden', 'true');
    filter.setAttribute('class', 'tsugi-liquid-filter');
    const effect = document.createElementNS(namespace, 'filter');
    effect.id = filterId;
    effect.setAttribute('color-interpolation-filters', 'sRGB');
    effect.setAttribute('x', '0');
    effect.setAttribute('y', '0');
    effect.setAttribute('width', '100%');
    effect.setAttribute('height', '100%');
    const image = document.createElementNS(namespace, 'feImage');
    image.setAttribute('href', map.href);
    image.setAttribute('width', String(w));
    image.setAttribute('height', String(h));
    image.setAttribute('result', 'rim');
    const displacement = document.createElementNS(namespace, 'feDisplacementMap');
    displacement.setAttribute('in', 'SourceGraphic');
    displacement.setAttribute('in2', 'rim');
    displacement.setAttribute('scale', String(map.scale));
    displacement.setAttribute('xChannelSelector', 'R');
    displacement.setAttribute('yChannelSelector', 'G');
    effect.append(image, displacement);
    filter.append(effect);
    document.body.append(filter);
    current = target;
    target.setAttribute('data-liquid-refracting', '');
    resize = new ResizeObserver(() => {
      if (target.offsetWidth !== w || target.offsetHeight !== h) clear();
    });
    resize.observe(target);
  }

  const enter = (event: Event) => {
    if (!effects.matches || !(event.target instanceof Element) || document.hidden) return;
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') return;
    const target = event.target.closest<HTMLElement>(controls);
    if (target === selected) return;
    clear();
    if (!target || target.closest(protectedSurface) || target.matches(disabled)) return;
    if (getComputedStyle(target).getPropertyValue('--tsugi-silk-control').trim() === '1') return;
    if (event.type === 'focusin' && !target.matches(':focus-visible')) return;
    selected = target;
    pending = setTimeout(() => show(target), 60);
  };
  const leave = (event: PointerEvent | FocusEvent) => {
    if (event.target instanceof Node && selected?.contains(event.target) &&
        !(event.relatedTarget instanceof Node && selected.contains(event.relatedTarget))) clear();
  };
  document.addEventListener('pointerover', enter, { passive: true });
  document.addEventListener('pointerout', leave, { passive: true });
  document.addEventListener('focusin', enter);
  document.addEventListener('focusout', leave);
  document.addEventListener('scroll', clear, { capture: true, passive: true });
  document.addEventListener('visibilitychange', clear);
  window.addEventListener('blur', clear);
  window.addEventListener('resize', clear, { passive: true });
  effects.addEventListener('change', clear);
}
