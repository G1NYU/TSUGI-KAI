import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuPlay } from 'react-icons/lu';
import { DEFAULT_TRANSPORT_THEME, parseTransportTheme } from '@/lib/music/player-visuals';
import type { PlayerPalette } from '@/lib/music/player-theme';
import type { VisualSettingsState } from './player-visuals';
import { Transport } from './transport';
import { PlayerSettingChoice } from './player-setting-choice';
import { PlayerSettingHeading } from './player-setting-heading';

const noop = () => {};
const previewPlayer = { paused: false, loading: false, shuffle: false, repeat: 'off' as const,
  onShuffle: noop, onPrevious: noop, onToggle: noop, onNext: noop, onRepeat: noop };

export function TransportThemeSettings({ state, palette, imported }: { state: VisualSettingsState; palette: PlayerPalette; imported: boolean }) {
  const { prefs, change, transportError } = state;
  const theme = prefs.transportTheme ?? DEFAULT_TRANSPORT_THEME;
  return <section className="tsugi-player-setting-group" aria-label={t`Transport controls`}>
    <PlayerSettingHeading icon={LuPlay} title={t`Transport controls`}
      description={t({id:"Set the style for play, pause, and navigation.",message:"Set the style for play, pause, and navigation."})} />
    <div className="tsugi-player-setting-fields">
      <PlayerSettingChoice name={t`Transport theme`} label={t`Transport theme`} value={theme}
        onValueChange={value => change({ ...prefs, transportTheme: parseTransportTheme(value) }, 'transport')}>
          <option value="frosted">{t`Frosted Glass`}</option>
          <option value="classic">{t`Classic`}</option>
          <option value="trace">{t`Trace`}</option>
          <option value="mercury">{t`Mercury`}</option>
          <option value="keys">{t`Keys`}</option>
          <option value="halo">{t`Halo`}</option>
          <option value="split">{t`Split`}</option>
          <option value="rocker">{t`Rocker`}</option>
          <option value="clutch">{t`Clutch`}</option>
          <option value="float">{t`Float`}</option>
          <option value="prism">{t`Prism`}</option>
          <option value="inkline">{t`Inkline`}</option>
      </PlayerSettingChoice>
      <div className="tsugi-player-transport-preview" aria-hidden="true">
        <Transport p={previewPlayer} palette={palette} large previewTheme={theme} />
      </div>
      <p className="tsugi-player-setting-help">
        {imported ? <Trans>Imported Studio layouts keep their original controls. This theme still applies to your mini-player, dock, and floating player.</Trans>
          : <Trans>Follows your app accent. The seek bar and artwork colors are unchanged.</Trans>}
      </p>
      {transportError && <p role="alert" className="tsugi-player-setting-error">{transportError}</p>}
    </div>
  </section>;
}
