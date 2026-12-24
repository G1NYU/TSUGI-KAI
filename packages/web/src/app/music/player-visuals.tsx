import React from 'react';
import { InkCat } from '@/components/ink-cat';
import { LuActivity, LuCat } from 'react-icons/lu';
import { paintInkCat } from '@/lib/ink-cat-motion';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { DotSeeker } from './wave-seeker';
import { PlayerSettingChoice } from './player-setting-choice';
import { PlayerSettingHeading } from './player-setting-heading';
import { floatingPalette } from '@/lib/music/floating-player';
import type { PlayerPalette } from '@/lib/music/player-theme';
import { nativeMotionLevel, pcmMotionLevel, prepareMascot, readMascots, readPlayerVisuals, savePlayerVisuals, DEFAULT_SEEK_THEME, parseSeekColor, parseSeekTheme,
  CUSTOM_MASCOT_SLOTS, isCustomMascot, writeMascots, type CustomMascotSlot, type MascotLibrary, type MascotRecord, type NativeMotionSample, type PlayerVisuals } from '@/lib/music/player-visuals';

type MascotUrls = {image:string;poster:string};
const VisualsContext = React.createContext<{
  prefs: PlayerVisuals;
  urls: MascotUrls | null;
  /** The global app accent, separate from the optional Music artwork tint. */
  transportAccent?: Pick<PlayerPalette, 'accent' | 'accentText'>;
}>({
  prefs:{seekMotion:true,seekTheme:DEFAULT_SEEK_THEME,mascot:'off'},urls:null,
});
export const PlayerVisualsProvider = VisualsContext.Provider;
export function useVisuals() { return React.useContext(VisualsContext); }

export function useMotionAllowed() {
  const [allowed,setAllowed] = React.useState(() => !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  React.useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setAllowed(!document.hidden && !media.matches);
    sync();
    document.addEventListener('visibilitychange',sync);
    media.addEventListener('change',sync);
    return () => {
      document.removeEventListener('visibilitychange',sync);
      media.removeEventListener('change',sync);
    };
  },[]);
  return allowed;
}

/** One sampler per visible player; never attach another audio graph or
 * animate an invented signal. Update the decorative elements, not React's
 * playback tree or the accessible range input. */
export function usePlayerMotion(ref: React.RefObject<HTMLElement|null>, enabled: boolean, identity: string,
  expanded: boolean, analyser?: AnalyserNode|null, nativeMeter?: React.RefObject<NativeMotionSample|null>) {
  React.useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const samples = analyser ? new Uint8Array(analyser.fftSize) : null;
    let frame = 0, last = -Infinity;
    const paint = (level: number) => {
      const moving = level > .012;
      root.style.setProperty('--tsugi-audio-energy',moving ? level.toFixed(4) : '0');
      root.dataset.audioMotion = moving ? 'reactive' : 'still';
      for (const cat of root.querySelectorAll<SVGSVGElement>('svg.tsugi-ink-cat')) {
        paintInkCat(cat, moving ? level : 0, performance.now());
      }
      for (const image of root.querySelectorAll<HTMLImageElement>('img[data-motion-art]')) {
        const next = moving ? image.dataset.motionArt : image.dataset.staticArt;
        if (next && image.getAttribute('src') !== next) image.setAttribute('src',next);
      }
    };
    paint(0);
    const tick = (now: number) => {
      if (!root.isConnected) return;
      if (now-last >= 1000/24) {
        let level = 0;
        if (!document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && root.getClientRects().length) {
          if (analyser && samples && analyser.context.state === 'running') {
            analyser.getByteTimeDomainData(samples);
            level = pcmMotionLevel(samples);
          } else if (nativeMeter?.current) {
            const sample = nativeMeter.current, sampleReadAt = performance.now();
            level = nativeMotionLevel(sample,sampleReadAt);
          }
        }
        paint(level);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    if (enabled && (analyser || nativeMeter)) frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); paint(0); };
  },[ref,enabled,identity,expanded,analyser,nativeMeter]);
}

