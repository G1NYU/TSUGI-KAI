import { kaiEdition } from '@/lib/edition';
import { FiMonitor, FiDroplet, FiSettings, FiPlayCircle, FiHeadphones, FiLink2, FiMessageSquare, FiX, FiChevronRight } from 'react-icons/fi';
import { ProviderMark } from '@/components/provider-mark';
import { TsugiBrand } from '@/components/tsugi-brand';
import React from 'react';
import { HomeBackgroundSetting } from './home-background-setting';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Plural, Trans } from '@lingui/react/macro';
import { themeVariables } from '@aiostreams/ui/utils/palette';
import { PLAYER_PALETTES, readPlayerTheme, savePlayerTheme, isPlayerTheme, type PlayerThemeId, PLAYER_ACCENTS, readPlayerAccent, savePlayerAccent, withPlayerAccent, type PlayerPalette, type PlayerAccentId, type PlayerAccentPresetId, isPlayerAccent, playerAccentColor, accentInk } from '@/lib/music/player-theme';
import { applyEclipseAppearance, deriveEclipseAppearance } from '@/lib/music/eclipse-appearance';
import { readPlayerStage, savePlayerStage, readMatrixMode, saveMatrixMode, type PlayerStageId } from '@/lib/music/player-layout';
import { VisualizerOptions } from '@/app/music/visualizer-options';
import type { MatrixMode } from '@/app/music/pixel-matrix';
import { notifyEclipseAppearance } from '@/lib/music/eclipse-appearance';
import { storage } from '@/lib/storage';
import { desktopLanguage, HIDDEN_LOCALES, localeName, LOCALES, setDesktopLanguage, systemLocale } from '@/lib/i18n';
import { readStartupArea, saveStartupArea, type StartupArea } from '@/lib/desktop-area';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { setAmvsEnabled, useAmvsEnabled } from '@/lib/amv-preferences';
import { RailGlyph } from '@/components/movie-icons';
import { PreferencesBackupSettings } from './preferences-backup-settings';
import { MusicBackupSettings } from './music-backup-settings';
import { BookBackupSettings } from './book-backup-settings';
import { MangaBackupSettings } from './manga-backup-settings';
import { MihonImportSettings } from './mihon-import-settings';
import { PortableArchiveSettings } from './portable-archive-settings';
import { StorageUsageSettings } from './storage-usage-settings';
import { TsugiReleaseSettings } from './tsugi-release-settings';
import { DiscordPresenceSettings } from './discord-presence-settings';
import { GithubConnectionSettings } from './github-connection-settings';
import { DiscordAccountSettings } from './discord-account-settings';
import { DiscordWebhookSettings } from './discord-webhook-settings';
import { StremioAddonSettings } from './stremio-addon-settings';
import { FirstVersionSwitch } from '@/app/settings/_components/first-version-switch';
import { StoryOptInSettings } from '@/app/read/story-preferences';
import { SupportSummarySettings } from './support-summary-settings';
import { SourceHealthSettings } from './source-health';
import { useDesktopArea } from '@/lib/desktop-area';
import { Licenses } from '@/app/settings/_components/licenses';
import { buildSupportSummary } from '@/lib/support-summary';
import type { ArchiveKind, PortableArchive } from '@/lib/backup/archive';
import { CompactSearch } from './search-controls';
import { findWorkspaceSettings, type WorkspaceSettingAvailability, type WorkspaceSettingTarget } from '@/lib/workspace-settings-search';
import { SelectionGlide } from './selection-glide';
import { LuArrowLeft, LuGamepad2 } from 'react-icons/lu';
import { ControllerSettingsGuide } from './controller-ui';
import './app-settings.css';
import { AppearancePickerTray, AccentStudio } from './appearance-picker';

function AmvOptInSettings() {
  const enabled = useAmvsEnabled();
  const [error, setError] = React.useState(false);
  return <section className="tsugi-app-general" aria-label={t`AMV preferences`} data-ui="amv-opt-in">
    <h3><RailGlyph name="amv"/><Trans>AMVs</Trans></h3>
    <label className="tsugi-reader-setting-toggle">
      <span><strong><Trans>Show AMVs</Trans></strong><small><Trans>Add anime music videos to the Movies &amp; TV sidebar.</Trans></small></span>
      <input className="tsugi-settings-switch" type="checkbox" checked={enabled} onChange={event=>{
        setError(false);
        try { setAmvsEnabled(event.currentTarget.checked); }
        catch { setError(true); }
      }}/>
    </label>
    <p><Trans>Off by default. Turning this off closes the AMV hub without deleting saved videos.</Trans></p>
    {error&&<p role="alert"><Trans>Could not save your AMV preference.</Trans></p>}
  </section>;
}

