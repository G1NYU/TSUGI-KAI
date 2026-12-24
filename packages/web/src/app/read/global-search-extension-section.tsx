import React from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { FiCheck, FiCompass, FiGlobe, FiMoreHorizontal } from 'react-icons/fi';
import { DropdownMenu, DropdownMenuItem, DropdownMenuLabel } from '@aiostreams/ui/dropdown-menu';
import { SourceLanguageMark } from './source-language-mark';
import type { SourceMetadata } from './source-metadata';
import './global-search-extension-section.css';

type SearchCatalogue = { mangas: readonly unknown[]; hasNextPage: boolean };

export type GlobalSearchVariant<TCatalogue extends SearchCatalogue> = {
  source: SourceMetadata;
  result?: TCatalogue;
  error?: string;
};

type Props<TCatalogue extends SearchCatalogue> = {
  name: string;
  variants: readonly GlobalSearchVariant<TCatalogue>[];
  busy: boolean;
  languageLabel: (language: string) => string;
  renderMatches: (variant: GlobalSearchVariant<TCatalogue> & { result: TCatalogue }) => React.ReactNode;
  onMore: (variant: GlobalSearchVariant<TCatalogue> & { result: TCatalogue }) => void;
  repository?: React.ReactNode;
};

export function GlobalSearchExtensionSection<TCatalogue extends SearchCatalogue>({
  name, variants, busy, languageLabel, renderMatches, onMore, repository,
}: Props<TCatalogue>) {
  const titleId = React.useId();
  const [selectedLanguage, setSelectedLanguage] = React.useState<string | null>(null);
  const languages = [...new Set(variants.map(variant => variant.source.lang))]
    .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b)));
  const language = selectedLanguage !== null && languages.includes(selectedLanguage) ? selectedLanguage : null;
  const visible = variants.filter(variant => language === null || variant.source.lang === language);
  const matches = visible.filter((variant): variant is GlobalSearchVariant<TCatalogue> & { result: TCatalogue } =>
    !!variant.result && (variant.result.mangas.length > 0 || variant.result.hasNextPage));
  const resultCount = matches.reduce((count, variant) => count + variant.result.mangas.length, 0);
  const unavailable = visible.filter(variant => variant.error);
  const empty = visible.filter(variant => variant.result && !variant.result.mangas.length && !variant.result.hasNextPage);
  const pending = visible.some(variant => !variant.result && !variant.error);
  const optionLabel = language === null ? t`All matches` : languageLabel(language);
  const languageOption = (code: string | null) => {
    const label = code === null ? t`All matches` : languageLabel(code);
    return <DropdownMenuItem key={code ?? 'all-matches'} role="menuitemradio" data-focus="own"
      aria-checked={language === code} textValue={label} onSelect={() => setSelectedLanguage(code)}>
      {code === null ? <FiGlobe aria-hidden /> : <SourceLanguageMark language={code} />}
      <span className="min-w-0 flex-1 break-words">{label}</span>{language === code && <FiCheck aria-hidden />}
    </DropdownMenuItem>;
  };
  return <section className="tsugi-search-source tsugi-search-extension" aria-labelledby={titleId}
    data-result-state={resultCount ? 'matches' : pending ? 'pending' : unavailable.length ? 'error' : 'empty'}>
    <header className="tsugi-search-source-header">
      <div className="tsugi-search-source-label"><FiCompass aria-hidden /><h3 id={titleId}>{name}</h3>{repository}</div>
      <div className="tsugi-search-extension-tools">
        {languages.length > 1 ? <DropdownMenu align="end" className="yomi-transfer-menu yomi-source-language-menu"
          aria-label={t`Result languages for ${name}`}
          trigger={<button type="button" className="tsugi-read-action yomi-source-language-chip"
            aria-label={t`Result language for ${name}: ${optionLabel}`}>
            {language === null ? <FiGlobe aria-hidden /> : <SourceLanguageMark language={language} />}
            <span>{optionLabel}</span><FiMoreHorizontal aria-hidden />
          </button>}>
          <DropdownMenuLabel><Trans>Result language</Trans></DropdownMenuLabel>
          {languageOption(null)}
          {languages.map(languageOption)}
        </DropdownMenu> : languages[0] && <span className="tsugi-search-extension-language">
          <SourceLanguageMark language={languages[0]} />{languageLabel(languages[0])}
        </span>}
        <span className="tsugi-search-result-count"><Trans id="Results">Results</Trans> <span data-count-badge="compact">
          {resultCount}{matches.some(variant => variant.result.hasNextPage) ? '+' : ''}
        </span></span>
      </div>
    </header>
    {matches.map(variant => <div key={variant.source.id} className="tsugi-search-extension-matches">
      {language === null && languages.length > 1 && <div className="tsugi-search-extension-language">
        <SourceLanguageMark language={variant.source.lang} />{languageLabel(variant.source.lang)}
      </div>}
      {renderMatches(variant)}
      {variant.result.hasNextPage && <button type="button" className="tsugi-read-action"
        disabled={busy} onClick={() => onMore(variant)} aria-description={languageLabel(variant.source.lang)}>
        <Trans id="More results">More results</Trans>
      </button>}
    </div>)}
    {pending && !matches.length && <p className="tsugi-search-extension-status"><Trans>Checking this source…</Trans></p>}
    {variants.length === 1 ? <>
      {empty.length > 0 && <p className="tsugi-search-extension-status"><Trans id="No matches.">No matches.</Trans></p>}
      {unavailable.map(variant => <p key={variant.source.id} className="tsugi-search-extension-status">{variant.error}</p>)}
    </> : empty.length + unavailable.length > 0 && <details className="tsugi-search-extension-status">
      <summary>
        {empty.length > 0 && <Plural value={empty.length} one="# source with no matches" other="# sources with no matches" />}
        {!!empty.length && !!unavailable.length && ' · '}
        {unavailable.length > 0 && <Plural value={unavailable.length} one="# source unavailable" other="# sources unavailable" />}
      </summary>
      <ul>{[...empty, ...unavailable].map(variant => <li key={variant.source.id}>
        <span className="tsugi-search-extension-language"><SourceLanguageMark language={variant.source.lang} />
          {languageLabel(variant.source.lang)}</span>
        {variant.error || <Trans id="No matches.">No matches.</Trans>}
      </li>)}</ul>
    </details>}
  </section>;
}
