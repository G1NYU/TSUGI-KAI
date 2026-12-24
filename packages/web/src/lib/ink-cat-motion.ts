/** Shared activity rig for the approved black cat; all music energy is measured. */
const unit = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
type CatFrame = { energy: number; phase: number; at: number | null };
const frames = new WeakMap<SVGSVGElement, CatFrame>();
export function paintInkCat(cat: SVGSVGElement, level: number, now: number, reading = false, resting = false, celebrate = false): void {
  const amount = unit(level);
  const audible = amount > .012;
  const energy = audible ? amount : 0;
  const previous = frames.get(cat) ?? { energy: 0, phase: 0, at: null };
  const dt = previous.at === null ? 0 : Math.max(0, Math.min(100, now - previous.at));
  const phase = audible ? (previous.phase + dt * (.00032 + energy * .00017)) % 1 : 0;
  const beat = audible ? energy * .5 + (energy - previous.energy) * 2 : 0;
  const transform = (part: string, value: string) => {
    const node = cat.querySelector<SVGElement>(part);
    if (node) node.style.transform = value;
  };
  // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS transform syntax, never a translated label.
  transform('.head', `translateY(${celebrate ? -3 : -energy * 3}px) rotate(${celebrate ? -3 : resting ? 3 : reading ? beat * 2 : beat * 4}deg)`);
  transform('.ear-left', `rotate(${celebrate ? -3 : -beat * 6}deg)`);
  transform('.ear-right', `rotate(${celebrate ? 3 : beat * 5}deg)`);
  transform('.tail', `rotate(${celebrate ? -5 : beat * 12}deg)`);
  const notes = cat.querySelector('.music-notes');
  if (notes) {
    notes.setAttribute('opacity', audible ? '1' : '0');
    for (const note of notes.querySelectorAll<SVGElement>('.floating-note')) {
      if (!audible) { note.setAttribute('opacity', '0'); continue; }
      const p = (phase + Number(note.dataset.offset)) % 1;
      const fade = Math.sin(Math.PI * p);
      const x = Number(note.dataset.x) + (note.dataset.x === '36' ? -1 : 1) * 3 * fade;
      const y = Number(note.dataset.y) - p * 23;
      note.setAttribute('opacity', ((.21 + .18 * Math.sqrt(energy)) * fade).toFixed(3));
      note.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(-8 + 13 * p).toFixed(2)})`);
    }
  }
  cat.dataset.cat = reading ? audible ? 'both' : 'reader' : 'listener';
  cat.dataset.idle = String(!celebrate && (resting || (!reading && !audible)));
  cat.dataset.celebrate = String(celebrate);
  frames.set(cat, { energy, phase, at: audible && Number.isFinite(now) ? now : null });
}

// A reader registers only while its optional companion is visible and motion
// is permitted. No subscriber means the music engine need not sample for it.
type AudioListener = (level: number, now: number) => void;
const consumers = new Set<AudioListener>();
const demandListeners = new Set<() => void>();
export const hasReadingAudioDemand = () => consumers.size > 0;
export function subscribeReadingAudioDemand(listener: () => void): () => void {
  demandListeners.add(listener);
  return () => { demandListeners.delete(listener); };
}
export function subscribeReadingAudio(listener: AudioListener): () => void {
  const before = hasReadingAudioDemand();
  consumers.add(listener);
  if (!before) for (const notify of demandListeners) notify();
  return () => {
    if (consumers.delete(listener) && !hasReadingAudioDemand()) for (const notify of demandListeners) notify();
  };
}
export function publishReadingAudio(level: number, now: number): void {
  for (const listener of consumers) listener(unit(level), now);
}

export const READING_CAT_KEY = 'tsugi-reading-cat-v1';
const preferenceListeners = new Set<() => void>();
export function readReadingCat(): boolean {
  try { return localStorage.getItem(READING_CAT_KEY) === 'true'; } catch { return false; }
}
export function saveReadingCat(enabled: boolean): boolean {
  try {
    localStorage.setItem(READING_CAT_KEY, String(enabled));
    if (localStorage.getItem(READING_CAT_KEY) !== String(enabled)) return false;
  } catch { return false; }
  for (const notify of preferenceListeners) notify();
  return true;
}
export function subscribeReadingCat(listener: () => void): () => void {
  preferenceListeners.add(listener);
  const sync = (event: StorageEvent) => { if (event.key === READING_CAT_KEY || event.key === null) listener(); };
  window.addEventListener('storage', sync);
  return () => { preferenceListeners.delete(listener); window.removeEventListener('storage', sync); };
}
