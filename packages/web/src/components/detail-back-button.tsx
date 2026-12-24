import type { ButtonHTMLAttributes } from 'react';
import { BrushLeft } from './tsugi-icons';
import './detail-back-button.css';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'|'aria-label'> & {label:string};

/** One flat, icon-only return action for a detail or immersive screen. */
export function DetailBackButton({label,className='',...props}:Props){
  return <button {...props} type="button" className={'tsugi-detail-back '+className} aria-label={label} title={props.title??label} data-ui="detail-back" data-no-liquid-glass data-focus="own"><BrushLeft aria-hidden/></button>;
}
