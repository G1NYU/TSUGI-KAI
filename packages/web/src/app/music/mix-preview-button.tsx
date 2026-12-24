import { t } from '@lingui/core/macro';
import { FiMusic, FiSearch } from 'react-icons/fi';
import { DynamicActionLabel } from '@/components/dynamic-action-label';

export function MixPreviewButton({ available, pending }: { available: boolean; pending: boolean }) {
  const label = pending ? t`Finding tracks…` : t`Preview mix`;
  const Icon = pending ? FiSearch : FiMusic;
  return <button type="submit" className="tsugi-read-action relative max-w-full justify-self-start aria-disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[--tsugi-accent]"
    data-ui="mix-preview-button" data-focus="own" aria-label={label} aria-busy={pending || undefined}
    aria-disabled={pending || undefined} disabled={!available}>
    <DynamicActionLabel label={label} icon={<Icon/>}/>
  </button>;
}
