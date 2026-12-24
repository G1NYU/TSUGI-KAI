import { Trans } from '@lingui/react/macro';

export function repositoryAddress(index: string | null | undefined): string | undefined {
  if (!index) return undefined;
  try {
    const url = new URL(index);
    return url.protocol === 'https:' ? url.host + url.pathname : undefined;
  } catch { return undefined; }
}

export function ReaderRepositoryOrigin({ index, name }: { index?: string | null; name?: string }) {
  const address = repositoryAddress(index);
  return <span className="yomi-repository-origin" data-ui="reader-repository-origin">
    <span><Trans id="Repository">Repository</Trans></span>
    {name || address ? <strong>{name ?? address}</strong> : <strong><Trans id="Not recorded">Not recorded</Trans></strong>}
    {name && address && <small>{address}</small>}
  </span>;
}