const IMPORT_COLORS_KEY = 'tsugi-global-import-colors-v1';
const importedColors = () => storage.get<boolean>(IMPORT_COLORS_KEY) !== false;
const announce = (theme: PlayerThemeId) => window.dispatchEvent(new CustomEvent('tsugi-theme-change', { detail: theme }));

export function resolveGlobalPalette(): PlayerPalette {
  const palette = PLAYER_PALETTES[readPlayerTheme()];
  const stage = readPlayerStage();
  const imported = importedColors() && stage.id === 'imported' && stage.template ? deriveEclipseAppearance(stage.template) : null;
  const base = imported ? { ...palette, ...imported, border: 'color-mix(in srgb, ' + imported.foreground + ' 12%, ' + imported.canvas + ')' } : palette;
  return withPlayerAccent(base, readPlayerAccent());
}

/** One root palette for all desktop media areas. */
export function applyGlobalAppearance(root = document.documentElement) {
  const theme = readPlayerTheme();
  const stage = readPlayerStage();
  const useImported = importedColors() && stage.id === 'imported' && !!stage.template;
  root.dataset.tsugiTheme = theme;
  applyEclipseAppearance(useImported ? stage : { id: 'default', imported: null, template: null }, root);
  const a = resolveGlobalPalette();
  const border = a.border;
  root.dataset.tsugiTone = 'dark';
  const focus = useImported ? a.foreground : '#D5D5DC';
  const accentId = readPlayerAccent();
  root.dataset.tsugiAccent = accentId;
  const customAccent=!isPlayerAccent(accentId);
  const solidAccent = customAccent || accentId === 'apricot' || accentId === 'graphite' || accentId === 'crimson' || accentId === 'blue' || accentId === 'soft-red' || accentId === 'chartreuse' || accentId === 'smoke';
  const vars = { ...themeVariables({ background: a.canvas, accent: a.accent }),
    '--background': a.canvas, '--foreground': a.foreground, '--paper': a.panel, '--brand': a.accent,
    '--ring': focus, '--tsugi-focus': focus, '--tsugi-on-accent': a.accentText, '--border': border, '--muted': a.muted,
    '--tsugi-canvas': a.canvas, '--tsugi-surface': a.surface, '--tsugi-panel': a.panel,
    '--tsugi-ink': a.foreground, '--tsugi-muted': a.muted, '--tsugi-accent': a.accent,
    '--tsugi-accent-solid': solidAccent ? playerAccentColor(accentId) : a.accent,
    '--tsugi-on-accent-solid': customAccent ? accentInk(playerAccentColor(accentId)) : accentId === 'apricot' ? '#101214' : accentId === 'graphite' ? '#F1F1F4' : accentId === 'crimson' ? '#FFF3F0' : solidAccent ? '#FFFFFF' : a.accentText,
    '--tsugi-line': border, '--tsugi-wash': 'color-mix(in srgb, ' + a.foreground + ' 7%, ' + a.canvas + ')',
    '--tsugi-glass': a.panel,
    '--tsugi-row': a.surface,
    '--tsugi-row-alt': 'color-mix(in srgb, ' + a.surface + ' 95%, ' + a.foreground + ')',
    '--tsugi-row-hover': 'color-mix(in srgb, ' + a.surface + ' 90%, ' + a.foreground + ')',
    '--tsugi-row-active': 'color-mix(in srgb, ' + a.surface + ' 86%, ' + a.accent + ')',
    '--tsugi-raised': a.panel,
  };
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
}

export function GlobalAppearance() {
  React.useLayoutEffect(() => {
    const update = () => applyGlobalAppearance();
    update();
    window.addEventListener('tsugi-theme-change', update);
    window.addEventListener('tsugi-eclipse-appearance-change', update);
    return () => {
      window.removeEventListener('tsugi-theme-change', update);
      window.removeEventListener('tsugi-eclipse-appearance-change', update);
    };
  }, []);
  return null;
}

