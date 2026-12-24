import { useId, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiChevronDown, FiSliders } from 'react-icons/fi';
import { SiGooglegemini, SiNvidia } from 'react-icons/si';
import {
  type MediaPlannerProvider,
  setMediaPlannerPreference,
  supportsMediaPlanner,
  useMediaPlannerPreference,
} from '@/lib/media-planner';

export function MediaPlannerKeyMenu({ disabled, questions = false }: { disabled?: boolean; questions?: boolean }) {
  const preference = useMediaPlannerPreference();
  const [draft, setDraft] = useState('');
  const providerId = useId();
  const keyId = useId();
  const privacyId = useId();
  const available = supportsMediaPlanner();
  const hasKey = Boolean(preference.key);
  const draftKey = draft.trim();
  const choose = (provider: MediaPlannerProvider) => {
    setDraft('');
    setMediaPlannerPreference(provider);
  };
  const save = () => {
    if (!disabled && draftKey && preference.provider !== 'none') {
      setMediaPlannerPreference(preference.provider, draftKey);
      setDraft('');
    }
  };

  return <details className="group min-w-0 text-sm" data-ui="media-planner-key-menu"
    onToggle={event => { if (!event.currentTarget.open) setDraft(''); }}>
    <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-[--tsugi-ink] hover:bg-[--tsugi-panel] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[--tsugi-accent] [&::-webkit-details-marker]:hidden" data-focus="own">
      <FiSliders aria-hidden="true" className="shrink-0" />
      <Trans>AI settings</Trans>
      <FiChevronDown aria-hidden="true" className="shrink-0 text-[--tsugi-muted] group-open:rotate-180" />
    </summary>
    <div className="mt-2 grid max-w-xl gap-3 text-[--tsugi-ink]">
      <p className="leading-relaxed text-[--tsugi-muted]">{questions && available
        ? <Trans>A key enables Ask AI for media questions. It can also help rank Double Feature and Music Mix previews; both work without a key.</Trans>
        : <Trans>Recommendations don’t need an AI key. Double Feature and Music Mix also work without one. A key only helps rank their results.</Trans>}</p>
      {questions && available && <p className="leading-relaxed text-[--tsugi-muted]"><Trans>Questions go to your AI provider. Your library and activity stay on this device.</Trans></p>}
      {!available ? <p className="text-[--tsugi-muted]"><Trans>Cloud ranking is available only in Windows developer previews.</Trans></p> : <>
        <label className="grid gap-1.5" htmlFor={providerId}>
          <span className="flex items-center gap-2"><Trans>AI provider</Trans>
            {preference.provider==='nvidia' && <SiNvidia aria-hidden="true"/>}
            {preference.provider==='gemini' && <SiGooglegemini aria-hidden="true"/>}
          </span>
          <select id={providerId} className="tsugi-read-input min-h-11 w-full min-w-0" value={preference.provider}
            disabled={disabled} onChange={event => {
              const provider = event.currentTarget.value;
              if (provider === 'none' || provider === 'nvidia' || provider === 'gemini') choose(provider);
            }}>
            <option value="none">{t`None (on-device ranking)`}</option>
            <option value="nvidia">NVIDIA</option>
            <option value="gemini">{t`Google Gemini`}</option>
          </select>
        </label>
        {preference.provider !== 'none' && <>
          <p id={privacyId} className="leading-relaxed text-[--tsugi-muted]"><Trans>When you request a preview, your cue and shortlisted titles with film or track details go to your selected provider. TSUGI does not send your history, playback links, or media account details.</Trans></p>
          <label className="grid gap-1.5" htmlFor={keyId}>
            <span><Trans>API key</Trans></span>
            <input id={keyId} type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
              maxLength={256} aria-describedby={privacyId} value={draft} disabled={disabled}
              placeholder={hasKey ? t`Enter a replacement key` : undefined}
              className="tsugi-read-input min-h-11 w-full min-w-0"
              onChange={event => setDraft(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); save(); }
              }}/>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="tsugi-read-action min-h-11" disabled={disabled || !draftKey} onClick={save}><Trans>Use for this session</Trans></button>
            {hasKey && <button type="button" className="tsugi-read-action min-h-11" disabled={disabled}
              onClick={() => choose(preference.provider)}><Trans>Clear key</Trans></button>}
          </div>
          <p role="status" className="leading-relaxed text-[--tsugi-muted]">
            {hasKey
              ? <Trans>Key ready for this session on this device. It isn’t saved or synced.</Trans>
              : <Trans>Use a developer key. It isn’t saved or synced. Don’t include sensitive information in a cue. Provider limits and charges may apply.</Trans>}
          </p>
        </>}
      </>}
    </div>
  </details>;
}
