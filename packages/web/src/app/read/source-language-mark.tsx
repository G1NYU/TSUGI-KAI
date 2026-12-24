import { FiGlobe } from 'react-icons/fi';

// Generic codes use the conventional flag for that language only where a
// recognizable association exists. A declared region wins over the generic
// mark. The adjacent name remains the actual language, not the country.
const languageFlags: Readonly<Record<string, string>> = {
  bg: 'BG', bn: 'BD', cs: 'CZ', da: 'DK', de: 'DE', el: 'GR', es: 'ES', fa: 'IR',
  fi: 'FI', fr: 'FR', he: 'IL', hi: 'IN', hu: 'HU', id: 'ID', it: 'IT', ja: 'JP',
  ko: 'KR', ms: 'MY', nl: 'NL', no: 'NO', pl: 'PL', pt: 'PT', ro: 'RO', ru: 'RU',
  sk: 'SK', sv: 'SE', th: 'TH', tr: 'TR', uk: 'UA', vi: 'VN', zh: 'CN',
};
const availableFlags = new Set([
  ...Object.values(languageFlags), 'AR', 'AT', 'AU', 'BE', 'BR', 'CA', 'CH', 'CN',
  'CO', 'GB', 'HK', 'IE', 'MX', 'NZ', 'PH', 'SG', 'TW', 'US',
]);

export function sourceLanguageMark(language: string): string | undefined {
  if (!language || language === 'all') return undefined;
  try {
    const locale = new Intl.Locale(language.replaceAll('_', '-'));
    if (locale.region) return availableFlags.has(locale.region) ? locale.region : undefined;
    if (locale.language === 'en') return 'EN';
    if (locale.language === 'zh' && locale.script === 'Hant') return undefined;
    return Object.hasOwn(languageFlags, locale.language) ? languageFlags[locale.language] : undefined;
  } catch { return undefined; }
}

export function SourceLanguageMark({ language }: { language: string }) {
  const mark = sourceLanguageMark(language);
  return mark
    ? <img className="yomi-language-mark" src={`/reader-marks/languages/${mark}.svg`} width={21} height={15} alt="" aria-hidden />
    : <FiGlobe className="yomi-language-mark yomi-language-mark-globe" aria-hidden />;
}