/** The approved Introduction frame is shared by all application settings entry points. */
export function IllustratedSettingsMasthead({onClose}:{onClose?:()=>void}={}) {
  return <div className="tsugi-intro-masthead"><TsugiBrand/>{onClose&&<button type="button" className="tsugi-icon-action tsugi-app-settings-close" data-focus="own" aria-label={t({id:"Close",message:"Close"})} onClick={onClose}><FiX aria-hidden size={18}/></button>}</div>;
}
export function IllustratedSettingsArtwork({showCopy=true}:{showCopy?:boolean}={}) {
  return <div className="tsugi-intro-art" aria-hidden="true">
    <img src="/design/launch/personalization-autumn.webp" alt="" decoding="async"/>
    <div className="tsugi-intro-art-shade"/>
    {showCopy&&<div className="tsugi-world-setup-copy"><span lang="ja">あなたの世界。</span><h2><Trans>A little more you.</Trans></h2><p><Trans>The stories you return to. The sounds you carry with you.</Trans></p></div>}
    <div className="tsugi-intro-art-signature"><TsugiBrand/></div>
  </div>;
}
export function GlobalAppearanceSettings({illustrated=true}:{illustrated?:boolean}={}) {
  const [theme, setTheme] = React.useState(readPlayerTheme);
  const [accent, setAccent] = React.useState(readPlayerAccent);
  const accentHeading=React.useId();
  const [useImported, setUseImported] = React.useState(importedColors);
  const [hasImported, setHasImported] = React.useState(() => readPlayerStage().id === 'imported');
  React.useEffect(() => {
    const sync = () => { setTheme(readPlayerTheme()); setAccent(readPlayerAccent()); setUseImported(importedColors()); setHasImported(readPlayerStage().id === 'imported'); };
    window.addEventListener('tsugi-theme-change', sync);
    window.addEventListener('tsugi-eclipse-appearance-change', sync);
    return () => { window.removeEventListener('tsugi-theme-change', sync); window.removeEventListener('tsugi-eclipse-appearance-change', sync); };
  }, []);
  function choose(id: PlayerThemeId) {
    if (!isPlayerTheme(id)) return;
    // Choosing an explicit palette must take effect even with a saved imported layout.
    storage.set(IMPORT_COLORS_KEY, false);
    savePlayerTheme(id);
    announce(id);
  }
  const paletteLabels: Record<PlayerThemeId, string> = {
    sumi: t({ id: 'Default', message: 'Default' }),
    mocha: t({ id: 'Mocha', message: 'Mocha' }),
    matte: t({ id: 'Matte black', message: 'Matte black' }),
    'aio-dark': t({ id: 'Ink', message: 'Ink' }),
    nightfall: t({ id: 'Nightfall', message: 'Nightfall' }),
    carbon: t({ id: 'Carbon', message: 'Carbon' }),
    redwood: t({ id: 'Redwood', message: 'Redwood' }),
    mulberry: t({ id: 'Mulberry', message: 'Mulberry' }),
    moss: t({ id: 'Leather Brown', message: 'Leather Brown' }),
    'deep-tide': t({ id: 'Deep Tide', message: 'Deep Tide' }),
    'blue-hour': t({ id: 'Blue Hour', message: 'Blue Hour' }),
    dune: t({ id: 'Dead black', message: 'Dead black' }),
  };
  const accentLabels: Record<PlayerAccentPresetId, string> = {
    coral: t`Coral`,
    'soft-red': t`Soft red`,
    blue: t`Royal blue`,
    lavender: t({ id: 'Lavender', message: 'Lavender' }),
    amber: t({ id: 'Amber', message: 'Amber' }),
    rose: t({ id: 'Rose', message: 'Rose' }),
    apricot: t({ id: 'White', message: 'White' }),
    citrus: t({ id: 'Citrus', message: 'Citrus' }),
    chartreuse: t`Emerald`,
    mint: t({ id: 'Mint', message: 'Mint' }),
    cyan: t({ id: 'Cyan', message: 'Cyan' }),
    iris: t({ id: 'Iris', message: 'Iris' }),
    crimson: t`Crimson`,
    graphite: t`Graphite`,
    smoke: t`Smoke`,
  };
  const palette=PLAYER_PALETTES[theme];
  const accentColor=playerAccentColor(accent);
  const accentLabel=isPlayerAccent(accent)?accentLabels[accent]:t`Custom`;
  const selectAccent=(id:PlayerAccentId)=>{savePlayerAccent(id);announce(theme);};
  return <section className="tsugi-global-appearance">
    <h3>{illustrated&&<FiMonitor aria-hidden/>}<Trans id="Appearance">Appearance</Trans></h3>
    <p><Trans>One palette for Movies &amp; TV, Music, Read and Vault.</Trans></p>
    <AppearancePickerTray label={t`Palette`} note={hasImported&&useImported?t`Imported layout`:paletteLabels[theme]} fill={`linear-gradient(135deg, ${palette.canvas} 0 42%, ${palette.surface} 42% 70%, ${palette.accent} 70%)`}>
      <div className="tsugi-global-palettes" role="group" aria-label={t`Palette`}>{(Object.keys(PLAYER_PALETTES) as PlayerThemeId[]).map(id => {
        const p=PLAYER_PALETTES[id], selected=theme===id&&!(hasImported&&useImported);
        return <button key={id} type="button" aria-pressed={selected} onClick={()=>choose(id)}>
          <span className="tsugi-global-swatch" aria-hidden style={{background:p.canvas,color:p.foreground,borderColor:p.border}}><i style={{background:p.panel}}/><i style={{background:p.accent}}/>{selected&&<span className="tsugi-palette-check">✓</span>}</span><span>{paletteLabels[id]}</span>
        </button>;
      })}</div>
    </AppearancePickerTray>
    <h3 id={accentHeading} className="tsugi-accent-heading">{illustrated&&<FiDroplet aria-hidden/>}<Trans id="Accent">Accent</Trans></h3>
    <AppearancePickerTray label={accentLabel} note={accentColor.toUpperCase()} fill={accentColor}>
      <div className="tsugi-accent-options" role="group" aria-labelledby={accentHeading}>{(Object.keys(PLAYER_ACCENTS) as PlayerAccentPresetId[]).map(id => {
        const color=PLAYER_ACCENTS[id];
        return <button type="button" key={id} aria-pressed={accent===id} onClick={()=>selectAccent(id)}><i aria-hidden style={{background:color,color:accentInk(color)}}>{accent===id?'✓':''}</i><span>{accentLabels[id]}</span></button>;
      })}</div>
      <AccentStudio value={accentColor} onApply={selectAccent}/>
    </AppearancePickerTray>
    {hasImported && <label className="flex items-center gap-3"><input type="checkbox" checked={useImported} onChange={(event) => { storage.set(IMPORT_COLORS_KEY, event.target.checked); announce(theme); }} /><Trans id="Use imported player layout colours throughout Tsugi">Use imported player layout colours throughout Tsugi</Trans></label>}
  </section>;
}
export function GlobalSettingsDialog({open,onClose,hasReadSection=false,initialSection,workspaceSettings,onOpenWorkspaceSetting}:{
  open:boolean; onClose():void; hasReadSection?:boolean; initialSection?:'updates';
  workspaceSettings: WorkspaceSettingAvailability;
  onOpenWorkspaceSetting(target: WorkspaceSettingTarget): void;
}) {
  const desktop = useDesktopArea();
  const { i18n } = useLingui();
  const system = localeName(systemLocale());
  const [archive,setArchive]=React.useState<PortableArchive|null>(null);
  const [licensesOpen,setLicensesOpen]=React.useState(false);
  const [addonManager,setAddonManager]=React.useState(false);
  const [controllerGuide,setControllerGuide]=React.useState(false);
  const controllerEntry=React.useRef<HTMLButtonElement>(null);
  const controllerBack=React.useRef<HTMLButtonElement>(null);
  const previousSettingsScroll=React.useRef<number|null>(null);
  const licenseId=React.useId();
  const sectionsId=React.useId();
  const groups=[
    {key:'preferences',label:t`Preferences`},
    {key:'connections',label:t`Connections`},
    {key:'data',label:t`Data and storage`},
    {key:'support',label:t`Updates and support`},
  ] as const;
  const archived=(kind:ArchiveKind)=>archive?.entries.find(entry=>entry.kind===kind)?.payload;
  const [startup,setStartup] = React.useState(readStartupArea);
  const [language,setLanguage] = React.useState(desktopLanguage);
  const [layout,setLayout] = React.useState(() => readPlayerStage().id);
  const [matrix,setMatrix] = React.useState<MatrixMode>(readMatrixMode);
  const bridge = appBridge();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const settingsContent = React.useRef<HTMLDivElement>(null);
  type GroupKey = typeof groups[number]['key'];
  const [activeGroup,setActiveGroup]=React.useState<GroupKey>('preferences');
  const [settingsQuery,setSettingsQuery]=React.useState('');
  const [settingsMatches,setSettingsMatches]=React.useState<{label:string;section:HTMLElement}[]>([]);
  const workspaceMatches=open&&!addonManager?findWorkspaceSettings(settingsQuery,workspaceSettings):[];
  const matchingSectionCount=settingsMatches.length+workspaceMatches.length;
  React.useLayoutEffect(()=>{
    const words=settingsQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if(!open||addonManager||controllerGuide||!words.length){setSettingsMatches([]);return;}
    const sections=Array.from(settingsContent.current?.querySelectorAll<HTMLElement>(':scope > section')??[]);
    setSettingsMatches(sections.flatMap(section=>{
      const labelledBy=section.getAttribute('aria-labelledby');
      const label=section.getAttribute('aria-label')||(labelledBy&&document.getElementById(labelledBy)?.textContent?.trim())||section.querySelector('h3')?.textContent?.trim();
      const names=Array.from(section.querySelectorAll('h3,h4,label,button,option,summary,a')).map(node=>node.getAttribute('aria-label')||node.textContent||'').join(' ').toLocaleLowerCase();
      return label&&words.every(word=>(label.toLocaleLowerCase()+' '+names).includes(word))?[{label,section}]:[];
    }));
  },[open,addonManager,controllerGuide,settingsQuery,i18n.locale]);
  function jumpToSetting(section:HTMLElement,anchor=section){
    if(!section.isConnected)return;
    let marker:Element|null=anchor;
    while(marker&&!marker.hasAttribute('data-settings-group'))marker=marker.previousElementSibling;
    if(marker instanceof HTMLElement)setActiveGroup(marker.dataset.settingsGroup as GroupKey);
    const heading=section.querySelector<HTMLElement>('h3')??section;
    heading.tabIndex=-1;
    heading.dataset.focus='own';
    heading.dataset.settingsJumpTarget='';
    heading.focus({preventScroll:true});
    anchor.scrollIntoView({block:'start'});
  }
  function groupHeading(key:typeof groups[number]['key']){
    const group=groups.find(entry=>entry.key===key);
    return <h2 className="tsugi-app-settings-group" id={sectionsId+'-'+key} data-settings-group={key} tabIndex={-1}>{group?.label}</h2>;
  }
  const build=buildSupportSummary({webBuild:__APP_COMMIT__,webVersion:__APP_VERSION__,bridge,infoStatus:'unavailable'});
  const repo='https://github.com/G1NYU/TSUGI';
  const revision=build.web.build?.split(' ')[0];
  const source=revision?repo+'/tree/'+revision:repo+'/tree/feature/tsugi-read-runtime';
  const file=(path:string)=>repo+'/blob/'+(revision||'feature/tsugi-read-runtime')+'/'+path;
  React.useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setStartup(readStartupArea());
      setLayout(readPlayerStage().id);
      setMatrix(readMatrixMode());
      node.showModal();
    }
    else if (!open && node.open) {
      node.close();setLicensesOpen(false);setAddonManager(false);setControllerGuide(false);setSettingsQuery('');
      previousSettingsScroll.current=null;
    }
  }, [open]);
  React.useLayoutEffect(()=>{
    if(!open)return;
    if(controllerGuide){
      settingsContent.current?.scrollTo({top:0});
      controllerBack.current?.focus({preventScroll:true});
    }else if(previousSettingsScroll.current!==null){
      settingsContent.current?.scrollTo({top:previousSettingsScroll.current});
      controllerEntry.current?.focus({preventScroll:true});
      previousSettingsScroll.current=null;
    }
  },[open,controllerGuide]);
  React.useEffect(()=>{
    if(!open)return;
    const content=settingsContent.current;
    setActiveGroup(initialSection==='updates'&&!addonManager?'support':'preferences');
    if(initialSection==='updates'&&!addonManager){
      const section=content?.querySelector<HTMLElement>('[data-ui="tsugi-release-settings"]');
      if(section){
        jumpToSetting(section,document.getElementById(sectionsId+'-support')??section);
        return;
      }
    }
    content?.scrollTo({top:0});
  },[open,addonManager,initialSection,sectionsId]);
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-settings-chrome tsugi-world-setup tsugi-app-settings-dialog tsugi-settings-surface" data-addon-manager={addonManager||undefined} onCancel={(event) => { event.preventDefault(); if(controllerGuide)setControllerGuide(false);else onClose(); }} aria-labelledby="tsugi-app-settings-title">
    <IllustratedSettingsMasthead onClose={onClose}/>
    <IllustratedSettingsArtwork showCopy={false}/>
    <div className="tsugi-intro-content" ref={settingsContent} data-ui="app-settings-content">
    <header className={controllerGuide?"tsugi-controller-guide-header":undefined}>
      {controllerGuide&&<button ref={controllerBack} type="button" className="tsugi-read-action tsugi-controller-back" data-focus="own" aria-label={t`Back to app settings`} onClick={()=>setControllerGuide(false)}><LuArrowLeft aria-hidden className="rtl:-scale-x-100"/><Trans>Back</Trans></button>}
      <div className="tsugi-onboarding-title"><div><h2 id="tsugi-app-settings-title">{controllerGuide?<Trans>Controller settings</Trans>:addonManager?<Trans>Watch addon manager</Trans>:<Trans id="App settings">App settings</Trans>}</h2><p>{controllerGuide?<Trans>Find titles and control playback from your controller.</Trans>:addonManager?<Trans>Choose a profile and arrange your sources.</Trans>:<Trans>Preferences shared across media sections.</Trans>}</p></div></div>
    </header>
    {controllerGuide?<ControllerSettingsGuide/>:addonManager?<>
      <button type="button" className="tsugi-read-action" onClick={()=>setAddonManager(false)}><Trans>Back to app settings</Trans></button>
      {open&&!kaiEdition&&bridge?.stremioAddons&&<StremioAddonSettings/>}
    </>:<>
    <div className="tsugi-app-settings-search tsugi-settings-search-expand" data-ui="app-settings-search">
      <CompactSearch type="search" className="tsugi-read-input" aria-label={t`Search app settings`} placeholder={t`Search app settings`} maxLength={120} value={settingsQuery} onChange={event=>setSettingsQuery(event.target.value)}/>
      {settingsQuery.trim() && <>
        <p role="status" className="text-sm text-[--tsugi-muted]">{matchingSectionCount?<Plural value={matchingSectionCount} one="# matching section" other="# matching sections"/>:<Trans>No matching app settings</Trans>}</p>
        {matchingSectionCount>0&&<div className="tsugi-app-settings-matches">{settingsMatches.map(({label,section},index)=><button type="button" key={index} onClick={()=>jumpToSetting(section)}>{label}</button>)}
          {workspaceMatches.map(({target,label,workspace})=><button type="button" className="tsugi-app-settings-workspace-result" key={target} onClick={()=>onOpenWorkspaceSetting(target)}>
            <span>{label}</span><small>{workspace}<FiChevronRight aria-hidden size={14}/></small>
          </button>)}</div>}
      </>}
    </div>
    <nav className="tsugi-app-settings-index" data-selection-glide="pill" aria-label={t`App settings sections`}>
      {groups.map(({key,label})=><button type="button" key={key} aria-current={activeGroup===key?'location':undefined} onClick={()=>{
        const target=document.getElementById(sectionsId+'-'+key);
        if(target)jumpToSetting(target);
      }}>{label}</button>)}
      <SelectionGlide kind="pill" selection={activeGroup}/>
    </nav>
    {groupHeading('preferences')}
    <section className="tsugi-app-general" aria-label={t`General preferences`}>
      <h3><FiSettings aria-hidden/><Trans>General</Trans></h3>
      <label><Trans>App language</Trans>
        <select className="tsugi-menu-select w-full" value={language} onChange={event => {
          const value=event.currentTarget.value;
          setLanguage(value);
          void setDesktopLanguage(value);
        }}>
          <option value="auto"><Trans>System ({system})</Trans></option>
          {LOCALES.filter(locale=>!HIDDEN_LOCALES.includes(locale)).map(locale=>({locale,name:localeName(locale)}))
            .sort((a,b)=>a.name.localeCompare(b.name)).map(({locale,name})=><option key={locale} value={locale}>{name}</option>)}
        </select>
      </label>
      <label><Trans>Open on startup</Trans>
        <select className="tsugi-menu-select w-full" value={startup === 'read' && !hasReadSection ? 'auto' : startup} onChange={event => {
          const value = event.target.value as StartupArea;
          saveStartupArea(value);
          setStartup(value);
        }}>
          <option value="auto">{t`Automatic (recommended)`}</option>
          <option value="welcome">{t`Media index`}</option>
          <option value="video">{t`Movies & TV`}</option>
          <option value="music">{t`Music`}</option>
          {hasReadSection && <option value="read">{t`Read`}</option>}
          <option value="vault">{t`Vault`}</option>
        </select>
      </label>
      <p><Trans>Applies the next time Tsugi opens.</Trans></p>
    </section>
    {!kaiEdition&&bridge?.stremioAddons&&<section className="tsugi-app-general" aria-label={t`Watch playback preferences`}><h3><FiPlayCircle aria-hidden/><Trans>Playback</Trans></h3><FirstVersionSwitch/></section>}
    <section className="tsugi-app-general" aria-label={t`Controller settings`}>
      <h3><LuGamepad2 aria-hidden/><Trans>Controller</Trans></h3>
      <p><Trans>Browse Movies &amp; TV, search with an on-screen keyboard, and control playback.</Trans></p>
      <button ref={controllerEntry} className="tsugi-read-action tsugi-controller-entry" type="button" onClick={()=>{previousSettingsScroll.current=settingsContent.current?.scrollTop??0;setControllerGuide(true);}}><Trans>Controller settings</Trans></button>
    </section>
    <section className="tsugi-app-general" aria-label={t`Music playback preferences`}>
      <h3><FiHeadphones aria-hidden/><Trans>Music playback</Trans></h3>
      <label><Trans>Default player layout</Trans>
        <select className="tsugi-menu-select w-full" value={layout} onChange={event => {
          const value = event.target.value as PlayerStageId;
          savePlayerStage(value, readPlayerStage().imported);
          setLayout(value);
          notifyEclipseAppearance();
          window.dispatchEvent(new Event('tsugi-player-preferences-change'));
        }}>
          <option value="default">{t`Gallery`}</option>
          <option value="junction">{t`Junction`}</option>
          <option value="nocturne">{t`Nocturne`}</option>
          <option value="offcut">{t`Offcut`}</option>
          <option value="tape">{t`Tape Deck`}</option>
          {readPlayerStage().template && <option value="imported">{t`Imported Studio layout`}</option>}
        </select>
      </label>
      <label><Trans>Default visualizer</Trans>
        <select className="tsugi-menu-select w-full" value={matrix} onChange={event => {
          const value = event.target.value as MatrixMode;
          saveMatrixMode(value);
          setMatrix(value);
          window.dispatchEvent(new Event('tsugi-player-preferences-change'));
        }}>
          <VisualizerOptions />
        </select>
      </label>
      <p><Trans>Choose how the expanded player opens. Imported layouts retain their own composition.</Trans></p>
    </section>
    {bridge?.stremioAddons&&<AmvOptInSettings/>}
    {hasReadSection && bridge?.storyCatalogue && <StoryOptInSettings />}
    <GlobalAppearanceSettings />
    {desktop&&open&&<HomeBackgroundSetting />}
    {groupHeading('connections')}
    {open && <SourceHealthSettings actions={{
      manga: desktop?.openManga ? () => { onClose(); desktop.openManga?.(); } : undefined,
      novel: desktop?.openLightNovels ? () => { onClose(); desktop.openLightNovels?.(); } : undefined,
      watch: !kaiEdition && bridge?.stremioAddons ? () => setAddonManager(true) : undefined,
      music: desktop ? () => { onClose(); desktop.openMusic(); } : undefined,
    }} />}
    {open && <DiscordAccountSettings />}
    {open && bridge?.platform==='windows' && <GithubConnectionSettings />}
    <DiscordPresenceSettings />
    {open&&bridge?.stremioAddons&&<DiscordWebhookSettings/>}
    {!kaiEdition&&bridge?.stremioAddons&&<section className="tsugi-app-general" aria-label={t`Watch connections`}><h3><FiLink2 aria-hidden/><Trans>Watch connections</Trans></h3><p><Trans>Installed sources are managed separately from application preferences.</Trans></p><button type="button" className="tsugi-read-action" onClick={()=>setAddonManager(true)}><Trans>Manage Watch addons</Trans></button></section>}
    {groupHeading('data')}
    <PortableArchiveSettings archive={archive} onArchive={setArchive} />
    {/* Closing or replacing an archive invalidates every unconfirmed section review. */}
    <React.Fragment key={archive?.entries.map(entry=>entry.sha256).join(':')??'standalone'}>
      <PreferencesBackupSettings archiveEntry={archived('preferences')} onApplied={()=>{
        setStartup(readStartupArea()); setLayout(readPlayerStage().id); setMatrix(readMatrixMode());
        announce(readPlayerTheme()); notifyEclipseAppearance();
        window.dispatchEvent(new Event('tsugi-player-preferences-change'));
      }} />
      <MusicBackupSettings archiveEntry={archived('music')} />
      <BookBackupSettings archiveEntry={archived('books')} />
      <MangaBackupSettings archiveEntry={archived('manga')} />
    </React.Fragment>
    <MihonImportSettings />
    <StorageUsageSettings />
    {groupHeading('support')}
    <TsugiReleaseSettings />
    <section className="tsugi-app-general" data-ui="tsugi-report-bugs" aria-label={t`Report bugs`}>
      <h3 className="flex items-center gap-2"><FiMessageSquare aria-hidden/><Trans>Report bugs</Trans></h3>
      <p><Trans>Check for an existing issue before reporting. Include how to reproduce the problem, what happened and what you expected.</Trans></p>
      <p><Trans>GitHub issues are public. Remove passwords, API keys, addon links, tokens and private media URLs before sharing.</Trans></p>
      <div className="flex flex-wrap gap-4">
        <a className="text-[--tsugi-accent] underline" href={repo+'/issues'} target="_blank" rel="noopener noreferrer"><Trans>Browse known issues</Trans></a>
        <a className="text-[--tsugi-accent] underline" href={repo+'/issues/new/choose'} target="_blank" rel="noopener noreferrer"><Trans>Report a bug</Trans></a>
        <a className="text-[--tsugi-accent] underline" href={file('docs/support.md')} target="_blank" rel="noopener noreferrer"><Trans>Reporting guide</Trans></a>
      </div>
    </section>
    <SupportSummarySettings />
    <section className="tsugi-app-about" data-ui="tsugi-about" aria-label={t`About Tsugi`}>
      <h3 className="font-semibold text-[--tsugi-ink]"><Trans>About Tsugi</Trans></h3>
      {build.web.version&&<p><Trans>Application version</Trans> · {build.web.version}</p>}
      {build.web.build&&<p><Trans>Web build</Trans> · {build.web.build}</p>}
      {build.native.bridgeVersion&&<p><Trans>Native engine version</Trans> · {build.native.bridgeVersion}</p>}
      <p><Trans>Open-source desktop media workspace maintained by giinyu, independently developed from AIOStreams. Tsugi does not provide media, subscriptions or bundled content sources.</Trans></p>
      <div className="flex flex-wrap gap-4">
        <a className="text-[--tsugi-accent] underline" href={repo} target="_blank" rel="noopener noreferrer"><Trans>Project and documentation</Trans></a>
        <a className="text-[--tsugi-accent] underline" href={source} target="_blank" rel="noopener noreferrer">{revision?<Trans>Source for this build</Trans>:<Trans>Development source</Trans>}</a>
        <a className="text-[--tsugi-accent] underline" href={repo+'/releases'} target="_blank" rel="noopener noreferrer"><Trans>Releases and changelog</Trans></a>
      </div>
      <h4 className="mt-4 font-semibold text-[--tsugi-ink]"><Trans>Credits and attribution</Trans></h4>
      <p><Trans>Built on the work of open-source maintainers, contributors and independent service developers. Tsugi is not affiliated with or endorsed by these projects.</Trans></p>
      <ul className="grid gap-2">
        {[
          ['AIOStreams','https://github.com/Viren070/AIOStreams',t`Upstream application`],
          ['Seanime','https://github.com/5rahim/seanime',t`Interface foundations`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Stremio','https://github.com/Stremio',t`Addon ecosystem`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Nuvio','https://github.com/NuvioMedia/NuvioDesktop',t`Addon account interoperability reference`],
          ['Jellyfin','https://jellyfin.org',t`Media server API`],
          ['mpv','https://mpv.io',t`Native playback`],
          ['FFmpeg','https://ffmpeg.org',t`Media processing`],
          ['yt-dlp','https://github.com/yt-dlp/yt-dlp',t`Music source tooling`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Suwayomi','https://github.com/Suwayomi/Suwayomi-Server',t`Reading runtime`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Mihon','https://github.com/mihonapp/mihon',t`Reading library interoperability`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Readest / Foliate','https://github.com/readest/foliate-js',t`Ebook rendering`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['PDF.js','https://github.com/mozilla/pdf.js',t`PDF rendering`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['Aria2 Next','https://github.com/AnInsomniacy/aria2-next',t`Managed transfers`],
          // eslint-disable-next-line lingui/no-unlocalized-strings -- canonical project name; the role is translated below.
          ['RE-Harbor','https://github.com/G1NYU/RE-Harbor',t`Refract tracking reference`],
        ].map(([name,url,role])=><li className="flex flex-wrap items-baseline gap-x-2" key={name}><a className="text-[--tsugi-accent] underline" href={url} target="_blank" rel="noopener noreferrer">{name}</a><span>{role}</span></li>)}
      </ul>
      <p><Trans>Thanks also to Refract, MDBList, Discord, Deno, libass, the Eclipse community and all contributors to the libraries and providers used by Tsugi.</Trans></p>
      <p className="flex items-center gap-2"><ProviderMark provider="tmdb"/><span><Trans>This product uses the TMDB API but is not endorsed or certified by TMDB.</Trans></span></p>
      <h4 className="mt-4 font-semibold text-[--tsugi-ink]"><Trans>Licenses and notices</Trans></h4>
      <p><Trans>Tsugi is licensed under the GNU Affero General Public License version 3 (AGPL-3.0), inherited from AIOStreams. It is provided without warranty. Third-party components retain their own licenses and source obligations.</Trans></p>
      <div className="flex flex-wrap gap-4">
        <a className="text-[--tsugi-accent] underline" href={file('LICENSE')} target="_blank" rel="noopener noreferrer"><Trans>Read AGPL-3.0</Trans></a>
        <a className="text-[--tsugi-accent] underline" href={file('packages/desktop/THIRD-PARTY.md')} target="_blank" rel="noopener noreferrer"><Trans>Third-party notices</Trans></a>
        <a className="text-[--tsugi-accent] underline" href={file('README.md')+'#credits--license'} target="_blank" rel="noopener noreferrer"><Trans>Full acknowledgments</Trans></a>
      </div>
      <p><Trans>The portable release includes the project license, component notices and applicable source references. Browse the indexed licenses below, and consult the packaged notices for separately distributed tools.</Trans></p>
      <button type="button" className="tsugi-read-action justify-self-start" aria-expanded={licensesOpen} aria-controls={licenseId} onClick={()=>setLicensesOpen(value=>!value)}>{licensesOpen?<Trans>Hide dependency licenses</Trans>:<Trans>Browse dependency licenses</Trans>}</button>
      <div id={licenseId} hidden={!licensesOpen} className="min-w-0 space-y-3">{open&&licensesOpen&&<Licenses/>}</div>
    </section>
    </>}
    </div>
  </dialog>;
}
