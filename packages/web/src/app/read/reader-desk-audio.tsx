import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { TaskProgress } from '@/components/shell/staged-progress';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiChevronsDown, FiHeadphones, FiPause, FiPlay } from 'react-icons/fi';
import {
  changeReaderAudio, effectiveReaderAudio, persistReaderAudio, readReaderAudio, resetReaderEditionAudio,
  narrationVolume, readNarrationFollow, readNarrationVolume, readerSpeechParts, saveNarrationFollow, saveNarrationVolume,
  type AudiblePassage, type ReaderAudioPreferences, type ReaderAudioSettings,
} from './reader-desk-audio-model';
import { inspectPocket, installPocket, installExtraPocket, pocketVoice, removePocket, type PocketStatus } from './reader-pocket';
import { openPocketPlayback } from './reader-pocket-playback';
import { DEFAULT_POCKET_VOICE, pocketVoiceAvailable, POCKET_VOICES } from './reader-pocket-voice';
import './reader-desk-audio.css';

const readAudio = () => {
  try { return readReaderAudio(globalThis.localStorage); } catch { return readReaderAudio(undefined); }
};
const readVolume = () => {
  try { return readNarrationVolume(globalThis.localStorage); } catch { return 1; }
};
// Only app-owned, re-downloadable assets from the retired engine. Do not touch Reader data.
const RETIRED_VOICE_CACHE = 'tsugi-reader-kokoro-en-v1';

