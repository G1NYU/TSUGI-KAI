import { FiMoreHorizontal } from 'react-icons/fi';
import { CardActionDropdown } from '@/components/media/card-context-menu';

/** Same keyboard, focus and placement behaviour as the existing card menus. */
export function AnimeDotsChoice<Id extends string>({label,value,onChange,choices}:{
  label:string;value:Id;onChange:(value:Id)=>void;choices:readonly {id:Id;text:string}[];
}) {
  const selected=choices.find(item=>item.id===value)?.text;
  return <CardActionDropdown cinematic title={label} align="end" ui="anime-dots-choice" actions={choices.map(item=>({
    id:item.id,label:item.text,selected:item.id===value,run:()=>onChange(item.id),
  }))} trigger={<button className="dots-choice" type="button" aria-label={label+' · '+selected}>
    <span>{selected}</span><FiMoreHorizontal aria-hidden/>
  </button>}/>;
}
