import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiImage } from 'react-icons/fi';
import { HOME_BACKGROUND_EDGE, HOME_BACKGROUND_MB, prepareHomeBackground, saveHomeBackground, useHomeBackground } from '@/lib/home-background';

export function HomeBackgroundSetting() {
  const background = useHomeBackground();
  const heading = React.useId();
  const hint = React.useId();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const chooseButton = React.useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  async function change(file: File | null) {
    setBusy(true);
    setNotice('');
    let image: Blob | null;
    try {
      image = file ? await prepareHomeBackground(file) : null;
    } catch (error) {
      setNotice(error instanceof Error && error.message === 'size'
        ? t`Choose an image no larger than ${HOME_BACKGROUND_MB} MB.`
        : t`Choose a valid JPG, PNG or WebP no larger than ${HOME_BACKGROUND_EDGE} pixels on either side.`);
      setBusy(false);
      return;
    }
    try {
      await saveHomeBackground(image);
      setNotice(file ? t`Home background updated.` : t`Default Home background restored.`);
    } catch {
      setNotice(t`Couldn’t save the Home background. Your previous choice was kept.`);
    } finally { setBusy(false); }
  }
  return <section className="tsugi-app-general" data-ui="tsugi-home-background-setting" aria-labelledby={heading} aria-busy={busy}>
    <h3 id={heading}><FiImage aria-hidden/><Trans>Home background</Trans></h3>
    <p id={hint}><Trans>Choose a JPG, PNG or WebP up to {HOME_BACKGROUND_MB} MB and {HOME_BACKGROUND_EDGE} pixels on either side. The image stays on this device and only changes Home.</Trans></p>
    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden aria-labelledby={heading}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void change(file);
      }}/>
    <div className="tsugi-home-background-actions">
      <button ref={chooseButton} type="button" className="tsugi-read-action tsugi-file-action" aria-disabled={busy} aria-describedby={hint} onClick={() => { if (!busy) fileInput.current?.click(); }}><Trans>Choose image</Trans></button>
      {background && <button type="button" className="tsugi-read-action" aria-disabled={busy} onClick={() => {
        if (busy) return;
        chooseButton.current?.focus();
        void change(null);
      }}><Trans>Restore default background</Trans></button>}
    </div>
    <p role="status" className="tsugi-home-background-status">{notice}</p>
  </section>;
}
