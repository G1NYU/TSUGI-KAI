export type TasteCommandScope = 'library'|'movie'|'series'|'anime'|'music'|'manga'|'books'|'light-novels';
type Intent =
  | { kind: 'search'; scope: TasteCommandScope; query: string }
  | { kind: 'question'; question: string }
  | { kind: 'related-anime'; title: string }
  | { kind: 'mix'; prompt?: string }
  | { kind: 'continue'|'library'|'double-feature'|'unsupported' };

const scopeNames: Record<string,TasteCommandScope> = {
  movie:'movie', movies:'movie', film:'movie', films:'movie', series:'series', anime:'anime',
  music:'music', manga:'manga', book:'books', books:'books', 'light novel':'light-novels', 'light novels':'light-novels', library:'library',
};
const clean = (value:string) => value.trim().replace(/^["“]|["”]$/g,'').trim();

export function parseTasteCommand(value: string, scope: TasteCommandScope): Intent {
  const text = value.normalize('NFKC').trim().slice(0,200);
  const question = text.replaceAll('’',"'").replace(/[.!?]+$/,'').trim();
  if (/^(what did i leave unfinished|what am i watching|continue watching|show (my )?unfinished (titles|shows|movies|films))$/i.test(question)) return {kind:'continue'};
  if (/^(what(?:'s| is) in my library|show (me )?my library|open my library)$/i.test(question)) return {kind:'library'};
  const mix=/^(?:make|build|plan) (?:me )?(?:a |my )?(?:music )?(?:(.{1,64}) )?mix(?: from my (?:music )?sources)?$/i.exec(question);
  if (mix) return mix[1]?.trim() ? {kind:'mix',prompt:mix[1].trim()} : {kind:'mix'};
  if (/^(make|build|plan|find) (me )?a double feature$/i.test(question)) return {kind:'double-feature'};
  const related = /^(?:find|recommend|show me) (?:me )?anime (?:like|similar to) (.+)$/i.exec(question);
  if (related && clean(related[1])) return {kind:'related-anime',title:clean(related[1])};
  const prefixed = /^(movie|movies|film|films|series|anime|music|manga|book|books|light novels?|library)\s*:\s*(.+)$/i.exec(text)
    ?? /^(?:search|find|look up) (?:for )?(?:in )?(movies?|films?|series|anime|music|manga|books?|light novels?|library)(?: for)?\s+(.+)$/i.exec(question);
  if (prefixed && clean(prefixed[2]) && !/^(?:like|similar to)\b/i.test(prefixed[2])) {
    return {kind:'search',scope:scopeNames[prefixed[1].toLowerCase()],query:clean(prefixed[2])};
  }
  const directQuestion = /^(?:(?:what|who|whom|which|when|where|why|how)(?:'s|'re|'d| (?:am|are|can|could|did|do|does|has|have|is|was|were|should|will|would|directed|produced|wrote|composed|created|made|played|plays|sang|sings|voiced|voices|starred|stars))|how (?:many|much|long|old))\s+\S/i;
  const advice = /^(?:recommend|suggest)\s+\S|^(?:find|show me) .+ (?:like|similar to) .+/i;
  const normalized = text.replaceAll('’',"'");
  if (directQuestion.test(normalized) || advice.test(normalized) || (/^(?:is|are|was|were|can|could|does|do|did|should|will|would)\s+\S+\s+\S/i.test(normalized) && normalized.endsWith('?'))) {
    return {kind:'question',question:text};
  }
  if (/^(?:make|plan|show|find|search|look up)\b/i.test(text) || !clean(text)) return {kind:'unsupported'};
  return {kind:'search',scope,query:clean(text)};
}