/** Local Pocket narration. Explicit Pocket choices and speed survive an update. */
export function useReaderDeskSpeech(sessionKey: string, active: boolean, edition?: string) {
  const [settings, setSettings] = useState(readAudio);
  const [mode, setMode] = useState<'reading' | 'preview' | null>(null);
  const [paused, setPaused] = useState(false);
  const [volume, setVolume] = useState(readVolume);
  const modeRef = useRef<typeof mode>(null);
  const pausedRef = useRef(false);
  const volumeRef = useRef(volume);
  const [passage, setPassage] = useState<AudiblePassage | null>(null);
  const [followEnabled, setFollowEnabled] = useState(() => {
    try { return readNarrationFollow(globalThis.localStorage); } catch { return true; }
  });
  const [followSuspended, setFollowSuspended] = useState(false);
  const suspendFollow = useCallback(() => setFollowSuspended(true), []);
  const resumeFollow = useCallback(() => setFollowSuspended(false), []);
  const changeFollow = (enabled: boolean) => {
    setFollowEnabled(enabled);
    if (enabled) resumeFollow();
    try { saveNarrationFollow(localStorage, enabled); } catch { /* Session only when storage is disabled. */ }
  };
  const [problem, setProblem] = useState<'speech' | 'limit' | null>(null);
  const [pocket, setPocket] = useState<PocketStatus | null>(null);
  const pocketPlayback = useRef<ReturnType<typeof openPocketPlayback> | null>(null);
  const token = useRef(0);
  const refreshPocket = useCallback(async () => { setPocket(await inspectPocket()); }, []);
  const cancel = useCallback(() => {
    token.current++;
    pocketPlayback.current?.stop();
    pocketPlayback.current = null;
  }, []);
  const finish = useCallback((failure: 'speech' | 'limit' | null = null) => {
    cancel();
    modeRef.current = null;
    pausedRef.current = false;
    setPaused(false);
    setMode(null);
    setPassage(null);
    setProblem(failure);
  }, [cancel]);
  const stop = useCallback(() => finish(), [finish]);
  const reportPreparationLimit = useCallback(() => finish('limit'), [finish]);
  const setSessionPaused = useCallback((next: boolean) => {
    const playback = pocketPlayback.current;
    if (!playback || modeRef.current !== 'reading' || pausedRef.current === next) return;
    const request = token.current;
    pausedRef.current = next;
    setPaused(next);
    void (next ? playback.pause() : playback.resume()).catch(() => {
      if (request === token.current && pausedRef.current === next) finish('speech');
    });
  }, [finish]);
  const togglePaused = useCallback(() => setSessionPaused(!pausedRef.current), [setSessionPaused]);
  function changeVolume(level: number) {
    const next = narrationVolume(level);
    volumeRef.current = next;
    setVolume(next);
    pocketPlayback.current?.setVolume(next);
    try { saveNarrationVolume(localStorage, next); } catch { /* Session only when storage is disabled. */ }
  }
  useEffect(() => {
    stop();
    if (!active) return;
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    function onVisibility() {
      if (!document.hidden) return;
      if (modeRef.current === 'reading') setSessionPaused(true);
      else if (modeRef.current === 'preview') stop();
    }
    return () => { document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', stop); cancel(); };
  }, [active, sessionKey, stop, cancel, setSessionPaused]);
  useEffect(() => {
    if (active) {
      setSettings(readAudio());
      volumeRef.current = readVolume();
      setVolume(volumeRef.current);
      try { setFollowEnabled(readNarrationFollow(localStorage)); } catch { /* Keep the session preference. */ }
      void globalThis.caches?.delete(RETIRED_VOICE_CACHE).catch(() => undefined);
      void refreshPocket();
    }
  }, [active, edition, refreshPocket]);

  function save(next: ReaderAudioSettings, target?: string) {
    setSettings(next);
    try { persistReaderAudio(localStorage, next, target); } catch { /* Session only when storage is disabled. */ }
  }
  function change(patch: Partial<ReaderAudioPreferences>, thisEdition = false) {
    const target = thisEdition ? edition : undefined;
    save(changeReaderAudio(settings, patch, target), target);
  }
  function reset() { if (edition) save(resetReaderEditionAudio(settings, edition), edition); }
  const values = effectiveReaderAudio(settings, edition);
  const defaultVoice = DEFAULT_POCKET_VOICE;
  const selectedVoice = values.voice || defaultVoice;
  const canPlay = useCallback((id: string) => {
    const voice = pocketVoice(id);
    return !!voice && !!pocket && typeof AudioContext === 'function' && pocketVoiceAvailable(voice, pocket);
  }, [pocket]);
  const available = canPlay(selectedVoice);
  const prepareVoice = useCallback((id: string) => {
    cancel();
    if (!canPlay(id)) return false;
    try {
      pocketPlayback.current = openPocketPlayback(volumeRef.current);
      setProblem(null);
      return true;
    } catch { finish('speech'); return false; }
  }, [canPlay, cancel, finish]);
  const speak = useCallback((parts: Iterable<AudiblePassage & { text: string }>, voiceId: string, rate: number, request: number, reading = false) => {
    const onAudible = (position: AudiblePassage) => {
      if (reading && request === token.current) setPassage(position);
    };
    void (async () => {
      const voice = pocketVoice(voiceId);
      const playback = pocketPlayback.current;
      if (!voice || !playback) throw Error('unavailable');
      await playback.play(parts, voice, rate, onAudible, !reading);
    })().then(() => { if (request === token.current) finish(); })
      .catch(() => { if (request === token.current) finish('speech'); });
  }, [finish]);
  const { rate } = values;
  const start = useCallback((paragraphs: readonly string[], startIndex = 0, startOffset = 0) => {
    if (!active || !paragraphs.length || !prepareVoice(selectedVoice)) return;
    const at = Math.max(0, Math.min(paragraphs.length - 1, Math.floor(startIndex)));
    const end = Math.min(paragraphs.length, at + 2000);
    if (end !== paragraphs.length || paragraphs.slice(at).some(text => text.length > 24000)) {
      reportPreparationLimit();
      return;
    }
    modeRef.current = 'reading';
    pausedRef.current = false;
    setPaused(false);
    setMode('reading');
    setPassage(null);
    setFollowSuspended(false);
    const request = ++token.current;
    speak(readerSpeechParts(paragraphs, at, end, startOffset), selectedVoice, rate, request, true);
  }, [active, prepareVoice, rate, reportPreparationLimit, selectedVoice, speak]);

  const preview = (sample: ReaderAudioPreferences) => {
    if (!active || mode === 'reading') return;
    if (mode === 'preview') { stop(); return; }
    const id = sample.voice || defaultVoice;
    if (!prepareVoice(id)) return;
    setPassage(null);
    modeRef.current = 'preview';
    setMode('preview');
    const request = ++token.current;
    speak([{ index: 0, offset: 0, text: previewText }], id, sample.rate, request);
  };
  const stopPreview = useCallback(() => { if (mode === 'preview') stop(); }, [mode, stop]);
  return {
    available, pocket, refreshPocket, defaultVoice, canPlay, settings, values, edition, change, reset,
    speaking: mode === 'reading', paused, togglePaused, volume, changeVolume,
    previewing: mode === 'preview', passage, paragraph: passage?.index ?? null, problem, start, stop, preview, stopPreview,
    reportPreparationLimit, followEnabled, followSuspended, changeFollow, suspendFollow, resumeFollow,
  };
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- Pocket previews are deliberately in the voice's language.
const previewText = 'This is a sample of the selected reading voice.';

type ReaderSpeech = ReturnType<typeof useReaderDeskSpeech>;

export function ReaderNarrationTransport({ speech, onClick, className = '', initialLabel, shortcut = false }: {
  speech: ReaderSpeech; onClick: () => void; className?: string; initialLabel?: string; shortcut?: boolean;
}) {
  const label = speech.speaking ? speech.paused ? t`Resume reading aloud` : t`Pause reading aloud` : initialLabel ?? t`Read aloud`;
  const Icon = speech.speaking ? speech.paused ? FiPlay : FiPause : FiHeadphones;
  return <button type="button" className={`rd-icon-button rd-narration-transport ${className}`} aria-label={label} title={label}
    aria-keyshortcuts={shortcut ? 'T' : undefined} data-ui="reader-narration-transport"
    data-state={speech.speaking ? speech.paused ? 'paused' : 'playing' : 'idle'} onClick={onClick}><Icon aria-hidden/></button>;
}

export function ReaderNarrationFollowButton({ speech, onResume }: { speech: ReaderSpeech; onResume?: () => void }) {
  if (!speech.speaking || !speech.followEnabled) return null;
  return <button type="button" className="rd-icon-button" aria-label={t`Follow spoken text`}
    title={speech.followSuspended ? t`Resume following text` : t`Pause following text`} aria-pressed={!speech.followSuspended}
    onClick={speech.followSuspended ? onResume ?? speech.resumeFollow : speech.suspendFollow}><FiChevronsDown aria-hidden/></button>;
}

function NarrationProblem({ problem }: { problem: NonNullable<ReaderSpeech['problem']> }) {
  return problem === 'limit'
    ? <Trans>This section is too long to read at once. Start farther into it.</Trans>
    : <Trans>The voice could not start. Try previewing again or reinstall the voice pack.</Trans>;
}

export function ReaderNarrationNotice({ speech }: { speech: ReaderSpeech }) {
  if (!speech.problem) return null;
  return <div className="rd-narration-notice">
    <p role="status"><NarrationProblem problem={speech.problem}/></p>
    <button type="button" className="rd-outline" onClick={speech.stop}><Trans>Dismiss</Trans></button>
  </div>;
}

export function ReaderDeskAudioControls({ speech, onRead, editionLabel }: {
  speech: ReturnType<typeof useReaderDeskSpeech>; onRead: () => void; editionLabel: string;
}) {
  const [scope, setScope] = useState(() => speech.edition && speech.settings.editions.has(speech.edition) ? 'title' : 'all');
  const thisEdition = scope === 'title' && !!speech.edition;
  const values = thisEdition ? speech.values : speech.settings.defaults;
  const voice = values.voice || speech.defaultVoice;
  const volumePercent = Math.round(speech.volume * 100);
  const previewStop = useRef(speech.stopPreview);
  useEffect(() => { previewStop.current = speech.stopPreview; }, [speech.stopPreview]);
  useEffect(() => () => previewStop.current(), []);
  function change(patch: Partial<ReaderAudioPreferences>) {
    speech.stopPreview();
    speech.change(patch, thisEdition);
  }
  return <section className="rd-setting-group rd-audio tsugi-settings-section" data-ui="reader-desk-audio">
    <h3><Trans>Text to speech</Trans></h3>
    {speech.pocket?.installed && <>
      <div className="rd-setting-actions rd-audio-actions">
        <button type="button" className="rd-primary" disabled={!speech.available} onClick={speech.speaking ? speech.togglePaused : onRead}>
          {speech.speaking ? speech.paused ? <Trans>Resume reading</Trans> : <Trans>Pause reading</Trans> : <Trans>Read aloud</Trans>}
        </button>
        {speech.speaking ? <button type="button" onClick={speech.stop}><Trans>Stop reading</Trans></button> : <button type="button" disabled={!speech.canPlay(voice)} onClick={() => speech.preview(values)}>
          {speech.previewing ? <Trans>Stop preview</Trans> : <Trans>Preview voice</Trans>}
        </button>}
      </div>
      {speech.problem && <p role="status" className="rd-hint"><NarrationProblem problem={speech.problem}/></p>}
      <p className="rd-hint"><Trans>Pocket reads as it goes. It briefly buffers audio before speaking.</Trans></p>
      <label className="rd-range-row"><span className="rd-setting-row"><Trans>Narration volume</Trans><span aria-hidden>{volumePercent}%</span></span>
        <input type="range" aria-label={t`Narration volume`} aria-valuetext={t`${volumePercent}%`} min={0} max={100} step={1}
          value={volumePercent} onChange={event => speech.changeVolume(Number(event.target.value) / 100)}/>
      </label>
      {speech.edition && <div className="rd-audio-scope">
        <div className="rd-setting-actions" role="group" aria-label={t`Voice settings scope`}>
          <button type="button" aria-pressed={!thisEdition} onClick={() => { speech.stopPreview(); setScope('all'); }}><Trans>All reading</Trans></button>
          <button type="button" aria-pressed={thisEdition} onClick={() => { speech.stopPreview(); setScope('title'); }}>{editionLabel}</button>
        </div>
        {thisEdition && speech.settings.editions.has(speech.edition) && <button className="rd-audio-reset" type="button" onClick={() => { speech.stopPreview(); speech.reset(); }}><Trans>Use default voice settings</Trans></button>}
        {!thisEdition && speech.settings.editions.has(speech.edition) && <p className="rd-hint"><Trans>This title uses its own voice settings when reading.</Trans></p>}
      </div>}
      <label className="rd-setting-row"><span className="rd-setting-label"><Trans>Voice</Trans></span>
        <select value={voice} onChange={event => change({ voice: event.target.value })}>
          {(['en-US', 'en-GB', 'en'] as const).map(language => {
            const status = speech.pocket;
            if (!status) return null;
            const options = POCKET_VOICES.filter(option => option.language === language &&
              (pocketVoiceAvailable(option.id, status) || voice === `pocket:${option.id}`));
            if (!options.length) return null;
            const label = language === 'en-US' ? t`US English` : language === 'en-GB' ? t`UK English` : t`Other English voices`;
            return <optgroup key={language} label={label}>{options.map(option =>
              <option key={option.id} value={`pocket:${option.id}`} disabled={!pocketVoiceAvailable(option.id, status)}>{option.name}</option>)}</optgroup>;
          })}
        </select>
      </label>
      <label className="rd-range-row"><span className="rd-setting-row"><Trans>Reading speed</Trans><output>{values.rate.toFixed(1)}×</output></span>
        <NativeSettingsSlider aria-label={t`Reading speed`} min={.6} max={2} step={.1} value={values.rate} onChange={event => change({ rate: Number(event.target.value) })}/>
      </label>
      <label className="rd-setting-row">
        <span className="rd-setting-label"><Trans>Follow spoken text</Trans></span>
        <input type="checkbox" checked={speech.followEnabled} onChange={event => speech.changeFollow(event.target.checked)}/>
      </label>
      <p className="rd-hint"><Trans>Scroll or select text to pause following. The footer arrow resumes it.</Trans></p>
      <p className="rd-hint"><Trans>Text stays on-device. Voice and speed changes apply the next time you start reading.</Trans></p>
    </>}
    <PocketPackControls speech={speech} />
  </section>;
}

function PocketPackControls({ speech }: { speech: ReaderSpeech }) {
  const [busy, setBusy] = useState<'install' | 'extra' | 'remove' | null>(null);
  const [error, setError] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  if (!speech.pocket) return <p className="rd-hint"><Trans>Pocket narration is available in the Windows desktop app.</Trans></p>;
  const { installed, supported, extra, expanded } = speech.pocket;

  async function update(kind: 'install' | 'extra' | 'remove') {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(kind);
    setError(false);
    speech.stop();
    try {
      if (kind === 'remove') await removePocket();
      else if (kind === 'extra') await installExtraPocket(controller.signal);
      else await installPocket(controller.signal);
      await speech.refreshPocket();
    } catch { if (!controller.signal.aborted) setError(true); }
    finally { task.current = null; setBusy(null); }
  }
  return <div className="rd-audio-pack">
    <strong><Trans>Pocket</Trans></strong>
    <p className="rd-hint">{!supported
      ? <Trans>This Windows PC cannot run the Pocket voice pack.</Trans>
      : installed
        ? extra && expanded
          ? <Trans>Choose a voice above and listen offline.</Trans>
          : extra
            ? <Trans>Add Bill, Javert, and Marius (3 MB) without downloading the model again.</Trans>
            : <Trans>Eve and Michael are installed. Add nine more English voices (10 MB) without downloading the model again.</Trans>
        : <Trans>Two US English voices for live reading. Download once (77 MB) and listen offline.</Trans>}</p>
    {busy ? <>
      <TaskProgress label={t`Updating Pocket voices`} stage={t`Updating Pocket voices`}/>
      {busy !== 'remove' && <button type="button" className="rd-audio-reset" onClick={() => task.current?.abort()}><Trans>Cancel Pocket download</Trans></button>}
    </> : supported && (installed
      ? <div className="rd-setting-actions">
        {!(extra && expanded) && <button type="button" onClick={() => void update('extra')}>{extra ? <Trans>Download 3 more voices</Trans> : <Trans>Download 9 more voices</Trans>}</button>}
        <button type="button" className="rd-audio-reset" onClick={() => void update('remove')}><Trans>Remove Pocket voices</Trans></button>
      </div>
      : <button type="button" onClick={() => void update('install')}><Trans>Download Pocket voices</Trans></button>)}
    {error && <p role="status" className="rd-hint"><Trans>Could not update Pocket voices. Check your connection and free space, then try again.</Trans></p>}
  </div>;
}
