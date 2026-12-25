import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiBookOpen, FiPause, FiPlay, FiX } from 'react-icons/fi';
import './novel-reading-tools.css';

type ScrollFrame = HTMLElement | Window;
type ToolOptions = { speed: number; ruler: boolean; position: number; lines: number };
type ScrollMode = 'off' | 'running' | 'paused';
type Bounds = { top: number; right: number; bottom: number; left: number };
type Line = { top: number; bottom: number };
const defaults: ToolOptions = { speed: 40, ruler: false, position: 40, lines: 2 };
const toolsKey = 'tsugi-lnreader-reading-tools-v1';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const step = (value: unknown, min: number, max: number, size: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? clamp(min + Math.round((value - min) / size) * size, min, max)
    : fallback;

function readOptions(): ToolOptions {
  try {
    const value = JSON.parse(localStorage.getItem(toolsKey) || '{}') ?? {};
    return {
      speed: step(value.speed, 12, 100, 4, defaults.speed),
      ruler: value.ruler === true,
      position: step(value.position, 20, 80, 5, defaults.position),
      lines: step(value.lines, 1, 3, 1, defaults.lines),
    };
  } catch { return defaults; }
}

function frameBounds(frame: ScrollFrame): Bounds {
  if (!(frame instanceof HTMLElement)) return { top: 0, right: innerWidth, bottom: innerHeight, left: 0 };
  const rect = frame.getBoundingClientRect();
  const top = rect.top + frame.clientTop, left = rect.left + frame.clientLeft;
  return { top: Math.max(0, top), right: Math.min(innerWidth, left + frame.clientWidth),
    bottom: Math.min(innerHeight, top + frame.clientHeight), left: Math.max(0, left) };
}

function shown(node: Element | null): boolean {
  return !!node?.getClientRects().length && !node.closest('[hidden],[inert]') && getComputedStyle(node).visibility !== 'hidden';
}

function menuOpen() {
  const selector = 'dialog[open],[aria-modal="true"],[role="menu"],[role="listbox"]';
  return Array.from(document.querySelectorAll(selector)).some(shown);
}

function paragraphNear(body: HTMLElement, y: number) {
  // Chapters may contain thousands of paragraphs, in document order.
  let start = 0, end = body.children.length;
  while (start < end) {
    const center = Math.floor((start + end) / 2);
    if (body.children[center].getBoundingClientRect().bottom < y) start = center + 1;
    else end = center;
  }
  return clamp(start, 0, Math.max(0, body.children.length - 1));
}

function visibleLines(paragraph: Element, bounds: Bounds): Line[] {
  const doc = paragraph.ownerDocument;
  const walker = doc.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  const boxes: Line[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.height <= 0 || rect.width <= 0 ||
          Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top) < rect.height * 0.6) continue;
      boxes.push({ top: rect.top, bottom: rect.bottom });
    }
  }
  return boxes;
}

function rulerLines(body: HTMLElement, bounds: Bounds, position: number, count: number): Line | undefined {
  const y = bounds.top + (bounds.bottom - bounds.top) * position / 100;
  const near = paragraphNear(body, y);
  const boxes = Array.from({ length: 5 }, (_, i) => body.children[near - 2 + i])
    .filter((paragraph): paragraph is Element => !!paragraph).flatMap(paragraph => visibleLines(paragraph, bounds))
    .sort((a, b) => a.top - b.top);
  const merged: Line[] = [];
  for (const line of boxes) {
    const last = merged.at(-1);
    // Different fonts or RTL text runs can create several rects for one visual line.
    if (last && last.bottom - line.top > Math.min(last.bottom - last.top, line.bottom - line.top) * .5)
      last.bottom = Math.max(last.bottom, line.bottom);
    else merged.push(line);
  }
  if (!merged.length) return;
  const distance = (line: Line) => Math.abs((line.top + line.bottom) / 2 - y);
  let nearest = 0;
  for (let i = 1; i < merged.length; i++) if (distance(merged[i]) < distance(merged[nearest])) nearest = i;
  let first = nearest, last = nearest;
  // Do not turn large paragraph gaps into a taller band than needed.
  while (last - first + 1 < count) {
    if (last + 1 < merged.length &&
        merged[last + 1].top - merged[last].bottom <= (merged[last].bottom - merged[last].top) * 1.5) last++;
    else if (first > 0 &&
        merged[first].top - merged[first - 1].bottom <= (merged[first].bottom - merged[first].top) * 1.5) first--;
    else break;
  }
  return { top: Math.max(bounds.top, merged[first].top - 4),
    bottom: Math.min(bounds.bottom, merged[last].bottom + 4) };
}

