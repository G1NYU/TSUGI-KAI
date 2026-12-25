import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiBookOpen, FiCommand, FiLayers, FiType } from 'react-icons/fi';
import { importNovelFont, listNovelFonts, novelFontId, novelFontStack, prepareNovelFont, removeNovelFont, type NovelFont } from './novel-reader-fonts';
import { NOVEL_READER_DEFAULTS, type NovelReaderPreferences } from './novel-reader-preferences';

export function novelReadingStyle(value: NovelReaderPreferences): CSSProperties {
  return {
    fontFamily: novelFontStack(value.font),
    fontSize: value.fontSize,
    fontWeight:value.weight,
    maxWidth: value.lineWidth + 'ch',
    lineHeight: value.lineHeight,
    textAlign: value.align,
    letterSpacing: value.letterSpacing ? value.letterSpacing + 'em' : undefined,
    wordSpacing: value.wordSpacing ? value.wordSpacing + 'em' : undefined,
    '--novel-paragraph-gap': value.paragraphGap + 'em',
    '--novel-first-line': value.indent + 'em',
    '--novel-extra-inset': value.inset + 'px',
    '--novel-custom-paper': value.customBg,
    '--novel-custom-ink': value.customFg,
    filter:value.brightness===100?undefined:`brightness(${value.brightness}%)`,
  } as CSSProperties;
}

function NovelPreferenceGroup({ inspector, children }: {inspector: boolean; children: ReactNode}) {
  return inspector ? <div className="tsugi-settings-section rd-novel-setting-panel">{children}</div> : <>{children}</>;
}

