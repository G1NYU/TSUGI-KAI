import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { t } from '@lingui/core/macro';
import { type ReactNode } from 'react';
import { FiBookOpen, FiLayers, FiType } from 'react-icons/fi';
import { Trans } from '@lingui/react/macro';
import { EPUB_CUSTOM_WIDTH, EPUB_DEFAULTS, PDF_DEFAULTS, type BookReaderPreferences, type EbookTone } from './book-reader-preferences';

function BookPreferenceGroup({ inspector, children }: {inspector: boolean; children: ReactNode}) {
  return inspector ? <section className="tsugi-settings-section rd-book-setting-panel">{children}</section> : <>{children}</>;
}

function PaperOptions() {
  return <>
    <option value="app"><Trans>Follow app</Trans></option>
    <option value="dark"><Trans>Dark</Trans></option>
    <option value="warm"><Trans>Warm dark</Trans></option>
    <option value="paper"><Trans>Sepia</Trans></option>
    <option value="light"><Trans>Light</Trans></option>
  </>;
}

export type BookReaderSettingsSection = 'type' | 'layout' | 'presets';

function PaperSwatches({ value, onChange }: { value: EbookTone; onChange(value: EbookTone): void }) {
  const tones = [
    { key: 'app', label: t`Follow app` }, { key: 'dark', label: t`Dark` }, { key: 'warm', label: t`Warm dark` },
    { key: 'paper', label: t`Sepia` }, { key: 'light', label: t`Light` },
  ] as const;
  return <div className="rd-book-swatches" role="group" aria-label={t`Paper`}>
    {tones.map(tone => <button key={tone.key} type="button" className="rd-book-swatch" data-tone={tone.key} aria-pressed={tone.key===value}
      onClick={() => onChange(tone.key)}><span aria-hidden="true"><Trans>Aa</Trans></span>{tone.label}</button>)}
  </div>;
}