export function usePlayerVisualSettings() {
  const [prefs,setPrefs] = React.useState(readPlayerVisuals);
  const [library,setLibrary] = React.useState<MascotLibrary>({});
  const [unavailable,setUnavailable] = React.useState<CustomMascotSlot[]>([]);
  const selectedSlot = isCustomMascot(prefs.mascot) ? prefs.mascot : undefined;
  const record = selectedSlot ? library[selectedSlot] : undefined;
  const [urls,setUrls] = React.useState<MascotUrls|null>(null);
  const [busy,setBusy] = React.useState(true);
  const [seekError,setSeekError] = React.useState('');
  const [transportError,setTransportError] = React.useState('');
  const [mascotError,setMascotError] = React.useState('');
  const pending = React.useRef(true);
  const mounted = React.useRef(false);

  React.useEffect(() => {
    mounted.current = true;
    let active = true;
    void readMascots().then(value => {
      if (active) { setLibrary(value.library); setUnavailable(value.unavailable); }
    }).catch(() => {
      if (active) setMascotError(t`Could not read the saved listening mascot.`);
    }).finally(() => { if (active) { pending.current = false; setBusy(false); } });
    return () => { active = false; mounted.current = false; };
  },[]);
  React.useEffect(() => {
    if (!record) { setUrls(null); return; }
    const image = URL.createObjectURL(record.image), poster = URL.createObjectURL(record.poster);
    setUrls({image,poster});
    return () => { URL.revokeObjectURL(image); URL.revokeObjectURL(poster); };
  },[record]);

  function change(value: PlayerVisuals, area: 'seek' | 'transport' | 'mascot' = 'seek') {
    const setError = area === 'seek' ? setSeekError : area === 'transport' ? setTransportError : setMascotError;
    if (savePlayerVisuals(value)) { setPrefs(readPlayerVisuals()); setError(''); }
    else setError(t`Could not save the player visual preferences.`);
  }
  async function importImages(files: File[]) {
    if (pending.current || !files.length) return;
    const free = CUSTOM_MASCOT_SLOTS.filter(slot => !library[slot] && !unavailable.includes(slot));
    if (files.length > free.length) {
      setMascotError(t`There is not enough room. Remove a custom mascot before importing more.`);
      return;
    }
    pending.current = true; setBusy(true); setMascotError('');
    try {
      const entries = new Map<CustomMascotSlot, MascotRecord>();
      // Validate the entire selection before storing any of it.
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        entries.set(free[index], await prepareMascot(file, file.name.replace(/\.[^.]+$/, '')));
      }
      if (!mounted.current) return;
      await writeMascots(entries);
      if (!mounted.current) return;
      setLibrary(current => ({...current, ...Object.fromEntries(entries)}));
      change({...readPlayerVisuals(),mascot:free[0]},'mascot');
    } catch { if (mounted.current) setMascotError(t`Could not import the mascot. Choose a valid PNG, WebP or GIF within 4 MB and 1024 × 1024 pixels.`); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  async function removeImage(slot: CustomMascotSlot) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setMascotError('');
    try {
      await writeMascots(new Map([[slot, null]]));
      if (!mounted.current) return;
      setLibrary(current => {
        const next = {...current};
        delete next[slot];
        return next;
      });
      setUnavailable(current => current.filter(value => value !== slot));
      const saved = readPlayerVisuals();
      if (saved.mascot === slot) change({...saved,mascot:'off'},'mascot');
    } catch { if (mounted.current) setMascotError(t`Could not remove the saved mascot.`); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  return {prefs,urls,library,unavailable,busy,seekError,transportError,mascotError,change,importImages,removeImage};

}
export type VisualSettingsState = ReturnType<typeof usePlayerVisualSettings>;

export function ListeningSpirit({placement = 'cover'}: {placement?: 'cover' | 'custom-cover' | 'desk' | 'mini'} = {}) {
  const {prefs,urls} = useVisuals();
  const custom = isCustomMascot(prefs.mascot);
  if (prefs.mascot === 'off' || (custom && !urls) || (placement === 'desk' && custom) ||
      (placement === 'custom-cover' && !custom)) return null;
  return <span className="tsugi-listening-spirit" data-ui="listening-mascot" data-mascot={prefs.mascot}
    data-listening-companion={placement === 'desk' || undefined} data-mini-companion={placement === 'mini' || undefined} aria-hidden="true">
    {custom && urls ? <img alt="" src={urls.poster} data-static-art={urls.poster} data-motion-art={urls.image} />
      : <InkCat variant={placement === 'desk' || placement === 'mini' ? 'desk' : 'cover'} />}
  </span>;
}

export function SeekBarSettings({state, palette, imported = false}: {state:VisualSettingsState;palette:PlayerPalette;imported?:boolean}) {
  const {prefs,change,seekError} = state;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const color = prefs.seekColor ?? (prefs.seekTheme === 'frosted' ? floatingPalette(palette).foreground : floatingPalette(palette).accent);
  const spectrum = prefs.seekTheme === 'kinetic-soundwave' || prefs.seekTheme === 'heatmap-energy-ribbon';
  return <section className="tsugi-player-setting-group" aria-label={t`Seek bar`}>
    <PlayerSettingHeading icon={LuActivity} title={t`Seek bar`}
      description={t({id:"Customize the seek bar’s look and behavior.",message:"Customize the seek bar’s look and behavior."})} />
    <div className="tsugi-player-setting-fields">
      <PlayerSettingChoice name={t`Seek bar theme`} label={t`Seek bar theme`} value={prefs.seekTheme}
        onValueChange={value=>change({...prefs,seekTheme:parseSeekTheme(value)})}>
          <option value="pixel">{t`Pixel`}</option>
          <option value="wave">{t`Wave`}</option>
          <option value="wave-line">{t`Wave Line`}</option>
          <option value="regular">{t`Regular`}</option>
          <option value="dots">{t`Dots`}</option>
          <option value="ferric">{t`Ferric`}</option>
          <option value="frosted">{t`Frosted Glass`}</option>
          <option value="glass">{t`Glass`}</option>
          <option value="splice">{t`Splice`}</option>
          <option value="kinetic-soundwave">{t`Kinetic Soundwave`}</option>
          <option value="heatmap-energy-ribbon">{t`Heatmap Energy Ribbon`}</option>
      </PlayerSettingChoice>
      <div className="tsugi-player-seek-color">
        <label className="oto-color-row">
          <span>
            <Trans>Seek bar color</Trans>
            <small>{prefs.seekColor ? <code>{prefs.seekColor.toUpperCase()}</code> : prefs.seekTheme === 'frosted' ? <Trans>Uses the frosted highlight</Trans> : <Trans>Uses the theme color</Trans>}</small>
          </span>
          <input ref={inputRef} type="color" aria-label={t`Seek bar color`} value={color}
            onChange={e=>{ const next = parseSeekColor(e.target.value); if (next) change({...prefs,seekColor:next}); }} />
        </label>
        {prefs.seekColor && <button type="button" className="tsugi-read-action tsugi-seek-reset" onClick={()=>{ change({...prefs,seekColor:undefined}); inputRef.current?.focus(); }}>
          <Trans>Reset to theme</Trans>
        </button>}
      </div>
      <div className="tsugi-player-seek-preview" aria-hidden="true">
        <span><Trans>Preview</Trans></span>
        <DotSeeker preview position={spectrum ? 134 : 92} duration={spectrum ? 224 : 205} paused={prefs.seekTheme!=='wave-line'} palette={palette} theme={prefs.seekTheme} color={prefs.seekColor} />
      </div>
      {imported && <p className="tsugi-player-setting-help"><Trans>Studio keeps its own seek bar shape and uses this color.</Trans></p>}
      <label className="flex items-center justify-between gap-4 text-sm">
        <Trans>Reactive seek bar</Trans>
        <input type="checkbox" checked={prefs.seekMotion} onChange={e=>change({...prefs,seekMotion:e.target.checked})} />
      </label>
      {seekError && <p role="alert" className="tsugi-player-setting-error">{seekError}</p>}
    </div>
  </section>;
}

export function ListeningMascotSettings({state}: {state:VisualSettingsState}) {
  const {prefs,urls,library,unavailable,busy,mascotError,change,importImages,removeImage} = state;
  const fileInput = React.useRef<HTMLInputElement>(null);
  const selected = isCustomMascot(prefs.mascot) ? prefs.mascot : null;
  const count = Object.keys(library).length + unavailable.length;
  return <section className="tsugi-player-setting-group" aria-label={t`Listening mascot`}>
    <PlayerSettingHeading icon={LuCat} title={t`Listening mascot`}
      description={t({id:"A small companion that reacts to your music.",message:"A small companion that reacts to your music."})} />
    <div className="tsugi-player-setting-fields">
      <div className="tsugi-player-mascot-choice">
        <PlayerSettingChoice name={t`Listening mascot`} value={prefs.mascot}
          onValueChange={value=>change({...prefs,mascot:value as PlayerVisuals['mascot']},'mascot')}>
          <option value="off">{t`Off`}</option>
          <option value="builtin">{t`Listening cat`}</option>
          {CUSTOM_MASCOT_SLOTS.map((slot, index) => {
            if (!library[slot] && slot !== selected) return null;
            const position = index + 1;
            return <option value={slot} key={slot} disabled={!library[slot]}>{library[slot]?.label || t`Custom mascot ${position}`}</option>;
          })}
        </PlayerSettingChoice>
        {urls && <img src={urls.poster} alt={t`Saved mascot preview`} />}
      </div>
      <div className="tsugi-player-mascot-actions">
        <button type="button" className="tsugi-read-action tsugi-file-action" disabled={busy || count >= CUSTOM_MASCOT_SLOTS.length} onClick={()=>fileInput.current?.click()}><Trans>Import mascot images</Trans></button>
        <input ref={fileInput} type="file" aria-label={t`Import mascot images`} accept="image/png,image/webp,image/gif" className="sr-only" tabIndex={-1} multiple disabled={busy || count >= CUSTOM_MASCOT_SLOTS.length}
          onChange={e=>{const files=Array.from(e.target.files ?? []);e.target.value='';void importImages(files);}} />
        {selected && (library[selected] || unavailable.includes(selected)) && <button type="button" disabled={busy} className="tsugi-read-action" onClick={()=>void removeImage(selected)}><Trans>Remove custom image</Trans></button>}
        {unavailable.filter(slot => slot !== selected).map(slot => <button key={slot} type="button" disabled={busy} className="tsugi-read-action" onClick={()=>void removeImage(slot)}><Trans>Remove unreadable mascot</Trans></button>)}
      </div>
      <p className="tsugi-player-setting-help"><Trans>{count} of 4 custom mascot slots used</Trans></p>
      <p className="tsugi-player-setting-help"><Trans>PNG, WebP or GIF up to 4 MB and 1024 × 1024 pixels. Images stay on this device.</Trans></p>
      {mascotError && <p role="alert" className="tsugi-player-setting-error">{mascotError}</p>}
    </div>
  </section>;
}
