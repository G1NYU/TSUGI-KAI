import { parseYouTubeMusicHome } from './youtube-music';

type Row = Record<string, unknown>;
export type MusicMood = { title: string; token: string };
export type MusicMoodGroup = { title: string; items: MusicMood[] };

const object = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const title = (value: unknown) => typeof value === 'string' && value.trim() && value.length <= 200 &&
  !/[\x00-\x1f\x7f]|:\/\//.test(value) ? value.trim() : '';

export function musicMoodGroups(response: unknown): MusicMoodGroup[] {
  const groups = array(object(response).groups);
  const seen = new Set<string>();
  if (groups.length > 20) return [];
  return groups.flatMap(raw => {
    const group = object(raw), heading = title(group.title), rows = array(group.items);
    if (!heading || rows.length > 80) return [];
    const items = rows.flatMap(candidate => {
      const row = object(candidate), name = title(row.title), token = row.token;
      if (!name || typeof token !== 'string' || token.length > 512 || !/^[\w-]{8,}(?:=|%3D|%3d){0,2}$/.test(token) || seen.has(token)) return [];
      seen.add(token);
      return [{ title: name, token }];
    });
    return items.length ? [{ title: heading, items }] : [];
  });
}

/** Read only the chosen page's first-tab shelves, never unrelated navigation. */
export function musicMoodShelves(response: unknown) {
  const content = object(object(response).contents);
  const tab = object(array(object(content.singleColumnBrowseResultsRenderer).tabs)[0]);
  const sectionList = object(object(object(tab.tabRenderer).content).sectionListRenderer);
  const sections = array(sectionList.contents);
  if (sections.length > 30) return [];
  const shelves = sections.flatMap(value => {
    const row = object(value);
    if (row.musicCarouselShelfRenderer || row.musicShelfRenderer) return [row];
    const grid = object(row.gridRenderer);
    const heading = object(object(grid.header).gridHeaderRenderer).title;
    return heading ? [{ musicCarouselShelfRenderer: {
      header: { musicCarouselShelfBasicHeaderRenderer: { title: heading } }, contents: array(grid.items),
    } }] : [];
  });
  return parseYouTubeMusicHome(shelves);
}
