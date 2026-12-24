/** Use a bigger rendition of a known public Apple Music cover in the
 * editorial hero only. Leave URLs with signed parameters, unknown sizes,
 * non-Apple hosts, and the rest of the app's artwork pipeline untouched. */
export function largerDiscoverCover(original: string): string {
  let url: URL;
  try { url = new URL(original); } catch { return original; }
  if (url.protocol !== 'https:' || !/^is[1-5]-ssl\.mzstatic\.com$/.test(url.hostname) ||
    !url.pathname.startsWith('/image/thumb/Music') || url.search || url.hash || url.port || url.username || url.password) return original;
  const rendition = /\/(\d{2,4})x(\d{2,4})bb\.(jpg|jpeg|png)$/i.exec(url.pathname);
  if (!rendition || rendition[1] !== rendition[2] || Number(rendition[1]) >= 1200) return original;
  url.pathname = url.pathname.slice(0, -rendition[0].length) + '/1200x1200bb.' + rendition[3];
  return url.href;
}
