/** Tenrai's schedule is grouped by broadcast day in Japan, not stream release time. */
export const animeScheduleDays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'] as const;
export type AnimeScheduleDay=typeof animeScheduleDays[number];
export function japanBroadcastDay(at=new Date()):AnimeScheduleDay {
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed locale and timezone for provider weekday keys.
  const day=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Asia/Tokyo'}).format(at).toLowerCase();
  return animeScheduleDays.find(value=>value===day)??'sunday';
}
export function animeScheduleEndpoint(day:AnimeScheduleDay,page=1):string {
  return 'schedules?filter='+day+'&sfw=true&limit=25&page='+page;
}
type ScheduledAnime={id:string;name:string;airing?:boolean;broadcast?:{day:string;time:string;timezone:string}};
export function dailyBroadcasts<T extends ScheduledAnime>(items:T[],day:AnimeScheduleDay):T[] {
  const result=new Map<string,T>();
  for(const item of items){
    const broadcast=item.broadcast,sourceDay=broadcast?.day.toLowerCase();
    if(item.airing!==true||!broadcast||!/^([01]\d|2[0-3]):[0-5]\d$/.test(broadcast.time)||(sourceDay!==day&&sourceDay!==day+'s'))continue;
    if(!result.has(item.id))result.set(item.id,item);
  }
  return [...result.values()].sort((a,b)=>a.broadcast!.time.localeCompare(b.broadcast!.time)||a.name.localeCompare(b.name));
}

const FOLLOWS_LIMIT = 256;
function exactAiringId(value: unknown): value is string {
  return typeof value === 'string' && /^mal:[1-9]\d{0,9}$/.test(value) && Number(value.slice(4)) <= 2147483647;
}
function followsKey(profileId: number) {
  if (!Number.isSafeInteger(profileId) || profileId < 1 || profileId > 0xffffffff) throw Error('anime-schedule-profile');
  return 'tsugi-anime-schedule-follow-v1:' + profileId;
}
export function readAnimeScheduleFollows(storage: Pick<Storage,'getItem'>, profileId: number): Set<string> {
  const raw = storage.getItem(followsKey(profileId));
  if (!raw) return new Set();
  if (raw.length > 8192) throw Error('anime-schedule-follows');
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data) || data.length > FOLLOWS_LIMIT || !data.every(exactAiringId)) throw Error('anime-schedule-follows');
  return new Set(data);
}
export function toggleAnimeScheduleFollow(storage: Pick<Storage,'getItem'|'setItem'>, profileId: number, id: string) {
  if (!exactAiringId(id)) throw Error('anime-schedule-id');
  const rows = readAnimeScheduleFollows(storage,profileId);
  if (rows.has(id)) rows.delete(id);
  else {
    if (rows.size >= FOLLOWS_LIMIT) throw Error('anime-schedule-follow-limit');
    rows.add(id);
  }
  storage.setItem(followsKey(profileId),JSON.stringify([...rows]));
  return rows;
}

/** Use the occurrence in the selected broadcast week to account for a local
 * date boundary and DST. The catalogue's day grouping itself stays Japanese. */
export function localAiringTime(day: AnimeScheduleDay, time: string, origin: string, at = new Date(), timeZone?: string, locale?: string) {
  if (origin !== 'Asia/Tokyo' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Number.isFinite(at.getTime())) return undefined;
  const [hours,minutes] = time.split(':').map(Number);
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed locale and timezone for date arithmetic.
  const japan = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(at);
  const piece = (type: 'year'|'month'|'day') => Number(japan.find(part=>part.type===type)?.value);
  const difference = (animeScheduleDays.indexOf(day)-animeScheduleDays.indexOf(japanBroadcastDay(at))+7)%7;
  const airing = new Date(Date.UTC(piece('year'),piece('month')-1,piece('day')+difference,hours-9,minutes));
  try {return new Intl.DateTimeFormat(locale,{weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short',timeZone}).format(airing);}
  catch {return undefined;}
}
