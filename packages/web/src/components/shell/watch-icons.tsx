/* eslint-disable lingui/no-unlocalized-strings -- Lucide path data. */
/* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
const glyphs = {
  ToriiGate: <path d="M2.5 4.5Q12 7 21.5 4.5M4.5 8.5h15M3.5 12.5h17M7.5 8.5l-.7 12m9.7-12 .7 12M12 8.5v4"/>,
  BookOpen: <><path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/></>,
  Library: <path d="M3 4v16M7 4v16M11 7v13m4-16 6 16"/>,
  Novel: <><path d="M19 17H6a3 3 0 0 0 0 5h13V2H6a3 3 0 0 0-3 3v14"/><path d="M9 2v9l3-2 3 2V2"/></>,
  Manga: <><rect x="3" y="2" width="18" height="20" rx="3"/><path d="M3 10h18M10 10l-3 12M14 2v8"/></>,
  Stories: <><rect x="2" y="5" width="20" height="15" rx="4"/><path d="M10 9l5 3.5-5 3.5z"/></>,
  Feed: <path d="M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9M5 19h.1" />,
  Grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  Bell: <path d="M6 9a6 6 0 1 1 12 0c0 5 3 6 3 8H3c0-2 3-3 3-8Zm4 11q2 3 4 0"/>,
  Folder: <path d="M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z"/>,
  FolderOpen: <path d="M3 19 2 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v2M3 19l3-8h16l-3 9H4z"/>,
  Migrate: <path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>,
  Queue: <path d="M3 5h17M3 12h8M3 19h6m6-9 7 5-7 5z"/>,
  Resume: <><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/></>,
  Disc: <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/><path d="M6 12a6 6 0 0 1 6-6m6 6a6 6 0 0 1-6 6"/></>,
  Radio: <><circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14"/></>,
  Mic: <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/></>,
  MusicLibrary: <><path d="M3 5v14M7 5v14M19 15V4l3 2"/><ellipse cx="15.5" cy="16.5" rx="3.5" ry="3"/></>,
  Plug: <path d="m12 6 6 6m-2-8 2-2m2 6 2-2M7 11l-3 3a4 4 0 0 0 6 6l3-3zm2 2 3-3m-1 5 3-3M5 19l-3 3M12 6l2-2a4 4 0 0 1 6 6l-2 2"/>,
  Vault: <><rect x="2" y="3" width="20" height="18" rx="4"/><circle cx="10" cy="12" r="4"/><path d="M18 10v4m-8-2h.01"/></>,
  List: <path d="M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3"/>,
  Pending: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
  Completed: <><circle cx="12" cy="12" r="10"/><path d="m7.5 12 3 3 6-6"/></>,
  Batch: <path d="M3 5h17M3 12h8M3 19h6m8-8v10m-5-5h10"/>,
  Update: <path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 8V8m-3 3 3-3 3 3"/>,
  Down: <path d="m6 9 6 6 6-6"/>,
  Chevrons: <path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>,
  People: <><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-17a4 4 0 0 1 0 8m1 3a5 5 0 0 1 4 5"/></>,
  User: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/></>,
  Back: <path d="M20 12H4m7-7-7 7 7 7"/>,
  Image: <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m6 21 9-10 6 6"/></>,
  Theme: <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>,
  TasteKey: <><rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M8 8.5h8M12 8.5v7"/></>,
  Keyboard: <><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 10h.2M10 10h.2M14 10h.2M18 10h.2M8 15h8"/></>,

  Menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  PanelLeftOpen: <><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/></>,
  PanelLeftClose: <><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/></>,
  Search: <><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></>,
  WelcomeMat: <path d="M5.7 6.75h12.6a1.5 1.5 0 0 1 1.45 1.13l2.05 8.2A1.35 1.35 0 0 1 20.5 17.75h-17a1.35 1.35 0 0 1-1.3-1.67l2.05-8.2A1.5 1.5 0 0 1 5.7 6.75ZM9 10.4h6m-7 3.7h8"/>,
  MusicNotes: <><path d="M9 17V6l12-3v11.5M9 9l12-3"/><ellipse cx="5.8" cy="17.6" rx="3.2" ry="2.4"/><ellipse cx="17.8" cy="15.1" rx="3.2" ry="2.4"/></>,
  House: <><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></>,
  Journal: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18m3-12h4m-4 4h4m-4 4h2"/></>,
  Compass: <><circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/></>,
  TvMinimal: <><path d="M7 21h10"/><rect width="20" height="14" x="2" y="3" rx="2"/></>,
  CalendarDays: <><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></>,
  History: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></>,
  Heart: <><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/></>,
  Bookmark: <><path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/></>,
  Settings: <><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></>,
  SlidersHorizontal: <><path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/></>,
  Play: <><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/></>,
  Pause: <><rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/></>,
  Ellipsis: <><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></>,
  Download: <><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></>,
  Clapperboard: <><path d="m12.296 3.464 3.02 3.956"/><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="m6.18 5.276 3.1 3.899"/></>,
  AudioLines: <><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></>,
  Layers: <><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></>,
  RotateCcw: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></>,
  X: <><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>,
  Trash2: <><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>,
  Plus: <><path d="M5 12h14"/><path d="M12 5v14"/></>,
};

export type SidebarIconName = keyof typeof glyphs;
export function WatchIcon({name, rail, ...props}: {name: SidebarIconName; rail?: string} & Omit<import('react').SVGProps<SVGSVGElement>, 'name'>) {
  return <svg {...props} data-tsugi-icon={name} aria-hidden="true" focusable="false" data-rail-glyph={rail} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{glyphs[name]}</svg>;
}

export function TasteKeyIcon(props: import('react').SVGProps<SVGSVGElement>) {
  return <WatchIcon {...props} name="TasteKey"/>;
}

export const heartPath='M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.3l8.8-8.8a5.5 5.5 0 0 0 0-7.8Z';
const navigation={
  anime:'ToriiGate',following:'Bookmark',home:'WelcomeMat',discover:'Compass',tv:'TvMinimal',amv:'Clapperboard',
  calendar:'CalendarDays',heart:'Heart',list:'Queue',history:'History',taste:'Journal',
} as const;
export function navigationIcon(icon:keyof typeof navigation,continuing:boolean){
  return continuing?'Resume':navigation[icon];
}

const preferences: Partial<Record<string, SidebarIconName>> = {
  addons:'Layers', plugins:'Plug', manual:'Plus', artwork:'Image', interface:'Grid',
  theme:'Theme', shortcuts:'Keyboard', profile:'User', anime:'ToriiGate', 'anime-import':'Download',
};
export function settingsIcon(id: string) { return preferences[id]; }
export const mediaIcons = { video: 'Clapperboard', music: 'MusicNotes', read: 'BookOpen', vault: 'Vault' } as const;
export const referenceGlyphs: Partial<Record<string, SidebarIconName>> = {
  home:'WelcomeMat', discover:'Compass', search:'Search', favourites:'Heart', 'streaming-hubs':'Layers',
  calendar:'CalendarDays', history:'History', live:'TvMinimal', queue:'Queue', activity:'History',
  downloads:'Download', party:'People', playlists:'List', taste:'TasteKey', 'switch-user':'Migrate',
};
export const readerIcons = {
  library: 'Library', history: 'History', updates: 'Bell', downloads: 'Download', categories: 'Folder', migrate: 'Migrate', batch: 'Batch'
} as const;
