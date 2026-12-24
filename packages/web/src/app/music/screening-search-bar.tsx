import type { ComponentProps, ReactNode, Ref } from 'react';
import { t } from '@lingui/core/macro';
import { FiSearch } from 'react-icons/fi';
import { SearchAction } from '@/components/shell/search-controls';

type Props = Omit<ComponentProps<'form'>, 'children'> & {
  inputRef: Ref<HTMLInputElement>;
  inputId?: string;
  inputLabel: string;
  placeholder: string;
  query: string;
  limit: number;
  shortcut?: string;
  submitDisabled?: boolean;
  closeLabel?: string;
  inputClassName?: string;
  onQueryChange(query: string): void;
  onClose?(): void;
  children?: ReactNode;
};

/** In-workspace video search, shared by Theme Videos and INK. */
export function ScreeningSearchBar({
  inputRef, inputId, inputLabel, placeholder, query, limit, shortcut, submitDisabled,
  closeLabel, onQueryChange, onClose, children, inputClassName, className='', ...form
}: Props) {
  const search = t`Search`;
  return <form {...form} data-tsugi-search="bar" className={`screening-search ${className}`}>
    <label className="screening-search-field" data-tsugi-search-entry><FiSearch aria-hidden/>
      <input id={inputId} ref={inputRef} type="search" className={inputClassName} aria-label={inputLabel} aria-keyshortcuts={shortcut}
        value={query} maxLength={limit} placeholder={placeholder} onChange={event => onQueryChange(event.currentTarget.value)}/>
    </label>
    {children}
    <SearchAction className="screening-search-submit" disabled={submitDisabled} label={search}/>
    {closeLabel&&onClose&&<SearchAction className="screening-search-close" action="dismiss" label={closeLabel} onClick={onClose}/>}
  </form>;
}