export function NovelReadingTools({ readerRef, paragraphRoot, getScrollFrame, active, blocked }: {
  readerRef: RefObject<HTMLElement|null>;
  paragraphRoot: RefObject<HTMLDivElement|null>;
  getScrollFrame: () => ScrollFrame;
  active: boolean;
  blocked: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const floatingButton = useRef<HTMLButtonElement>(null);
  const focusOnStart = useRef(false);
  const overlay = useRef<HTMLDivElement>(null);
  const latestFrame = useRef(getScrollFrame);
  latestFrame.current = getScrollFrame;
  const [options, setOptions] = useState(readOptions);
  const { speed, position } = options;
  const [mode, setMode] = useState<ScrollMode>('off');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [control, setControl] = useState<{ top: number; right: number }>();
  const effective = active && !blocked && !suspended && !dialogOpen;
  const running = effective && mode === 'running';
  const observeOcclusion = options.ruler || mode !== 'off' || dialogOpen;

  function change<K extends keyof ToolOptions>(key: K, value: ToolOptions[K]) {
    const next = { ...options, [key]: value };
    setOptions(next);
    try { localStorage.setItem(toolsKey, JSON.stringify(next)); } catch { /* Still usable for this visit. */ }
  }

  useEffect(() => {
    if (!active || blocked) {
      // Occlusion and leaving the reader must never resume scrolling.
      dialog.current?.close();
      return;
    }
    if (!observeOcclusion) return;
    const reader = readerRef.current;
    if (!reader) return;
    const inspect = () => {
      const covered = document.hidden || !shown(reader) || menuOpen();
      setSuspended(covered);
      if (covered) setMode('off');
    };
    const observer = new MutationObserver(inspect);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['open', 'hidden', 'inert', 'aria-hidden', 'aria-modal', 'role', 'data-open', 'data-state'] });
    const blur = () => { setSuspended(true); setMode('off'); };
    document.addEventListener('visibilitychange', inspect);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', inspect);
    inspect();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', inspect);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', inspect);
    };
  }, [active, blocked, observeOcclusion, readerRef]);

  useEffect(() => {
    if (!active || blocked) setMode('off');
  }, [active, blocked]);

  useEffect(() => {
    if (!running) return;
    const frame = latestFrame.current(), body = paragraphRoot.current;
    if (!body) return;
    let animation = 0, last = 0, residue = 0, cancelled = false;
    const halt = () => { cancelled = true; cancelAnimationFrame(animation); setMode('off'); };
    const interrupt = (event: Event) => {
      if (event.target instanceof Node && floatingButton.current?.contains(event.target) &&
          (event.type === 'pointerdown' || (event instanceof KeyboardEvent && ['Enter', ' '].includes(event.key)))) return;
      halt();
    };
    const paint = (now: number) => {
      if (cancelled || document.hidden || !body.isConnected || dialog.current?.open) { halt(); return; }
      const elapsed = last ? Math.min(60, now - last) : 0;
      last = now;
      const frameIsElement = frame instanceof HTMLElement;
      const offset = frameIsElement ? frame.scrollTop : window.scrollY;
      const max = frameIsElement ? frame.scrollHeight - frame.clientHeight :
        Math.max(0, (document.scrollingElement?.scrollHeight ?? 0) - innerHeight);
      const end = Math.min(max, offset + body.getBoundingClientRect().bottom - frameBounds(frame).bottom);
      if (end <= offset + 1) { halt(); return; }
      residue += options.speed * elapsed / 1000;
      const pixels = Math.floor(residue);
      if (pixels > 0) {
        residue -= pixels;
        frame.scrollTo({ top: Math.min(end, offset + pixels), behavior: 'instant' });
      }
      animation = requestAnimationFrame(paint);
    };
    const inputEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const name of inputEvents) document.addEventListener(name, interrupt, { passive: true, capture: true });
    animation = requestAnimationFrame(paint);
    return () => {
      cancelled = true;
      cancelAnimationFrame(animation);
      for (const name of inputEvents) document.removeEventListener(name, interrupt, true);
    };
  }, [running, paragraphRoot, options.speed]);

  const useRuler = effective && options.ruler;
  const showControl = effective && mode !== 'off';
  useEffect(() => {
    if (!useRuler && !showControl) return;
    const frame = latestFrame.current(), body = paragraphRoot.current, reader = readerRef.current;
    if (!body || !reader) return;
    let pending = 0;
    const update = () => {
      pending = 0;
      const bounds = frameBounds(frame);
      if (showControl) {
        const { right } = reader.getBoundingClientRect();
        const next = { top: Math.round(bounds.top + 37), right: Math.round(innerWidth - Math.min(bounds.right, right) + 9) };
        setControl(old => old?.top === next.top && old.right === next.right ? old : next);
      }
      const element = overlay.current;
      if (!element) return;
      const bodyRect = body.getBoundingClientRect();
      // Do not dim the reader’s own sticky progress meter as prose passes behind it.
      const meter = reader.querySelector('.tsugi-novel-reading-progress')?.getBoundingClientRect();
      const clip = { top: Math.max(bounds.top, bodyRect.top, meter?.bottom ?? 0), right: Math.min(bounds.right, bodyRect.right),
        bottom: Math.min(bounds.bottom, bodyRect.bottom), left: Math.max(bounds.left, bodyRect.left) };
      const line = clip.bottom > clip.top && clip.right > clip.left ? rulerLines(body, clip, options.position, options.lines) : undefined;
      element.hidden = !line;
      if (!line) return;
      Object.assign(element.style, { top: clip.top + 'px', left: clip.left + 'px',
        width: clip.right - clip.left + 'px', height: clip.bottom - clip.top + 'px' });
      element.style.setProperty('--novel-ruler-top', line.top - clip.top + 'px');
      element.style.setProperty('--novel-ruler-bottom', clip.bottom - line.bottom + 'px');
    };
    const schedule = () => { if (!pending) pending = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    resize.observe(body); resize.observe(reader);
    if (frame instanceof HTMLElement) resize.observe(frame);
    frame.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    schedule();
    return () => {
      if (pending) cancelAnimationFrame(pending);
      resize.disconnect();
      frame.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [useRuler, showControl, readerRef, paragraphRoot, options.position, options.lines]);

  useEffect(() => {
    if (showControl && control && focusOnStart.current) {
      focusOnStart.current = false;
      floatingButton.current?.focus({ preventScroll: true });
    }
  }, [showControl, control]);

  function openTools() {
    setMode('off');
    dialog.current?.showModal();
    setDialogOpen(true);
  }
  function start(moveFocus = false) {
    dialog.current?.close();
    setDialogOpen(false);
    if (!active || blocked || document.hidden || !shown(readerRef.current) || menuOpen()) return;
    focusOnStart.current = moveFocus;
    setSuspended(false);
    setMode('running');
  }

  return <>
    <button ref={trigger} className="tsugi-read-action tsugi-novel-compact-tool tsugi-novel-reading-settings-button"
      type="button" aria-label={t`Chapter reading tools`} title={t`Reading tools`} aria-haspopup="dialog"
      aria-expanded={dialogOpen} onClick={openTools} disabled={!active || blocked}>
      <FiBookOpen aria-hidden/><span><Trans>Reading tools</Trans></span>
    </button>
    <dialog ref={dialog} className="tsugi-novel-reading-tools-dialog" aria-labelledby={id}
      onClose={() => setDialogOpen(false)}>
      <header><h2 id={id}><Trans>Reading tools</Trans></h2>
        <button type="button" className="tsugi-read-action" onClick={() => dialog.current?.close()}><Trans>Done</Trans></button>
      </header>
      <fieldset><legend><Trans>Auto-scroll</Trans></legend>
        <label><span><Trans>Auto-scroll speed</Trans></span>
          <NativeSettingsSlider min={12} max={100} step={4} value={options.speed}
            aria-label={t`Auto-scroll speed`} aria-valuetext={t`${speed} pixels per second`}
            onChange={event => change('speed', Number(event.currentTarget.value))}/>
          <output aria-hidden="true">{options.speed} <Trans>px/s</Trans></output>
        </label>
        <p><Trans>Stops when you interact with the reader or reach the end of the chapter.</Trans></p>
        <button type="button" className="tsugi-read-action" onClick={() => start(true)}><FiPlay aria-hidden/><Trans>Start auto-scroll</Trans></button>
      </fieldset>
      <fieldset><legend><Trans>Reading ruler</Trans></legend>
        <label className="tsugi-novel-tool-toggle"><span><Trans>Show reading ruler</Trans></span>
          <input type="checkbox" checked={options.ruler} onChange={event => change('ruler', event.currentTarget.checked)}/>
        </label>
        {options.ruler && <>
          <label><span><Trans>Ruler position</Trans></span>
            <NativeSettingsSlider min={20} max={80} step={5} value={options.position} aria-label={t`Ruler position`}
              aria-valuetext={t`${position}% from the top`} onChange={event => change('position', Number(event.currentTarget.value))}/>
            <output aria-hidden="true">{options.position}%</output>
          </label>
          <label className="tsugi-novel-tool-toggle"><span><Trans>Lines to highlight</Trans></span>
            <select className="tsugi-read-input" value={options.lines} aria-label={t`Lines to highlight`}
              onChange={event => change('lines', Number(event.currentTarget.value))}>
              {[1, 2, 3].map(count => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
        </>}
      </fieldset>
    </dialog>
    {useRuler && createPortal(<div ref={overlay} className="tsugi-novel-reading-ruler" aria-hidden="true" hidden>
      <div data-ui="novel-ruler-focus-band" className="tsugi-novel-ruler-band"/>
    </div>, document.body)}
    {showControl && control && createPortal(<div className="tsugi-novel-auto-scroll-control" style={control}>
      <button ref={floatingButton} type="button" className="tsugi-read-action"
        onClick={() => mode === 'running' ? setMode('paused') : start()}>
        {mode === 'running' ? <><FiPause aria-hidden/><Trans>Pause auto-scroll</Trans></> : <><FiPlay aria-hidden/><Trans>Resume auto-scroll</Trans></>}
      </button>
      {mode === 'paused' && <button type="button" className="tsugi-read-action" aria-label={t`Hide auto-scroll controls`}
        onClick={() => { setMode('off'); trigger.current?.focus({ preventScroll: true }); }}><FiX aria-hidden/></button>}
    </div>, document.body)}
  </>;
}
