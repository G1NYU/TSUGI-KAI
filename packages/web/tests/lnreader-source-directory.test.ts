import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLNReaderSources, filterLNReaderSources, LNREADER_REPOSITORY_URL, parseLNReaderSources } from '../src/app/read/lnreader-source-directory';

afterEach(() => vi.unstubAllGlobals());

const entry = { id: 'publicsource', name: 'Example Novels', lang: 'English', site: 'https://novels.example.org/',
  url: 'https://example.org/plugin.js', customCSS: 'https://example.org/custom.css', iconUrl: 'https://example.org/icon.png' };

describe('LNReader v3 source directory', () => {
  it('only carries inert metadata and excludes duplicate or invalid identities', () => {
    expect(parseLNReaderSources([entry, {...entry,id:'PUBLICSOURCE'}, {...entry,id:'../unsafe'}, {...entry,id:'arabic',lang:'\u200eالعربية',site:'https://arabic.example.org/'}])).toEqual([
      { id:'arabic',name:'Example Novels',language:'العربية',site:'https://arabic.example.org/' },
      { id:'publicsource',name:'Example Novels',language:'English',site:'https://novels.example.org/' },
    ]);
  });

  it.each(['javascript:alert(0)', 'https://127.0.0.1/', 'https://[::1]/', 'https://app.localhost/', 'https://user@example.com/',
    'https://example.com/?token=private', 'http://example.org', 'https://host.internal/', 'https://novels.example.org:8443/', 'url'])('does not expose %s as a website', site => {
    expect(parseLNReaderSources([{ ...entry, site }])[0]?.site).toBeUndefined();
  });

  it('accepts dotted plugin IDs used by the official index without treating them as paths', () => {
    expect(parseLNReaderSources([{...entry,id:'DDL.com'},{...entry,id:'foo..bar'},{...entry,id:'../foo'}]).map(row=>row.id)).toEqual(['DDL.com']);
  });

  it('filters by exact language and tokens across names and domains', () => {
    const rows = parseLNReaderSources([entry, {...entry,id:'frenchsource',name:'French books',lang:'Français',site:'https://fr.example.org/'}]);
    expect(filterLNReaderSources(rows, 'EXAMPLE  novels', 'English')).toHaveLength(1);
    expect(filterLNReaderSources(rows, 'example', 'Français').map(row=>row.id)).toEqual(['frenchsource']);
    expect(filterLNReaderSources(rows, 'English', 'Français')).toEqual([]);
  });

  it('fetches only the requested public index without credentials or redirects', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify([entry]), {headers: {'Content-Type':'text/plain'}}));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchLNReaderSources(new AbortController().signal)).resolves.toHaveLength(1);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(LNREADER_REPOSITORY_URL, expect.objectContaining({credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'}));
  });

  it('rejects invalid and oversized responses even without a content length', async () => {
    expect(()=>parseLNReaderSources({plugins:[]})).toThrow('lnreader-index-response');
    expect(()=>parseLNReaderSources(Array(1201).fill(entry))).toThrow('lnreader-index-response');
    vi.stubGlobal('fetch', async () => new Response(' '.repeat(512 * 1024 + 1)));
    await expect(fetchLNReaderSources(new AbortController().signal)).rejects.toThrow('lnreader-index-response');
  });
});
