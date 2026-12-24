import { t } from '@lingui/core/macro';
import { TsugiIcon } from '@/components/tsugi-icons';
import type { ComponentProps } from 'react';
import { FiArrowRight, FiSearch, FiX } from 'react-icons/fi';

type FieldProps = ComponentProps<'input'> & { fieldClass?: string };

/** A compact live search/filter with the same frame and focus treatment as the screening bar. */
export function CompactSearch({fieldClass, ...input}:FieldProps) {
  return <label className={fieldClass} data-tsugi-search="compact">
    <FiSearch aria-hidden/>
    <input {...input}/>
  </label>;
}

type SpotlightFieldProps = Omit<ComponentProps<'input'>, 'value'|'placeholder'> & {
  value: string;
  placeholder: string;
  onClear(): void;
};

/** The one approved floating Spotlight field, including animated prompt and clear control. */
export function SpotlightField({value,placeholder,onClear,...input}:SpotlightFieldProps) {
  return <div className="tsugi-watch-search-field tsugi-spotlight-field" data-tsugi-search="compact">
    <TsugiIcon name="search"/>
    <input {...input} type="search" value={value} placeholder={placeholder}/>
    {!value&&<span key={placeholder} className="tsugi-spotlight-placeholder" aria-hidden="true">{placeholder}</span>}
    {!!value&&<button type="button" className="tsugi-watch-search-clear tsugi-spotlight-clear" title={t`Clear search`} aria-label={t`Clear search`} onClick={onClear}><TsugiIcon name="clear"/></button>}
  </div>;
}

type ActionProps = Omit<ComponentProps<'button'>, 'children'|'aria-label'> & {
  label: string;
  action?: 'submit' | 'dismiss';
};

/** Shared icon actions. No simulated submit or dismiss controls on live filters. */
export function SearchAction({label, action='submit', ...button}:ActionProps) {
  return <button type={action==='submit'?'submit':'button'} {...button} data-tsugi-search-action={action} aria-label={label} title={label}>
    {action==='submit'?<FiArrowRight aria-hidden/>:<FiX aria-hidden/>}
  </button>;
}
