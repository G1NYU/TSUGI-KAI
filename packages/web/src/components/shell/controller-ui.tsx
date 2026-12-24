import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuDelete, LuGamepad2 } from 'react-icons/lu';
import './controller-ui.css';

const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'];

export function ControllerSearchKeyboard({ onKey, onCancel, onDone }: {
  onKey(key: string): void;
  onCancel(): void;
  onDone(): void;
}) {
  return <section className="tsugi-controller-keyboard" data-ui="watch-controller-keyboard" aria-label={t`On-screen keyboard`}>
    <div className="tsugi-controller-keys" dir="ltr">
      {KEYS.map(key => <button type="button" key={key} data-controller-key={key} data-focus="own" onClick={()=>onKey(key)}>{key}</button>)}
    </div>
    <div className="tsugi-controller-keyboard-actions">
      <button type="button" data-focus="own" onClick={onCancel}><Trans>Cancel</Trans></button>
      <button type="button" data-focus="own" onClick={()=>onKey(' ')}><Trans>Space</Trans></button>
      <button type="button" data-focus="own" aria-label={t`Backspace`} onClick={()=>onKey('Backspace')}><LuDelete aria-hidden/></button>
      <button type="button" data-focus="own" data-primary="" onClick={onDone}><Trans>Done</Trans></button>
    </div>
  </section>;
}

/** An original Xbox-layout silhouette. The adjacent list provides all labels to screen readers. */
function ControllerIllustration() {
  return <svg className="tsugi-controller-figure" viewBox="0 0 360 176" aria-hidden="true">
    <g className="tsugi-controller-shell">
      <path d="M92 34h40l15 13h66l15-13h40c18 0 33 12 38 29l27 73c6 19-9 31-23 27-9-2-26-17-47-33a39 39 0 0 0-25-10H122a39 39 0 0 0-25 10c-21 16-38 31-47 33-14 4-29-8-23-27l27-73c5-17 20-29 38-29Z"/>
      <path d="M77 36v-8c0-7 6-13 13-13h33c7 0 13 6 13 13v8m88 0v-8c0-7 6-13 13-13h33c7 0 13 6 13 13v8" fill="none"/>
      <path d="M49 132c10-25 15-49 37-54m225 54c-10-25-15-49-37-54" fill="none"/>
    </g>
    <g className="tsugi-controller-inputs">
      <circle cx="112" cy="69" r="18"/><circle cx="112" cy="69" r="12"/>
      <circle cx="215" cy="104" r="16"/><circle cx="215" cy="104" r="10"/>
      <path d="M133 89h12v10h10v12h-10v10h-12v-10h-10V99h10Z"/>
      <circle cx="264" cy="52" r="9"/><circle cx="249" cy="67" r="9"/><circle cx="279" cy="67" r="9"/>
      <circle cx="264" cy="82" r="9" className="tsugi-controller-confirm"/>
      <rect x="182" y="61" width="17" height="13" rx="4"/>
      <path d="M187 65h7m-7 3h7m-7 3h7" fill="none"/>
      <circle cx="169" cy="67" r="6"/>
    </g>
    <g className="tsugi-controller-svg-labels" textAnchor="middle">
      <text x="106" y="30">LB</text><text x="254" y="30">RB</text>
      <text x="264" y="56">Y</text><text x="249" y="71">X</text><text x="279" y="71">B</text><text x="264" y="86">A</text>
    </g>
  </svg>;
}

export function ControllerSettingsGuide() {
  const commands = [
    { button: t`D-pad / left stick`, action: t`Move between cards and controls` },
    { button: 'A', action: t`Select, or show player controls` },
    { button: 'B', action: t`Back or close a menu` },
    { button: 'X', action: t`Play or pause video` },
    { button: 'Y', action: t`Open options for the focused item` },
    { button: t({message:'LB / RB',comment:'Physical Xbox controller bumper labels; keep LB and RB as printed.'}), action: t`Skip backward or forward in video` },
    { button: t`Menu`, action: t`Open the Movies & TV search keyboard` },
  ];
  return <section data-ui="controller-settings" className="tsugi-controller-guide tsugi-settings-section">
    <h3 className="tsugi-settings-section-header"><LuGamepad2 aria-hidden/><Trans>Xbox-layout controller</Trans></h3>
    <p><Trans>Connect a compatible controller and press a button to begin. These are the default controls.</Trans></p>
    <ControllerIllustration/>
    <dl>{commands.map(({button,action})=><div key={button}><dt><kbd>{button}</kbd></dt><dd>{action}</dd></div>)}</dl>
  </section>;
}
