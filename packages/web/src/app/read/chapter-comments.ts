export function discussionChapterNumber(number?: number) {
  if (typeof number !== 'number' || !Number.isFinite(number) || number <= 0) return;
  const text = String(number);
  return /^(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,4})?$/.test(text) ? text : undefined;
}

export function sharedChapterKey(series?: string, chapter?: number) {
  const number = discussionChapterNumber(chapter);
  return series && /^(?:mal|anilist|mangabaka):[1-9][0-9]{0,9}$/.test(series) && number
    ? 'manga-chapter:' + series + ':' + number : undefined;
}

export function sourceChapterKey(identity?: string) {
  return identity && /^[a-f0-9]{64}$/.test(identity) ? 'source-chapter:' + identity : undefined;
}
