import { storySearchQuery, type Story } from './story-state';

type Upload = {story:Story; part:number|null; lastPart:number|null};
function titleIdentity(title:string):{text:string; key:string; part:number|null; lastPart:number|null} {
  const clean=title.normalize('NFKC').replace(/[‘’]/gu,"'").trim();
  const suffix=/\s+[-–—:|([\s]*(?:parts?|episodes?|chapters?)\s*#?\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?[\s)\]]*$/iu.exec(clean);
  const prefix=/^(?:parts?|episodes?|chapters?)\s*#?\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?\s*[:|)–—-]+\s*/iu.exec(clean);
  const part=suffix??prefix;
  const text=(suffix?clean.slice(0,suffix.index):prefix?clean.slice(prefix[0].length):clean)
    .replace(/^(?:full(?: version| movie| story)?|complete series)\s*[:|–—-]?\s+/iu,'').trim();
  const key=text.toLowerCase().replace(/'/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const first=part?Number(part[1]):0, last=part?.[2]?Number(part[2]):first;
  return {text,key,part:first>=1&&last>=first?first:null,lastPart:first>=1&&last>=first?last:null};
}

/** Search the story title, not a generic "part 2" that misses unlabelled uploads. */
export function otherStoryQuery(story:Story):string|null {
  const identity=titleIdentity(story.title);
  if(identity.key.length<12||identity.key.split(' ').length<3)return null;
  let query='';
  for(const char of identity.text){if(query.length+char.length>240)break;query+=char;}
  return storySearchQuery(query);
}

/** Match a stable YouTube channel ID and a full normalized title. Related
 * uploads are not necessarily sequential: never invent unlabelled part numbers. */
export function matchingStoryUploads(anchor:Story,candidates:readonly Story[]):Upload[] {
  const from=titleIdentity(anchor.title);
  if(!anchor.channelId||!otherStoryQuery(anchor))return [];
  const seen=new Set<string>();
  const matches:Upload[]=[];
  for(const story of [anchor,...candidates]){
    if(story.channelId!==anchor.channelId||seen.has(story.id))continue;
    const part=titleIdentity(story.title);
    if(part.key!==from.key)continue;
    seen.add(story.id);
    matches.push({story,part:part.part,lastPart:part.lastPart});
  }
  return matches.sort((a,b)=>{
    if(a.part!==null||b.part!==null)return (a.part??Infinity)-(b.part??Infinity)||b.story.duration-a.story.duration;
    return b.story.duration-a.story.duration||a.story.title.localeCompare(b.story.title)||a.story.id.localeCompare(b.story.id);
  }).slice(0,30);
}
