import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { BrushSearch as FiSearch } from '@/components/tsugi-icons';
import { SearchAction } from '@/components/shell/search-controls';
import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiColumns, FiCommand, FiCompass, FiEye, FiFile, FiLayers, FiMaximize, FiMinus, FiPlus, FiRotateCw, FiSliders, FiX } from 'react-icons/fi';
import { READER_DEFAULTS, DEFAULT_READER_GAP, DEFAULT_READER_SCROLL, normalizeReaderPreferences, readReaderScroll, saveReaderScroll, type ReaderPreferences } from './reader-preferences';
import { findReaderSettings } from './reader-settings-search';
import { DEFAULT_READER_SHORTCUTS, availableReaderShortcutKeys, assignReaderShortcut, readReaderShortcuts, saveReaderShortcuts, readerKeycap, type ReaderShortcutAction, type ReaderShortcuts } from './reader-shortcuts';
import { ReaderCatSetting } from '@/components/reading-cat';

type Props = { value: ReaderPreferences; onChange(value: ReaderPreferences): void; onClose?: () => void; initialQuery?: string;
  titleScope?: { enabled: boolean; onChange(enabled: boolean): void } };
export function ReaderSettings({ value, onChange, onClose, titleScope, initialQuery = '' }: Props) {
  const [section, setSection] = React.useState<'pages' | 'look' | 'controls' | 'filters'>('pages');
  const [query, setQuery] = React.useState(initialQuery);
  const [scrollDistance, setScrollDistance] = React.useState(readReaderScroll);
  const [scrollError, setScrollError] = React.useState(false);
  const [bindings,setBindings]=React.useState(readReaderShortcuts);
  const [shortcutError,setShortcutError]=React.useState(false);
  const shortcutRows: {action:ReaderShortcutAction;label:string}[]=[
    {action:'pageLeft',label:t({ id: "Page left (reading direction)", message: "Page left (reading direction)" })},{action:'pageRight',label:t({ id: "Page right (reading direction)", message: "Page right (reading direction)" })},
    {action:'previousChapter',label:t({ id: "Previous chapter", message: "Previous chapter" })},{action:'nextChapter',label:t({ id: "Next chapter", message: "Next chapter" })},
    {action:'scrollUp',label:t({ id: "Scroll up", message: "Scroll up" })},{action:'scrollDown',label:t({ id: "Scroll down", message: "Scroll down" })},
    {action:'viewportUp',label:t({ id: "Page up", message: "Page up" })},{action:'viewportDown',label:t({ id: "Page down", message: "Page down" })},
    {action:'firstPage',label:t({ id: "First page", message: "First page" })},{action:'lastPage',label:t({ id: "Last page", message: "Last page" })},
    {action:'zoomIn',label:t({ id: "Zoom in", message: "Zoom in" })},{action:'zoomOut',label:t({ id: "Zoom out", message: "Zoom out" })},{action:'resetZoom',label:t({ id: "Reset page size", message: "Reset page size" })},
    {action:'focus',label:t({ id: "Focus mode", message: "Focus mode" })},{action:'settings',label:t({ id: "Settings", message: "Settings" })},{action:'chapters',label:t({ id: "Chapter list", message: "Chapter list" })},
  ];
  const shortcutGroups = [
    { id: 'pages', label: t({ id: 'Reader shortcut page and chapter navigation', message: 'Pages and chapters' }), rows: shortcutRows.slice(0, 4) },
    { id: 'scroll', label: t({ id: 'Reader shortcut scrolling and position', message: 'Scrolling and position' }), rows: shortcutRows.slice(4, 10) },
    { id: 'view', label: t({ id: 'Reader shortcut view and panels', message: 'View and panels' }), rows: shortcutRows.slice(10) },
  ];
  const updateShortcuts=(next:ReaderShortcuts|null)=>{
    if(!next||!saveReaderShortcuts(next)){setShortcutError(true);return;}
    setBindings(readReaderShortcuts());setShortcutError(false);
  };
  const updateScroll = (distance: number) => {
    if (!saveReaderScroll(distance)) { setScrollError(true); return; }
    setScrollDistance(readReaderScroll()); setScrollError(false);
  };
  const search = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (initialQuery) search.current?.focus(); }, [initialQuery]);
  const change = (patch: Partial<ReaderPreferences>) => onChange(normalizeReaderPreferences({ ...value, ...patch }));
  const tabs = [{ id: 'pages' as const, label: t({ id: "Pages", message: "Pages" }) }, { id: 'look' as const, label: t({ id: "Appearance", message: "Appearance" }) }, { id: 'controls' as const, label: t({ id: "Controls", message: "Controls" }) }, { id: 'filters' as const, label: t({ id: "Page filters", message: "Page filters" }) }];
  const modes = [{ id: 'scroll' as const, label: t({ id: "Scroll", message: "Scroll" }), hint: t({ id: "Long strip", message: "Long strip" }), Icon: FiLayers }, { id: 'single' as const, label: t({ id: "Single", message: "Single" }), hint: t({ id: "One page", message: "One page" }), Icon: FiFile }, { id: 'spread' as const, label: t({ id: "Spread", message: "Spread" }), hint: t({ id: "Two pages", message: "Two pages" }), Icon: FiColumns }];
  const rotations = [
    { degrees: undefined, label: t({ id: 'Reader artwork rotation original', message: 'Original' }) },
    { degrees: 90 as const, label: '90°' }, { degrees: 180 as const, label: '180°' }, { degrees: 270 as const, label: '270°' },
  ];
  const vertical = t({ id: 'Paged vertically', message: 'Top to bottom' });
  const clickLabel = t({ id: 'Page-edge clicks', message: 'Page-edge clicks' });
  const clickHint = t({ id: 'Page-edge click help', message: 'Click near a page edge to turn. Follows the reading direction.' });
  const spreadLayoutLabel = t({ id: 'Reader spread layout', message: 'Pages per spread' });
  const spreadOptions = [
    { layout: undefined, label: t({ id: 'Reader two-page spreads', message: 'Two pages' }) },
    { layout: 'three' as const, label: t({ id: 'Reader three-page spreads', message: 'Three pages' }) },
    { layout: 'adaptive' as const, label: t({ id: 'Reader adaptive spreads', message: 'Fit to window' }) },
  ];
  const spreadHelp = t({ id: 'Reader spread layout help', message: 'Show more pages on wide windows. Three-page and automatic layouts use one page in narrow windows.' });
  const coverLabel = t({ id: 'First page alone', message: 'Show the first page on its own' });
  const coverHint = t({ id: 'Reader cover pairing help', message: 'Start pairing pages after the cover.' });
  const brightness = t({ id: 'Reader artwork brightness', message: 'Brightness' });
  const contrast = t({ id: 'Reader artwork contrast', message: 'Contrast' });
  const grayscale = t({ id: 'Reader grayscale artwork', message: 'Grayscale' });
  const invert = t({ id: 'Reader invert artwork', message: 'Invert colors' });
  const rotationLabel = t({ id: 'Reader artwork rotation', message: 'Rotate page artwork' });
  const rotationHint = t({ id: 'Reader artwork rotation help', message: 'Changes the pages, not the window. Applies to single pages and spreads.' });
  const gapLabel = t({ id: 'Long strip gap size', message: 'Gap between pages' });
  const filterHint = t({ id: 'Reader filters affect artwork only', message: 'These adjustments change the page artwork, not the rest of the app.' });
  const pagedVertical = value.mode === 'single' && value.verticalPages;
  const groups = [
    { id: 'layout', section: 'pages', text: [t({ id: 'Reading layout', message: 'Reading layout' }), ...modes.flatMap(mode => [mode.label, mode.hint])] },
    { id: 'direction', section: 'pages', text: [t({ id: 'Reading direction', message: 'Reading direction' }), t({ id: 'Left to right', message: 'Left to right' }), t({ id: 'Right to left', message: 'Right to left' }), t({ id: 'Scroll reads from top to bottom.', message: 'Scroll reads from top to bottom.' }), vertical] },
    { id: 'spread-layout', section: 'pages', text: [spreadLayoutLabel, spreadHelp, ...spreadOptions.map(option => option.label)] },
    { id: 'cover-first', section: 'pages', text: [coverLabel, coverHint] },
    { id: 'rotation', section: 'pages', text: [rotationLabel, rotationHint] },
    { id: 'size', section: 'pages', text: [t({ id: 'Page size', message: 'Page size' }), t({ id: 'Fit width', message: 'Fit width' }), t({ id: 'Fit height', message: 'Fit height' }), t({ id: 'Original', message: 'Original' }), t({ id: 'Zoom in', message: 'Zoom in' }), t({ id: 'Zoom out', message: 'Zoom out' }), t({ id: 'Page width', message: 'Page width' }), t({ id: 'Reset page size', message: 'Reset page size' })] },
    { id: 'spacing', section: 'pages', text: [t({ id: 'Page spacing', message: 'Page spacing' }), t({ id: 'Leave a small gap between images.', message: 'Leave a small gap between images.' }), gapLabel] },
    { id: 'background', section: 'look', text: [t({ id: 'Reader background', message: 'Reader background' }), t({ id: 'Black', message: 'Black' }), t({ id: 'Graphite', message: 'Graphite' }), t({ id: 'Paper', message: 'Paper' })] },
    { id: 'focus', section: 'look', text: [t({ id: 'Focus mode', message: 'Focus mode' }), t({ id: 'Hide navigation until you move the pointer to the top or bottom, or use the focus shortcut.', message: 'Hide navigation until you move the pointer to the top or bottom, or use the focus shortcut.' })] },
    { id: 'mascot', section: 'look', text: [t({ id: 'Reading cat', message: 'Reading cat' }), t({ id: 'Animated mascot for manga and books', message: 'Animated mascot for manga and books' })] },
    { id: 'filters', section: 'filters', text: [brightness, contrast, grayscale, invert, filterHint] },
    { id: 'click-zones', section: 'controls', text: [clickLabel, clickHint] },
    { id: 'resume', section: 'controls', text: [t({ id: 'Resume reading', message: 'Resume reading' }), t({ id: 'Open a chapter at the last saved page.', message: 'Open a chapter at the last saved page.' })] },
    { id: 'continuous', section: 'controls', text: [t({ id: 'Continuous reading', message: 'Continuous reading' }), t({ id: 'Open the next chapter after reaching the end of a scroll chapter.', message: 'Open the next chapter after reaching the end of a scroll chapter.' })] },
    { id: 'wheel', section: 'controls', text: [t({ id: 'Ctrl + scroll to zoom', message: 'Ctrl + scroll to zoom' }), t({ id: 'Adjust page width without opening settings.', message: 'Adjust page width without opening settings.' })] },
    { id: 'scroll-distance', section: 'controls', text: [t({ id: 'Keyboard scroll distance', message: 'Keyboard scroll distance' }), t({ id: 'Applies to all titles on this device.', message: 'Applies to all titles on this device.' })] },
    { id: 'shortcuts', section: 'controls', text: [t({ id: 'Keyboard shortcuts', message: 'Keyboard shortcuts' }), t({ id: 'Page navigation', message: 'Page navigation' }), t({ id: 'Previous chapter', message: 'Previous chapter' }), t({ id: 'Next chapter', message: 'Next chapter' }), t({ id: 'Chapter list', message: 'Chapter list' }), t({ id: 'Scroll', message: 'Scroll' }), t({ id: 'First or last page', message: 'First or last page' }), t({ id: 'Zoom in', message: 'Zoom in' }), t({ id: 'Focus mode', message: 'Focus mode' }), t({ id: 'Settings', message: 'Settings' }), t({ id: 'Close panel or reader', message: 'Close panel or reader' }), t({ id: 'Esc', message: 'Esc' }), ...shortcutRows.map(row=>row.label)] },
    { id: 'reset', section: 'all', text: [titleScope?.enabled ? t({ id: 'Reset to global settings', message: 'Reset to global settings' }) : t({ id: 'Reset reader defaults', message: 'Reset reader defaults' })] },
  ];
  const searching = query.trim().length > 0;
  const matches = new Set(findReaderSettings(groups.map(group => ({ ...group, text: [...group.text, tabs.find(tab => tab.id === group.section)?.label || ''] })), query));
  const show = (id: string) => searching ? matches.has(id) : groups.some(group => group.id === id && (group.section === section || group.section === 'all'));
  const matchingCount = matches.size;
  const clearSearch = () => { setQuery(''); search.current?.focus(); };
  const rate = (label: string, current: number, min: number, max: number, unit: string, callback: (next: number) => void) => <label className="tsugi-reader-filter-range"><span>{label}</span><NativeSettingsSlider min={min} max={max} value={current} tooltipLabel={current + unit} aria-label={label} aria-valuetext={current + unit} onChange={event => callback(Number(event.target.value))} /><output aria-hidden>{current}{unit}</output></label>;
  const toggle = (id: string | undefined, label: string, description: string, checked: boolean, update: (next: boolean) => void, disabled = false) => <label data-reader-setting={id} className={onClose ? 'tsugi-reader-setting-toggle tsugi-settings-row' : 'tsugi-reader-setting-toggle'}><span><strong>{label}</strong><small>{description}</small></span><input className="tsugi-settings-switch" type="checkbox" checked={checked} disabled={disabled} onChange={(event) => update(event.target.checked)} /></label>;
  return <div className="tsugi-reader-settings-content" data-ui="reader-settings">
    <div className="tsugi-reader-settings-title"><h3><Trans id="Reader settings">Reader settings</Trans></h3>{onClose && <button type="button" className="tsugi-reader-icon tsugi-reader-preferences-close" data-focus="own" onClick={onClose} aria-label={t({ id: "Close settings", message: "Close settings" })}><FiX /></button>}</div>
    {titleScope && <div className={onClose ? 'tsugi-settings-section tsugi-reader-setting-scope' : 'mb-2 space-y-2'} data-ui="reader-preference-scope">
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        <span><Trans id="Use settings for this title">Use settings for this title</Trans></span>
        <input type="checkbox" className={onClose ? 'tsugi-settings-switch' : undefined} checked={titleScope.enabled} onChange={event => titleScope.onChange(event.target.checked)} style={{ accentColor: 'var(--tsugi-accent)' }} />
      </label>
      <p className="text-xs text-[--tsugi-muted]">{titleScope.enabled ? <Trans id="Changes apply only to this title. Turn off to inherit current global settings.">Changes apply only to this title. Turn off to inherit current global settings.</Trans> : <Trans id="Changes apply to all titles using global reader settings.">Changes apply to all titles using global reader settings.</Trans>}</p>
    </div>}
    <div data-tsugi-search="compact" data-search-inline-action>
      <FiSearch aria-hidden/>
      <input ref={search} type="text" role="searchbox" className="tsugi-read-input min-w-0 flex-1" value={query} maxLength={120} aria-label={t({ id: 'Search reader settings', message: 'Search reader settings' })} placeholder={t({ id: 'Search reader settings', message: 'Search reader settings' })} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); clearSearch(); } }} />
      {query && <SearchAction action="dismiss" label={t({ id: 'Clear settings search', message: 'Clear settings search' })} onClick={clearSearch}/>}
    </div>
    <nav className="tsugi-read-subnav" data-selection-glide="border" aria-label={t({ id: "Reader settings sections", message: "Reader settings sections" })}>{tabs.map((tab) => <button key={tab.id} aria-current={section === tab.id ? 'page' : undefined} onClick={() => { setSection(tab.id); setQuery(''); }}>{tab.label}</button>)}<SelectionGlide kind="border" selection={section} keyboard/></nav>
    {searching && <p className="text-sm text-[--tsugi-muted]" role="status">{matchingCount ? <><Trans id="Matching settings">Matching settings</Trans> <span data-count-badge="compact">{matchingCount}</span></> : <Trans id="No reader settings match this search.">No reader settings match this search.</Trans>}</p>}
    {show('layout') && <div data-reader-setting="layout" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiLayers aria-hidden/>}<Trans id="Reading layout">Reading layout</Trans></h4><div className="tsugi-reader-layout-options">{modes.map(({ id, label, hint, Icon }) => <button key={id} type="button" aria-pressed={value.mode === id} onClick={() => change({ mode: id })}><Icon /><strong>{label}</strong><small>{hint}</small></button>)}</div></div>}
    {show('direction') && <div data-reader-setting="direction" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiCompass aria-hidden/>}<Trans id="Reading direction">Reading direction</Trans></h4><div className={onClose ? 'tsugi-reader-choice tsugi-settings-inset' : 'tsugi-reader-choice'}><button aria-pressed={value.mode !== 'scroll' && !value.rtl && !pagedVertical} disabled={value.mode === 'scroll'} onClick={() => change({ rtl: false, verticalPages: undefined })}><Trans id="Left to right">Left to right</Trans></button><button aria-pressed={value.mode !== 'scroll' && value.rtl && !pagedVertical} disabled={value.mode === 'scroll'} onClick={() => change({ rtl: true, verticalPages: undefined })}><Trans id="Right to left">Right to left</Trans></button><button aria-pressed={value.mode === 'single' && !!value.verticalPages} disabled={value.mode !== 'single'} onClick={() => change({ verticalPages: true })}>{vertical}</button></div>{value.mode === 'scroll' ? <small><Trans id="Scroll reads from top to bottom.">Scroll reads from top to bottom.</Trans></small> : value.mode === 'single' && value.verticalPages ? <small><Trans id="Up and down turn one page at a time.">Up and down turn one page at a time.</Trans></small> : null}</div>}
    {show('spread-layout') && (value.mode === 'spread' || searching) && <div data-reader-setting="spread-layout" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}>
      <h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiColumns aria-hidden/>}{spreadLayoutLabel}</h4><small>{spreadHelp}</small>
      <div className={onClose ? 'tsugi-reader-choice tsugi-settings-inset' : 'tsugi-reader-choice'}>{spreadOptions.map(({layout, label}) => <button key={layout ?? 'two'} type="button" disabled={value.mode !== 'spread'}
        aria-pressed={value.spreadLayout === layout} onClick={() => change({ spreadLayout: layout })}>{label}</button>)}</div>
    </div>}
    {show('cover-first') && (value.mode === 'spread' || searching) && toggle('cover-first', coverLabel, coverHint, !!value.coverFirst, enabled => change({ coverFirst: enabled ? true : undefined }), value.mode !== 'spread')}
    {show('rotation') && <div data-reader-setting="rotation" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiRotateCw aria-hidden/>}{rotationLabel}</h4><small>{rotationHint}</small><div className={onClose ? 'tsugi-reader-choice tsugi-settings-inset' : 'tsugi-reader-choice'}>{rotations.map(({degrees, label}) => <button key={degrees ?? 0} type="button" disabled={value.mode === 'scroll'} aria-pressed={value.rotation === degrees} onClick={() => change({ rotation: degrees })}>{label}</button>)}</div></div>}
    {show('size') && <div data-reader-setting="size" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiMaximize aria-hidden/>}<Trans id="Page size">Page size</Trans></h4><div className={onClose ? 'tsugi-reader-choice tsugi-settings-inset' : 'tsugi-reader-choice'}><button aria-pressed={value.fit === 'width' || value.mode === 'scroll'} onClick={() => change({ fit: 'width' })}><Trans id="Fit width">Fit width</Trans></button><button disabled={value.mode === 'scroll'} aria-pressed={value.fit === 'height' && value.mode !== 'scroll'} onClick={() => change({ fit: 'height' })}><Trans id="Fit height">Fit height</Trans></button><button disabled={value.mode === 'scroll'} aria-pressed={value.fit === 'original' && value.mode !== 'scroll'} onClick={() => change({ fit: 'original' })}><Trans id="Original">Original</Trans></button></div><div className="tsugi-reader-zoom"><button className="tsugi-reader-icon" aria-label={t({ id: "Zoom out", message: "Zoom out" })} onClick={() => change({ width: Math.max(25, value.width - 5) })}><FiMinus /></button><button className="tsugi-reader-icon" aria-label={t({ id: "Zoom in", message: "Zoom in" })} onClick={() => change({ width: Math.min(100, value.width + 5) })}><FiPlus /></button><strong>{value.width}%</strong><NativeSettingsSlider min={25} max={100} step={5} value={value.width} aria-label={t({ id: "Page width", message: "Page width" })} onChange={(event) => change({ width: Number(event.target.value) })} /></div><button className="tsugi-reader-link" onClick={() => change({ width: READER_DEFAULTS.width })}><Trans id="Reset page size">Reset page size</Trans></button></div>}
    {show('spacing') && <div data-reader-setting="spacing" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}>
      {toggle(undefined, t({ id: "Page spacing", message: "Page spacing" }), t({ id: "Leave a small gap between images.", message: "Leave a small gap between images." }), value.gap, gap => change({ gap }))}
      {value.gap && rate(gapLabel, value.gapSize ?? DEFAULT_READER_GAP, 4, 48, ' px', gapSize => change({ gapSize }))}
    </div>}
    {show('background') && <div data-reader-setting="background" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiEye aria-hidden/>}<Trans id="Reader background">Reader background</Trans></h4><div className="tsugi-reader-layout-options">{([{ id: 'black', label: t({ id: "Black", message: "Black" }), color: '#08080b' }, { id: 'graphite', label: t({ id: "Graphite", message: "Graphite" }), color: '#24242c' }, { id: 'paper', label: t({ id: "Paper", message: "Paper" }), color: '#e5e2dc' }] as const).map(({ id, label, color }) => <button key={id} aria-pressed={value.background === id} onClick={() => change({ background: id })}><span className="tsugi-reader-swatch" style={{ backgroundColor: color }} />{label}</button>)}</div></div>}
    {show('mascot') && <ReaderCatSetting />}
    {show('focus') && toggle('focus', t({ id: "Focus mode", message: "Focus mode" }), t({ id: "Hide navigation until you move the pointer to the top or bottom, or use the focus shortcut.", message: "Hide navigation until you move the pointer to the top or bottom, or use the focus shortcut." }), value.focus, (focus) => change({ focus }))}
    {show('filters') && <div data-reader-setting="filters" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}>
      <h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiSliders aria-hidden/>}<Trans id="Artwork adjustments">Artwork adjustments</Trans></h4><small>{filterHint}</small>
      {rate(brightness, value.brightness ?? 100, 50, 150, '%', next => change({ brightness: next }))}
      {rate(contrast, value.contrast ?? 100, 50, 150, '%', next => change({ contrast: next }))}
      {toggle(undefined, grayscale, t({ id: 'Remove color from pages.', message: 'Remove color from pages.' }), !!value.grayscale, next => change({ grayscale: next ? true : undefined }))}
      {toggle(undefined, invert, t({ id: 'Swap light and dark on the page.', message: 'Swap light and dark on the page.' }), !!value.invert, next => change({ invert: next ? true : undefined }))}
      <button type="button" className="tsugi-reader-link" onClick={() => change({ brightness: undefined, contrast: undefined, grayscale: undefined, invert: undefined })}><Trans id="Reset page filters">Reset page filters</Trans></button>
    </div>}
    {show('click-zones') && toggle('click-zones', clickLabel, clickHint, !!value.clickZones, enabled => change({ clickZones: enabled ? true : undefined }), value.mode === 'scroll')}
    {show('resume') && toggle('resume', t({ id: "Resume reading", message: "Resume reading" }), t({ id: "Open a chapter at the last saved page.", message: "Open a chapter at the last saved page." }), value.resume, (resume) => change({ resume }))}
    {show('continuous') && toggle('continuous', t({ id: "Continuous reading", message: "Continuous reading" }), t({ id: "Open the next chapter after reaching the end of a scroll chapter.", message: "Open the next chapter after reaching the end of a scroll chapter." }), value.autoNext, (autoNext) => change({ autoNext }))}
    {show('wheel') && toggle('wheel', t({ id: "Ctrl + scroll to zoom", message: "Ctrl + scroll to zoom" }), t({ id: "Adjust page width without opening settings.", message: "Adjust page width without opening settings." }), value.wheelZoom, (wheelZoom) => change({ wheelZoom }))}
    {show('scroll-distance') && <div data-reader-setting="scroll-distance" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}><h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiCommand aria-hidden/>}<Trans id="Keyboard scroll distance">Keyboard scroll distance</Trans></h4><div className="tsugi-reader-zoom"><NativeSettingsSlider min={40} max={480} step={40} value={scrollDistance} aria-label={t({ id: 'Keyboard scroll distance', message: 'Keyboard scroll distance' })} onChange={event => updateScroll(Number(event.target.value))} /><strong className="tabular-nums">{scrollDistance} px</strong></div><small><Trans id="Applies to all titles on this device.">Applies to all titles on this device.</Trans></small><button type="button" className="tsugi-reader-link" onClick={() => updateScroll(DEFAULT_READER_SCROLL)}><Trans id="Reset scroll distance">Reset scroll distance</Trans></button>{scrollError && <p role="alert"><Trans id="Could not save scroll distance.">Could not save scroll distance.</Trans></p>}</div>}
    {show('shortcuts') && <div data-reader-setting="shortcuts" className={onClose ? 'tsugi-reader-setting-group tsugi-settings-section' : 'tsugi-reader-setting-group'}>
      <h4 className={onClose ? 'tsugi-settings-section-header' : undefined}>{onClose && <FiCommand aria-hidden/>}<Trans id="Keyboard shortcuts">Keyboard shortcuts</Trans></h4>
      <small><Trans id="Applies to all titles on this device. Only unused keys are listed.">Applies to all titles on this device. Only unused keys are listed.</Trans></small>
      <div className="tsugi-reader-shortcut-groups">
        {shortcutGroups.map(({id,label:groupLabel,rows})=><fieldset key={id} className="tsugi-reader-shortcut-group">
          <legend>{groupLabel}</legend>
          {rows.map(({action,label})=><label key={action} className="tsugi-reader-shortcut-row">
            <span>{label}</span>
            <select className="tsugi-read-input tsugi-menu-select" aria-label={label} value={bindings[action]}
              onChange={event=>updateShortcuts(assignReaderShortcut(readReaderShortcuts(),action,event.target.value))}>
              {availableReaderShortcutKeys(bindings,action).map(key=><option key={key} value={key}>{readerKeycap(key)}</option>)}
            </select>
          </label>)}
          {id==='view'&&<div className="tsugi-reader-shortcut-row"><span><Trans id="Close panel or reader">Close panel or reader</Trans></span><kbd><Trans id="Esc">Esc</Trans></kbd></div>}
        </fieldset>)}
      </div>
      <button type="button" className="tsugi-reader-link" onClick={()=>updateShortcuts({...DEFAULT_READER_SHORTCUTS})}><Trans id="Reset keyboard shortcuts">Reset keyboard shortcuts</Trans></button>
      {shortcutError&&<p role="alert"><Trans id="Could not save this shortcut. Choose an unused key and try again.">Could not save this shortcut. Choose an unused key and try again.</Trans></p>}
    </div>}
    {show('reset') && <button data-reader-setting="reset" className="tsugi-reader-link" onClick={() => titleScope?.enabled ? titleScope.onChange(false) : onChange(READER_DEFAULTS)}>{titleScope?.enabled ? <Trans id="Reset to global settings">Reset to global settings</Trans> : <Trans id="Reset reader defaults">Reset reader defaults</Trans>}</button>}
  </div>;
}
