import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import {
  type FontRef, importSubtitleFont, listSubtitleFonts, removeSubtitleFont,
} from '@/lib/hosts/shell/subtitle-fonts';

export function SubtitleFontPicker({ selected, onSelect }: {
  selected?: string;
  onSelect: (font?: FontRef) => void;
}) {
  const inputId = React.useId();
  const [fonts, setFonts] = React.useState<FontRef[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    void listSubtitleFonts().then(list => {
      if (alive) setFonts(list);
    }, () => {
      if (alive) setError(t`Could not read the uploaded fonts.`);
    });
    return () => { alive = false; };
  }, []);
  const current = fonts.find(font => font.id === selected);
  async function add(file: File) {
    setBusy(true);
    setError('');
    try {
      const { id, family } = await importSubtitleFont(file);
      const font = { id, family };
      setFonts(old => old.some(item => item.id === id) ? old : [...old, font]);
      onSelect(font);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(code === 'font-size' ? t`Choose a font file under 4 MB.` :
        code === 'font-limit' ? t`Remove an uploaded font before adding another.` :
        code === 'font-format' || code === 'font-family' ? t`Choose a supported .ttf or .otf font.` :
        t`Could not add that subtitle font.`);
    } finally { setBusy(false); }
  }
  async function remove(font: FontRef) {
    setBusy(true);
    setError('');
    try {
      await removeSubtitleFont(font.id);
      setFonts(old => old.filter(entry => entry.id !== font.id));
      if (selected === font.id) onSelect();
    } catch {
      setError(t`Could not remove that subtitle font.`);
    } finally { setBusy(false); }
  }
  return <div className="tsugi-subtitle-font-picker" data-ui="subtitle-font-picker">
    <label htmlFor={inputId}><Trans>Upload font</Trans></label>
    <input id={inputId} type="file" accept=".ttf,.otf" disabled={busy} onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void add(file);
    }}/>
    <small><Trans>TTF or OTF, up to 4 MB. Fonts stay on this device.</Trans></small>
    {fonts.length > 0 && <div className="tsugi-subtitle-font-actions">
      <select aria-label={t`Uploaded fonts`} value={current?.id ?? ''} disabled={busy} onChange={event => {
        const font = fonts.find(entry => entry.id === event.target.value);
        if (font) onSelect(font);
        else onSelect();
      }}>
        <option value="">{t`Use font setting above`}</option>
        {fonts.map(font => <option key={font.id} value={font.id}>{font.family}</option>)}
      </select>
      {current && <button type="button" className="tsugi-subtitle-text-button" disabled={busy} onClick={() => void remove(current)}><Trans>Remove font</Trans></button>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
