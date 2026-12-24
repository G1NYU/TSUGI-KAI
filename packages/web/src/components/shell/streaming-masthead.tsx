import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiChevronRight } from 'react-icons/fi';
import { TsugiBrand } from '@/components/tsugi-brand';
import { TsugiAppSettingsIcon, TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import { TsugiReleaseShortcut } from './tsugi-release-settings';
import './streaming-masthead.css';

type Props = {
  current: string;
  onSettings(): void;
  onHome?: () => void;
  homeLabel?: string;
  onParent?: () => void;
  disabled?: boolean;
  appSettings?: boolean;
  className?: string;
};

export function StreamingMasthead({ current, onSettings, onHome, homeLabel, onParent, disabled, appSettings, className }: Props) {
  const title = appSettings ? t`App settings` : t`Watch settings`;
  return <header className={className ? 'tsugi-streaming-mast ' + className : 'tsugi-streaming-mast'}>
    <div className="tsugi-streaming-mast-inner">
      <div className="tsugi-streaming-identity">
        {onHome ? <button className="tsugi-streaming-brand" type="button" aria-label={homeLabel ?? t`Tsugi Home`} disabled={disabled} onClick={onHome}><TsugiBrand/></button> : <TsugiBrand/>}
        <nav className="tsugi-streaming-crumbs" aria-label={t`Watch`}>
          {onParent ? <button className="tsugi-streaming-parent" type="button" aria-label={t`Streaming hubs`} disabled={disabled} onClick={onParent}><Trans>Watch</Trans></button> : <span><Trans>Watch</Trans></span>}
          <FiChevronRight aria-hidden/>
          <span aria-current="page">{current}</span>
        </nav>
      </div>
      <nav className="tsugi-watch-chooser-settings" aria-label={appSettings ? t`App utilities` : t`Watch utilities`}>
        <TsugiReleaseShortcut disabled={disabled}/>
        <button type="button" aria-label={title} title={title} disabled={disabled} onClick={onSettings}>
          {appSettings ? <TsugiAppSettingsIcon aria-hidden/> : <TsugiWorkspaceSettingsIcon aria-hidden/>}
          <span>{title}</span>
        </button>
      </nav>
    </div>
  </header>;
}