export function BookReaderSettings({ format, value, onChange, onResetToDefaults, section }: {
  format: 'epub' | 'pdf';
  value: BookReaderPreferences;
  onChange(next: BookReaderPreferences): void;
  onResetToDefaults?: () => void;
  section?: BookReaderSettingsSection;
}) {
  const { epub, pdf } = value;
  const { customWidth } = epub;
  const setEpub = (patch: Partial<typeof epub>) => onChange({ ...value, epub: { ...epub, ...patch } });
  const setPdf = (patch: Partial<typeof pdf>) => onChange({ ...value, pdf: { ...pdf, ...patch } });
  const show = (part:BookReaderSettingsSection) => !section || section===part;
  const heading = section ? 'tsugi-book-settings-group tsugi-settings-section-header' : 'tsugi-book-settings-group';
  const selectClassName = 'tsugi-read-input tsugi-menu-select';
  const row = section ? 'tsugi-settings-row' : undefined;
  return format === 'epub' ? <>
    {section==='type'&&<BookPreferenceGroup inspector><h3 className={heading}><FiBookOpen aria-hidden/><Trans>Page theme</Trans></h3><PaperSwatches value={epub.tone} onChange={tone=>setEpub({tone})}/></BookPreferenceGroup>}
    {show('type')&&<BookPreferenceGroup inspector={!!section}>
    <h3 className={heading}>{section?<><FiType aria-hidden/><Trans>Typography</Trans></>:<Trans>Text</Trans>}</h3>
    <label className={row}><span><Trans>Font size</Trans></span><NativeSettingsSlider min={12} max={42} value={epub.font} onChange={event => setEpub({ font: Number(event.target.value) })}/><span className="tsugi-book-value" aria-hidden="true">{epub.font} px</span></label>
    <label className={row}><span><Trans>Typeface</Trans></span><select className={selectClassName} value={epub.family} onChange={event => setEpub({ family: event.target.value as typeof epub.family })}><option value="serif"><Trans>Serif</Trans></option><option value="sans"><Trans>Sans-serif</Trans></option><option value="publisher"><Trans>Publisher font</Trans></option></select></label>
    {section==='type'&&<div className="rd-book-type-preview" data-tone={epub.tone} style={{fontFamily:epub.family==='sans'?'system-ui, sans-serif':'Georgia, serif',fontSize:Math.min(28,epub.font),lineHeight:epub.line,fontWeight:epub.fontWeight??undefined,letterSpacing:epub.letterSpacing??undefined}}>
      <span aria-hidden="true"><Trans>Aa</Trans></span><p><Trans>Live text preview</Trans></p>
    </div>}
    <label className={row}><span><Trans>Line spacing</Trans></span><NativeSettingsSlider min={1.35} max={2.15} step={0.05} value={epub.line} onChange={event => setEpub({ line: Number(event.target.value) })}/><span className="tsugi-book-value" aria-hidden="true">{epub.line.toFixed(2)}</span></label>
    <label className={row}><span><Trans>Paragraph spacing</Trans></span><select className={selectClassName} value={epub.paragraphSpacing ?? ''} onChange={event => setEpub({ paragraphSpacing: event.target.value === '' ? null : Number(event.target.value) })}>
      <option value=""><Trans>Publisher default</Trans></option>
      <option value="0"><Trans>None</Trans></option>
      <option value="0.35"><Trans>Compact</Trans></option>
      <option value="0.6"><Trans>Balanced</Trans></option>
      <option value="0.9"><Trans>Roomy</Trans></option>
      <option value="1.2"><Trans>Extra room</Trans></option>
    </select></label>
    {section==='type'&&<>
      <label className={row}><span><Trans>Font weight</Trans></span><select className={selectClassName} value={epub.fontWeight??''}
        onChange={event=>setEpub({fontWeight:event.target.value===''?null:Number(event.target.value) as typeof epub.fontWeight})}>
        <option value=""><Trans>Publisher default</Trans></option><option value="400"><Trans>Regular</Trans></option>
        <option value="500"><Trans>Medium</Trans></option><option value="600"><Trans>Semibold</Trans></option>
      </select></label>
      <label className={row}><span><Trans>Letter spacing</Trans></span><NativeSettingsSlider min={-.5} max={2} step={.1} value={epub.letterSpacing??0}
        onChange={event=>setEpub({letterSpacing:Number(event.target.value)})}/><span className="tsugi-book-value" aria-hidden="true">{(epub.letterSpacing??0).toFixed(1)} px</span></label>
      <label className={row}><span><Trans>Indent paragraphs</Trans></span><input type="checkbox" className="tsugi-settings-switch" checked={epub.indentParagraphs} onChange={event=>setEpub({indentParagraphs:event.target.checked})}/></label>
      <label className={row}><span><Trans>Chapter drop cap</Trans></span><input type="checkbox" className="tsugi-settings-switch" checked={epub.dropCap} onChange={event=>setEpub({dropCap:event.target.checked})}/></label>
    </>}
    <label className={row}><span><Trans>Text alignment</Trans></span><select className={selectClassName} value={epub.alignment} onChange={event => setEpub({ alignment: event.target.value as typeof epub.alignment })}><option value="publisher"><Trans>Publisher default</Trans></option><option value="start"><Trans>Align to start</Trans></option><option value="justify"><Trans>Justified</Trans></option></select></label>
</BookPreferenceGroup>}
    {show('layout')&&<BookPreferenceGroup inspector={!!section}>
    <h3 className={heading}>{section&&<FiLayers aria-hidden/>}<Trans>Page</Trans></h3>
    <label className={row}><span><Trans>Reading width</Trans></span><select className={selectClassName} value={epub.measure} onChange={event => setEpub({ measure: event.target.value as typeof epub.measure })}><option value="narrow"><Trans>Narrow</Trans></option><option value="balanced"><Trans>Balanced</Trans></option><option value="wide"><Trans>Wide</Trans></option><option value="custom"><Trans>Custom</Trans></option></select></label>
    {epub.measure === 'custom' && <label className={row}>
      <span><Trans>Maximum width</Trans></span>
      <NativeSettingsSlider min={EPUB_CUSTOM_WIDTH.min} max={EPUB_CUSTOM_WIDTH.max} step={EPUB_CUSTOM_WIDTH.step} value={customWidth}
        aria-valuetext={t`${customWidth} pixels`} onChange={event => setEpub({ customWidth: Number(event.target.value) })}/>
      <span className="tsugi-book-value tsugi-book-width-value" aria-hidden="true">{customWidth} px</span>
    </label>}
    <label className={row}><span><Trans>Page margins</Trans></span><select className={selectClassName} value={epub.pageMargin ?? ''} onChange={event => setEpub({ pageMargin: event.target.value === '' ? null : Number(event.target.value) })}>
      <option value=""><Trans>Default</Trans></option>
      {[8,16,24,32,48,64].map(value => <option key={value} value={value}>{value} px</option>)}
    </select></label>
    <label className={row}><span><Trans>Page layout</Trans></span><select className={selectClassName} value={epub.flow==='scrolled'?'scrolled':epub.columns===2?'spread':'paginated'} onChange={event=>{
      const layout=event.target.value;setEpub({flow:layout==='scrolled'?'scrolled':'paginated',columns:layout==='spread'?2:1});
    }}><option value="paginated"><Trans>Paginated</Trans></option><option value="spread"><Trans>Two-page spread</Trans></option><option value="scrolled"><Trans>Continuous scroll</Trans></option></select></label>
    {!section&&<label className={row}><span><Trans>Paper</Trans></span><select className={selectClassName} value={epub.tone} onChange={event => setEpub({ tone: event.target.value as EbookTone })}><PaperOptions/></select></label>}</BookPreferenceGroup>}
    {show('presets')&&<button type="button" className="tsugi-read-action tsugi-book-reset" onClick={onResetToDefaults ?? (() => onChange({ ...value, epub: { ...EPUB_DEFAULTS } }))}>{onResetToDefaults ? <Trans>Use reading defaults</Trans> : <Trans>Reset text and layout</Trans>}</button>}
  </> : <>
    {show('layout')&&<>
    <BookPreferenceGroup inspector={!!section}>
    {section&&<h3 className={heading}><FiLayers aria-hidden/><Trans>Page</Trans></h3>}
    <label className={row}><span><Trans>Page fit</Trans></span><select className={selectClassName} value={pdf.fit} onChange={event => setPdf({ fit: event.target.value as typeof pdf.fit })}>
      <option value="width"><Trans>Fit width</Trans></option>
      <option value="page"><Trans>Fit page</Trans></option>
      <option value="actual"><Trans>Actual size</Trans></option>
      <option value="custom"><Trans>Custom zoom</Trans></option>
    </select></label>
    {pdf.fit === 'custom' && <label className={row}><span><Trans>Zoom</Trans></span><NativeSettingsSlider min={50} max={200} step={5} value={pdf.zoom} onChange={event => setPdf({ zoom: Number(event.target.value) })}/><span className="tsugi-book-value" aria-hidden="true">{pdf.zoom}%</span></label>}
    <label className={row}><span><Trans>Rotation</Trans></span><select className={selectClassName} value={pdf.rotation} onChange={event => setPdf({ rotation: Number(event.target.value) as typeof pdf.rotation })}>
      <option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option>
    </select></label>
    </BookPreferenceGroup>
    {section?<BookPreferenceGroup inspector><h3 className={heading}><FiBookOpen aria-hidden/><Trans>Background</Trans></h3><PaperSwatches value={pdf.tone} onChange={tone=>setPdf({tone})}/></BookPreferenceGroup>
      :<label className={row}><span><Trans>Background</Trans></span><select className={selectClassName} value={pdf.tone} onChange={event => setPdf({ tone: event.target.value as EbookTone })}><PaperOptions/></select></label>}</>}
    {show('presets')&&<button type="button" className="tsugi-read-action tsugi-book-reset" onClick={onResetToDefaults ?? (() => onChange({ ...value, pdf: { ...PDF_DEFAULTS } }))}>{onResetToDefaults ? <Trans>Use reading defaults</Trans> : <Trans>Reset PDF display</Trans>}</button>}
  </>;
}
