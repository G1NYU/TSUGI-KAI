import type { ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { Tabs, TabsList, TabsTrigger } from './tabs';

type Choice<T extends string> = { value:T; label:string; icon?:ReactNode; suffix?:ReactNode; disabled?:boolean };

export function BeuiNavigation<T extends string>({
  label, value, choices, onChange, className,
}: {
  label:string;
  value:T;
  choices:readonly Choice<T>[];
  onChange:(value:T)=>void;
  className?:string;
}) {
  return <Tabs value={value} onValueChange={onChange} variant="pill" className={className}
    labels={{scrollLeft:t({id:"Scroll tabs left",message:"Scroll tabs left"}),scrollRight:t({id:"Scroll tabs right",message:"Scroll tabs right"})}}>
    <TabsList aria-label={label} role="group" data-ui="beui-navigation" className="tsugi-beui-list" wrapperClassName="tsugi-beui-track">
      {choices.map(choice=><TabsTrigger key={choice.value} value={choice.value} icon={choice.icon}
        role="button" aria-pressed={value===choice.value} disabled={choice.disabled} aria-label={choice.label} aria-current={value===choice.value?'page':undefined}
        className="tsugi-beui-trigger">{choice.label}{choice.suffix}</TabsTrigger>)}
    </TabsList>
  </Tabs>;
}
