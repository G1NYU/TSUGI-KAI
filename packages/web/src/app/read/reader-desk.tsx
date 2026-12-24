import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { TsugiBrand } from '@/components/tsugi-brand';
import './reader-desk.css';
import './reader-settings-overlays.css';

type ReaderDeskProps = {
  title: string;
  subtitle: string;
  navOpen: boolean;
  settingsOpen: boolean;
  focusMode: boolean;
  onHome?: () => void;
  homeDisabled?: boolean;
  topStart?: ReactNode;
  topActions?: ReactNode;
  navigation: ReactNode;
  reading: ReactNode;
  settings: ReactNode;
  footer: ReactNode;
  onDismissPanels: () => void;
  children?: ReactNode;
};

/** The supplied Desk layout. Readers supply real data and engine state. */
export function ReaderDeskFrame(props: ReaderDeskProps) {
  const titleId = useId();
  const nav = useRef<HTMLElement>(null);
  const settings = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 880px)').matches);
  const navActive = !props.focusMode && props.navOpen && (!compact || !props.settingsOpen);
  const settingsActive = !props.focusMode && props.settingsOpen;
  const drawer = compact ? settingsActive ? 'settings' : navActive ? 'navigation' : null : null;
  useEffect(() => {
    const media = window.matchMedia('(max-width: 880px)');
    const change = () => setCompact(media.matches);
    media.addEventListener('change', change);
    change();
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const frame = requestAnimationFrame(() => {
      const pane = drawer === 'settings' ? settings.current : nav.current;
      if (!pane || pane.contains(document.activeElement)) return;
      // Respect focused Search fields; otherwise enter via the active section.
      const initial = pane.querySelector<HTMLElement>('nav button[aria-pressed="true"], nav button[aria-current="page"]') ?? pane;
      initial.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [drawer]);
  return <section className="tsugi-reader-desk" data-ui="reader-desk" data-variant="desk" data-nav={props.navOpen}
    data-settings={props.settingsOpen} data-focus={props.focusMode} aria-labelledby={titleId}>
    <header className="rd-topbar">
      <div className="rd-brand">{props.onHome
        ? <button type="button" className="rd-home-link" aria-label={t`All media`} title={t`All media`}
            disabled={props.homeDisabled} onClick={props.onHome}><TsugiBrand/></button>
        : <TsugiBrand/>}</div>
      {props.topStart}
      <div className="rd-title rd-top-title">
        <strong id={titleId} title={props.title}>{props.title}</strong>
        <span title={props.subtitle}>{props.subtitle}</span>
      </div>
      <div className="rd-top-actions">{props.topActions}</div>
    </header>
    <div className="rd-workbench">
      <aside ref={nav} className="rd-sidebar" aria-label={t`Book navigation`} tabIndex={-1} inert={!navActive}>{props.navigation}</aside>
      <section className="rd-reading-area" aria-label={t`Reading canvas`} inert={!!drawer}>{props.reading}</section>
      <aside ref={settings} className="rd-inspector tsugi-settings-surface" aria-label={t`Reader settings`} tabIndex={-1} inert={!settingsActive}>{props.settings}</aside>
      <button className={`rd-shade${!props.focusMode&&(props.navOpen||props.settingsOpen)?' rd-visible':''}`} type="button"
        aria-label={t`Close reader panels`} tabIndex={-1} onClick={props.onDismissPanels}/>
    </div>
    <footer className="rd-footer" inert={!!drawer||props.focusMode}>{props.footer}</footer>
    {props.children}
  </section>;
}