type Slider = 'fontSize' | 'lineWidth' | 'lineHeight' | 'paragraphGap' | 'letterSpacing' | 'wordSpacing' | 'indent' | 'inset' | 'brightness';
type Toggle = 'chapterKeys' | 'showProgress' | 'dropCap';
export function NovelReaderSettings({ value, onChange, onReset, preview = false, active = true, section }: {
  value: NovelReaderPreferences; onChange(value: NovelReaderPreferences): void; onReset?():void; preview?: boolean; active?: boolean;
  section?: 'type' | 'layout' | 'controls';
}) {
  const [fonts, setFonts] = useState<NovelFont[]>([]);
  const [fontsReady, setFontsReady] = useState(false);
  const [fontBusy, setFontBusy] = useState(false);
  const [fontError, setFontError] = useState('');
  const paperName = useId();
  const paperChoices = [
    { key:'app', label:t`Follow app` }, { key:'dark', label:t`Dark` }, { key:'warm', label:t`Warm dark` }, { key:'paper', label:t`Sepia` },
    { key:'light', label:t`Light` }, { key:'mist', label:t`Soft gray` },
  ] as const;
  const typeface = useRef<HTMLSelectElement>(null);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const customId = novelFontId(value.font);
  const currentFont = fonts.find(font => font.id === customId);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void listNovelFonts().then(list => {
      if (alive) { setFonts(list); setFontsReady(true); }
    }, () => {
      if (alive) { setFontError(t`Could not open fonts stored on this device.`); setFontsReady(true); }
    });
    return () => { alive = false; };
  }, [active]);
  function selectFont(font: NovelReaderPreferences['font']) {
    latest.current.onChange({ ...latest.current.value, font });
  }
  async function changeFont(font: NovelReaderPreferences['font']) {
    if (!novelFontId(font)) { selectFont(font); setFontError(''); return; }
    setFontBusy(true);
    setFontError('');
    try {
      await prepareNovelFont(font);
      selectFont(font);
    } catch { setFontError(t`Could not load this font. Try importing it again.`); }
    finally { setFontBusy(false); }
  }
  async function importFont(file: File) {
    setFontBusy(true);
    setFontError('');
    try {
      const font = await importNovelFont(file);
      setFonts(old => old.some(item => item.id === font.id) ? old : [...old, font].sort((a, b) => a.label.localeCompare(b.label)));
      selectFont(`upload-${font.id}`);
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : '';
      setFontError(code === 'font-size' ? t`Choose a font file up to 24 MB.` :
        code === 'font-format' ? t`Choose a valid TTF, OTF, or WOFF2 font.` :
        code === 'font-limit' ? t`The font library is full. Remove an uploaded font first.` :
        t`Could not store this font on the device.`);
    } finally { setFontBusy(false); }
  }
  async function removeFont(font: NovelFont) {
    setFontBusy(true);
    setFontError('');
    try {
      await removeNovelFont(font.id);
      setFonts(old => old.filter(entry => entry.id !== font.id));
      if (novelFontId(latest.current.value.font) === font.id) selectFont('app');
    } catch { setFontError(t`Could not remove this font.`); }
    finally {
      setFontBusy(false);
      requestAnimationFrame(() => { if (document.activeElement === document.body) typeface.current?.focus({ preventScroll: true }); });
    }
  }
  function range(key: Slider, label: string, min: number, max: number, step: number, unit: string) {
    const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    return <label className={section ? 'tsugi-novel-setting-row tsugi-settings-row' : 'tsugi-novel-setting-row'}>
      <span>{label}</span>
      <NativeSettingsSlider min={min} max={max} step={step} value={value[key]} tooltipLabel={value[key].toFixed(digits)+unit} aria-label={label}
        onChange={event => onChange({ ...value, [key]: Number(event.target.value) })}/>
      <output aria-hidden="true">{value[key].toFixed(digits)}{unit}</output>
    </label>;
  }
  function toggle(key: Toggle, label: string) {
    return <label className={section ? 'tsugi-novel-setting-row tsugi-novel-setting-toggle tsugi-settings-row' : 'tsugi-novel-setting-row tsugi-novel-setting-toggle'}>
      <span>{label}</span>
      <input type="checkbox" className="tsugi-settings-switch" checked={value[key]} onChange={event => onChange({ ...value, [key]: event.target.checked })}/>
    </label>;
  }
  return <div className="tsugi-novel-preferences" data-ui="novel-reader-settings" data-preview={preview||undefined} data-desk-section={section}>
    {preview&&<p className="tsugi-novel-feedback"><Trans>Set the defaults for chapters from Light Novel sources. For local EPUB and PDF files, use Books settings.</Trans></p>}
    <div className="tsugi-novel-setting-controls">
      {(!section||section==='type')&&<><NovelPreferenceGroup inspector={!!section}><fieldset className="tsugi-novel-setting-rows tsugi-novel-paper-group">
        <legend>{section&&<FiBookOpen aria-hidden/>}{section?<Trans>Page theme</Trans>:<Trans>Paper</Trans>}</legend>
        <div className="tsugi-novel-paper-choices">
          {paperChoices.map(({key,label})=><label key={key} className="tsugi-novel-paper-choice" data-paper-choice={key}>
            <input type="radio" name={paperName} value={key} checked={value.paper===key}
              onChange={()=>onChange({...value,paper:key})}/>
            <span className="tsugi-novel-paper-sample" aria-hidden="true"><Trans>Aa</Trans></span>
            <span>{label}</span>
          </label>)}
        </div>
        <div className="rd-setting-row tsugi-novel-custom-theme">
          <span><Trans>Custom colors</Trans></span>
          <button type="button" className="tsugi-read-action rd-outline" aria-pressed={value.paper==='custom'}
            onClick={()=>onChange({...value,paper:'custom'})}><Trans>Use custom</Trans></button>
        </div>
        <div className="rd-custom-colors tsugi-novel-custom-color-pickers">
          <label><Trans>Background</Trans> <input type="color" aria-label={t`Custom page background`} value={value.customBg}
            onChange={event=>onChange({...value,paper:'custom',customBg:event.target.value})}/></label>
          <label><Trans>Text</Trans> <input type="color" aria-label={t`Custom text color`} value={value.customFg}
            onChange={event=>onChange({...value,paper:'custom',customFg:event.target.value})}/></label>
        </div>
      </fieldset></NovelPreferenceGroup>
      <NovelPreferenceGroup inspector={!!section}><fieldset className="tsugi-novel-setting-rows">
        <legend>{section&&<FiType aria-hidden/>}<Trans>Typography</Trans></legend>
        <label className={section ? 'tsugi-novel-setting-row tsugi-settings-row' : 'tsugi-novel-setting-row'}><span><Trans>Typeface</Trans></span>
          <select className="tsugi-read-input tsugi-menu-select" aria-label={t`Typeface`} ref={typeface} value={value.font} disabled={fontBusy}
            onChange={event => void changeFont(event.target.value as NovelReaderPreferences['font'])}>
            <option value="app"><Trans>App font</Trans></option><option value="serif"><Trans>Serif</Trans></option>
            <option value="sans"><Trans>System sans</Trans></option>
            {customId&&!currentFont&&<option value={value.font} disabled>{fontsReady?t`Unavailable font`:t`Loading uploaded font…`}</option>}
            {fonts.length > 0 && <optgroup label={t`Uploaded fonts`}>
              {fonts.map(font => <option key={font.id} value={`upload-${font.id}`}>{font.label}</option>)}
            </optgroup>}
          </select>
        </label>
        {range('fontSize', t`Text size`, 14, 34, 1, ' px')}
        {section&&<div className="rd-preview-type" data-novel-paper={value.paper} style={{
          fontFamily:novelFontStack(value.font),fontWeight:value.weight,
          ...(value.paper==='custom'?{backgroundColor:value.customBg,color:value.customFg}:{}),
        }}>
          <span className="rd-aa" aria-hidden="true"><Trans>Aa</Trans></span>
          <span className="rd-sample-copy"><Trans>The sky had become a page.</Trans><small><Trans>Live text preview</Trans></small></span>
        </div>}
        <label className={section ? 'tsugi-novel-setting-row tsugi-settings-row' : 'tsugi-novel-setting-row'}><span><Trans>Font weight</Trans></span>
          <select className="tsugi-menu-select" value={value.weight} onChange={event=>onChange({...value,weight:Number(event.target.value) as NovelReaderPreferences['weight']})}>
            <option value={400}><Trans>Regular</Trans></option><option value={500}><Trans>Medium</Trans></option>
            <option value={600}><Trans>Semibold</Trans></option>
          </select>
        </label>
        {section&&<>{range('lineHeight', t`Line spacing`, 1.2, 2.2, 0.1, '')}
          {range('letterSpacing', t`Letter spacing`, 0, 0.12, 0.01, ' em')}
          {range('paragraphGap', t`Paragraph spacing`, 0, 1.8, 0.1, ' em')}
          {toggle('dropCap',t`Chapter drop cap`)}</>}
        <div className="tsugi-novel-font-upload">
          <div className="tsugi-novel-font-meta">
            <strong><Trans>Custom fonts</Trans></strong>
            <small><Trans>TTF, OTF or WOFF2, up to 24 MB. Stored on this device.</Trans></small>
          </div>
          <div className="tsugi-novel-font-actions">
            <label className="tsugi-read-action tsugi-novel-file-action tsugi-file-action">
              <input className="sr-only" type="file" aria-label={t`Upload font`} accept=".ttf,.otf,.woff2" disabled={fontBusy} onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void importFont(file);
              }}/>
              <span><Trans>Upload font</Trans></span>
            </label>
            {currentFont && <button className="tsugi-read-action" type="button" disabled={fontBusy}
              onClick={() => void removeFont(currentFont)}><Trans>Remove selected font</Trans></button>}
          </div>
          {fontError && <p className="tsugi-read-error" role="alert">{fontError}</p>}
          {fontsReady && customId && !currentFont && !fontBusy && !fontError &&
            <small><Trans>The saved font is missing on this device. Choose another or upload it again.</Trans></small>}
        </div>
      </fieldset></NovelPreferenceGroup></>}
      {(!section||section==='layout')&&<NovelPreferenceGroup inspector={!!section}><fieldset className="tsugi-novel-setting-rows">
        <legend>{section&&<FiLayers aria-hidden/>}{section?<Trans>Page geometry</Trans>:<Trans>Layout</Trans>}</legend>
        {range('lineWidth', t`Line width`, 36, 90, 1, ' ch')}
        {!section&&<>{range('lineHeight', t`Line spacing`, 1.2, 2.2, 0.1, '')}
          {range('paragraphGap', t`Paragraph spacing`, 0, 1.8, 0.1, ' em')}
          {toggle('dropCap',t`Chapter drop cap`)}</>}
        <label className={section ? 'tsugi-novel-setting-row tsugi-settings-row' : 'tsugi-novel-setting-row'}><span><Trans>Text alignment</Trans></span>
          <select className="tsugi-read-input tsugi-menu-select" aria-label={t`Text alignment`} value={value.align} onChange={event => onChange({ ...value, align: event.target.value as NovelReaderPreferences['align'] })}>
            <option value="start"><Trans>Start</Trans></option><option value="justify"><Trans>Justified</Trans></option>
            <option value="center"><Trans>Centered</Trans></option>
          </select>
        </label>
        <details className="tsugi-novel-fine-type">
          <summary><Trans>Fine typography and margins</Trans></summary>
          {!section&&range('letterSpacing', t`Letter spacing`, 0, 0.12, 0.01, ' em')}
          {range('wordSpacing', t`Word spacing`, 0, 0.32, 0.02, ' em')}
          {range('indent', t`First-line indent`, 0, 3, 0.1, ' em')}
          {range('inset', t`Extra side margins`, 0, 48, 1, ' px')}
        </details>
        {range('brightness', t`Page brightness`, 50, 110, 5, '%')}
      </fieldset></NovelPreferenceGroup>}
      {(!section||section==='controls')&&<NovelPreferenceGroup inspector={!!section}><fieldset className="tsugi-novel-setting-rows">
        <legend>{section&&<FiCommand aria-hidden/>}<Trans>Reading tools</Trans></legend>
        {toggle('showProgress', t`Show chapter progress`)}
        {toggle('chapterKeys', t`Use left and right arrows to change chapters`)}
        <p className="tsugi-novel-tool-hint"><Trans>Open Reading tools in a chapter to start auto-scroll or turn on the reading ruler.</Trans></p>
      </fieldset></NovelPreferenceGroup>}
      {(!section||onReset)&&<button className="tsugi-read-action tsugi-novel-reset" type="button" disabled={fontBusy}
        onClick={() => { setFontError(''); if(onReset)onReset();else onChange({ ...NOVEL_READER_DEFAULTS }); }}>
        {onReset?<Trans>Reset this novel to defaults</Trans>:<Trans>Reset Light Novel settings</Trans>}
      </button>}
    </div>
    {preview && <aside className="tsugi-novel-setting-preview">
      <header><h3><Trans>Live preview</Trans></h3><small><Trans>Sample chapter</Trans></small></header>
      <div className="tsugi-lnreader-copy" data-novel-paper={value.paper} data-novel-font={value.font} data-novel-dropcap={value.dropCap||undefined} style={novelReadingStyle(value)}>
        <h4><Trans>A window in the rain</Trans></h4>
        <p><Trans>The last light lingered in the window. She turned the page and let the quiet settle in.</Trans></p>
        <p><Trans>By the time the rain began, the house was still.</Trans></p>
      </div>
    </aside>}
  </div>;
}
