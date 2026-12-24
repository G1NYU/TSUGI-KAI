import { FaDiscord } from 'react-icons/fa';
import React from 'react';
import { flushSync } from 'react-dom';
import { ContextMenu,ContextMenuTrigger,ContextMenuContent,ContextMenuItem,ContextMenuLabel,ContextMenuSeparator } from '@aiostreams/ui/context-menu';
import { DropdownMenu,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator } from '@aiostreams/ui/dropdown-menu';
import { FiMoreHorizontal } from 'react-icons/fi';
import { TsugiIcon, type TsugiIconName } from '@/components/tsugi-icons';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';

// Native modal dialogs live above body portals. The owning search dialog
// supplies a container so menu items remain inside its top layer.
export const CardContextMenuPortal=React.createContext<HTMLElement|null>(null);

export type CardContextAction={id:string;label:string;group?:string;disabled?:boolean;selected?:boolean;confirmLabel?:string;icon?:TsugiIconName;destructive?:boolean;run():void;runWithOpener?(opener?:HTMLElement):void;focusAfterClose?():HTMLElement|null|undefined};

function useActionConfirmation(){
  const [confirm,setConfirm]=React.useState<string|null>(null);
  const focusTarget=React.useRef<CardContextAction['focusAfterClose']>(undefined);
  const [handoff,setHandoff]=React.useState(false);
  function restoreFocus(event:Event){
    const target=focusTarget.current?.();
    focusTarget.current=undefined;
    if(target?.isConnected){event.preventDefault();target.focus();}
  }
  function select(action:CardContextAction,event:Event,opener?:HTMLElement){
    if(action.confirmLabel&&confirm!==action.id){event.preventDefault();setConfirm(action.id);return;}
    focusTarget.current=action.focusAfterClose;
    // A replacement surface must not share a live Radix dismiss layer with
    // the departing menu while the exit animation holds its portal open.
    setHandoff(!!action.focusAfterClose);
    setConfirm(null);if(action.runWithOpener)action.runWithOpener(opener);else action.run();
  }
  return {confirm,select,restoreFocus,handoff,reset:(opened?:boolean)=>{setConfirm(null);if(opened)setHandoff(false);}};
}

function actionIcon(action:CardContextAction):TsugiIconName{
  if(action.icon)return action.icon;
  const id=action.id;
  if(action.destructive||/^(remove|delete|clear)/.test(id))return 'trash';
  if(/^(play|resume|watch|start)$/.test(id))return 'play';
  if(id==='next')return 'next';
  if(/^(queue|playlist)/.test(id))return 'list';
  if(/^(restart|refresh)/.test(id))return 'refresh';
  if(/^(favorite|favourite|save)/.test(id))return 'heart';
  if(/^(mark|watched|unwatched)/.test(id))return 'check';
  if(/^(open|details|info|youtube)/.test(id))return 'expand';
  if(/^(track|refract|simkl|mal|anilist)/.test(id))return 'bookmark';
  return 'file';
}
function ActionBody({action,confirm}:{action:CardContextAction;confirm:string|null}){
  return <>{action.id==='discord-share'?<FaDiscord aria-hidden="true" className="tsugi-card-menu-icon"/>:<TsugiIcon name={actionIcon(action)} aria-hidden="true" className="tsugi-card-menu-icon"/>}<span className="tsugi-card-menu-copy">{confirm===action.id?action.confirmLabel:action.label}</span>{action.selected&&<TsugiIcon name="check" aria-hidden="true" className="tsugi-card-menu-check"/>}</>;
}
const actionTone=(action:CardContextAction)=>action.destructive||!!action.confirmLabel&&/^(remove|delete|clear)/.test(action.id)?'danger':undefined;

function dropdownOpener(event:Event):HTMLElement|undefined {
  const menu=event.target instanceof Element?event.target.closest('[data-card-menu="dropdown"]'):null;
  const ids=menu?.getAttribute('aria-labelledby')?.split(/\s+/)??[];
  for(const id of ids){
    const target=document.getElementById(id);
    if(target instanceof HTMLElement)return target;
  }
  if(menu?.id){
    const target=document.querySelector('[aria-controls="'+CSS.escape(menu.id)+'"]');
    if(target instanceof HTMLElement)return target;
  }
}
function contextOpener(event:React.MouseEvent|React.KeyboardEvent):HTMLElement|undefined {
  const controls='button:not(:disabled),a[href],input:not(:disabled),[tabindex]:not([tabindex="-1"])';
  const base=event.currentTarget;
  const direct=event.target instanceof Element?event.target.closest(controls):null;
  const target=direct&&base.contains(direct)?direct:base.matches(controls)?base:base.querySelector(controls);
  return target instanceof HTMLElement?target:undefined;
}


type CardMenuProps={title:string;actions?:CardContextAction[];disabled?:boolean;cinematic?:boolean};
export type CardContextActions=CardContextAction[]|(()=>CardContextAction[]);
type CardTriggerProps=Omit<CardMenuProps,'actions'>&{actions?:CardContextActions;children:React.ReactElement};
type SharedTarget={read:()=>CardMenuProps;opener:HTMLElement;keyboard:boolean};
const OpenCardMenu=React.createContext<((target:SharedTarget,at:{clientX:number;clientY:number})=>void)|null>(null);

function CardMenuEntries({title,actions=[],disabled,confirmation,select}:{title:string;actions?:CardContextAction[];disabled?:boolean;confirmation:ReturnType<typeof useActionConfirmation>;select:(action:CardContextAction,event:Event)=>void}){
  const {confirm,reset}=confirmation;
  return <>
    <ContextMenuLabel className="tsugi-card-menu-title">{title}</ContextMenuLabel>
    {actions.map((action,index)=><React.Fragment key={action.id}>
      {action.group&&action.group!==actions[index-1]?.group&&<>{index>0&&<ContextMenuSeparator/>}<ContextMenuLabel className="tsugi-card-menu-group">{action.group}</ContextMenuLabel></>}
      <ContextMenuItem disabled={disabled||action.disabled} data-action-id={action.id} data-tone={actionTone(action)} data-selected={action.selected||undefined} onSelect={event=>select(action,event)}><ActionBody action={action} confirm={confirm}/></ContextMenuItem>
    </React.Fragment>)}
    {confirm&&<ContextMenuItem onSelect={event=>{event.preventDefault();reset();}}><TsugiIcon name="close" className="tsugi-card-menu-icon" aria-hidden="true"/><Trans>Cancel</Trans></ContextMenuItem>}
  </>;
}

/** Like AIO Home's ItemMenuHost, mount one positioned Radix menu for a
 * whole catalogue board. Build the actual actions only when opened. */
function SharedCardMenuHost({children}:{children:React.ReactNode}){
  const [target,setTarget]=React.useState<{source:SharedTarget;menu:CardMenuProps}|null>(null);
  const trigger=React.useRef<HTMLSpanElement>(null);
  const portalContainer=React.useContext(CardContextMenuPortal);
  const confirmation=useActionConfirmation();
  const open=React.useCallback((source:SharedTarget,at:{clientX:number;clientY:number})=>{
    const menu=source.read();
    if(menu.disabled||!menu.actions?.length||!source.opener.isConnected)return;
    // The trigger must have its menu content before Radix opens it.
    flushSync(()=>setTarget({source,menu}));
    trigger.current?.dispatchEvent(new MouseEvent('contextmenu',{
      bubbles:true,cancelable:true,clientX:at.clientX,clientY:at.clientY,
    }));
  },[]);
  const title=target?.menu.title??'';
  return <OpenCardMenu.Provider value={open}>
    {children}
    <ContextMenu modal={!portalContainer} onOpenChange={confirmation.reset}>
      <ContextMenuTrigger ref={trigger} className="hidden" data-ui="watch-catalogue-menu-host"/>
      {target&&<ContextMenuContent portalContainer={portalContainer}
        onCloseAutoFocus={event=>{
          confirmation.restoreFocus(event);
          if(!event.defaultPrevented&&target.source.keyboard&&target.source.opener.isConnected){
            event.preventDefault();target.source.opener.focus({preventScroll:true});
          }
        }}
        onFocus={event=>{
          if(target.source.keyboard&&event.target===event.currentTarget)
            event.currentTarget.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')?.focus({preventScroll:true});
        }}
        data-ui="watch-card-menu"
        data-focus-handoff={confirmation.handoff||undefined} data-cinematic-motion={target.menu.cinematic||undefined} aria-label={t`Actions for ${title}`}>
        <CardMenuEntries {...target.menu} confirmation={confirmation} select={(action,event)=>{
          // A profile/collection can change while a menu is open. Never run
          // an obsolete or newly disabled action from the captured menu.
          const current=target.source.read();
          const latest=current.actions?.find(candidate=>candidate.id===action.id);
          if(!target.source.opener.isConnected||current.disabled||!latest||latest.disabled||latest.label!==action.label||latest.confirmLabel!==action.confirmLabel){event.preventDefault();return;}
          confirmation.select(latest,event,target.source.opener);
        }}/>
      </ContextMenuContent>}
    </ContextMenu>
  </OpenCardMenu.Provider>;
}

export function CardContextMenuHost({children,enabled=true}:{children:React.ReactNode;enabled?:boolean}){
  return enabled?<SharedCardMenuHost>{children}</SharedCardMenuHost>:<>{children}</>;
}

function resolveMenu({title,actions,disabled,cinematic}:CardTriggerProps):CardMenuProps{
  return {title,actions:typeof actions==='function'?actions():actions,disabled,cinematic};
}

function SharedCardMenuTrigger({props,open}:{props:CardTriggerProps;open:NonNullable<React.ContextType<typeof OpenCardMenu>>}){
  const latest=React.useRef(props);latest.current=props;
  const timer=React.useRef<number|undefined>(undefined);
  const cancel=React.useCallback(()=>{window.clearTimeout(timer.current);timer.current=undefined;},[]);
  React.useEffect(()=>cancel,[cancel]);
  const child=props.children as React.ReactElement<React.HTMLAttributes<HTMLElement>&{'data-watch-shared-menu-trigger'?:boolean}>;
  function show(opener:HTMLElement,at:{clientX:number;clientY:number},keyboard=false){
    open({read:()=>resolveMenu(latest.current),opener,keyboard},at);
  }
  return React.cloneElement(child,{
    'data-watch-shared-menu-trigger':true,
    'aria-haspopup':'menu',
    style:{...child.props.style,WebkitTouchCallout:'none'},
    onContextMenu:event=>{
      child.props.onContextMenu?.(event);
      cancel();
      if(event.defaultPrevented||props.disabled)return;
      event.preventDefault();show(contextOpener(event)??event.currentTarget,event);
    },
    onKeyDown:event=>{
      child.props.onKeyDown?.(event);
      if(event.defaultPrevented||props.disabled||!(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'))return;
      event.preventDefault();event.stopPropagation();
      const opener=contextOpener(event)??event.currentTarget;
      const rect=opener.getBoundingClientRect();
      show(opener,{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2},true);
    },
    onPointerDown:event=>{
      child.props.onPointerDown?.(event);
      cancel();
      if(event.defaultPrevented||props.disabled||event.pointerType==='mouse')return;
      const opener=contextOpener(event)??event.currentTarget;
      const at={clientX:event.clientX,clientY:event.clientY};
      timer.current=window.setTimeout(()=>show(opener,at),700);
    },
    onPointerMove:event=>{child.props.onPointerMove?.(event);if(event.pointerType!=='mouse')cancel();},
    onPointerUp:event=>{child.props.onPointerUp?.(event);cancel();},
    onPointerCancel:event=>{child.props.onPointerCancel?.(event);cancel();},
  });
}

/** Outside a catalogue host retain the original card-local menu, including
 * search-dialog portal ownership and focus handoffs. */
export function CardContextMenu(props:CardTriggerProps){
  const open=React.useContext(OpenCardMenu);
  if(!props.actions||(Array.isArray(props.actions)&&!props.actions.length))return props.children;
  return open?<SharedCardMenuTrigger props={props} open={open}/>:<LocalCardContextMenu {...resolveMenu(props)}>{props.children}</LocalCardContextMenu>;
}

function LocalCardContextMenu({title,actions,disabled,children,cinematic}:CardMenuProps&{children:React.ReactElement}){
  const confirmation=useActionConfirmation();
  const {restoreFocus,handoff,reset}=confirmation;
  const portalContainer=React.useContext(CardContextMenuPortal);
  const opener=React.useRef<HTMLElement|undefined>(undefined);
  if(!actions?.length)return children;
  return <ContextMenu modal={!portalContainer} onOpenChange={reset}>
    <ContextMenuTrigger asChild disabled={disabled} onContextMenu={event=>{opener.current=contextOpener(event);}}
      onKeyDown={event=>{if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10'))opener.current=contextOpener(event);}}>{children}</ContextMenuTrigger>
    <ContextMenuContent onCloseAutoFocus={restoreFocus} portalContainer={portalContainer} data-ui="watch-card-menu" data-focus-handoff={handoff||undefined} data-cinematic-motion={cinematic||undefined} aria-label={t`Actions for ${title}`}>
      <CardMenuEntries title={title} actions={actions} disabled={disabled} confirmation={confirmation} select={(action,event)=>confirmation.select(action,event,opener.current)}/>
    </ContextMenuContent>
  </ContextMenu>;
}

/** Same action hierarchy for explicit buttons and right-click entry points. */
export function CardActionDropdown({title,actions,disabled,trigger,align='start',ui='watch-title-menu',cinematic}:{title:string;actions:CardContextAction[];disabled?:boolean;trigger:React.ReactElement;align?:'start'|'end';ui?:string;cinematic?:boolean}){
  const {confirm,select,restoreFocus,handoff,reset}=useActionConfirmation();
  if(!actions.length)return null;
  return <DropdownMenu align={align} onOpenChange={reset} onCloseAutoFocus={restoreFocus} className="tsugi-card-menu" data-ui={ui} data-card-menu="dropdown" data-focus-handoff={handoff||undefined} data-cinematic-motion={cinematic||undefined} aria-label={t`Actions for ${title}`} trigger={trigger}>
    <DropdownMenuLabel className="tsugi-card-menu-title">{title}</DropdownMenuLabel>
    {actions.map((action,index)=><React.Fragment key={action.id}>
      {action.group&&action.group!==actions[index-1]?.group&&<>{index>0&&<DropdownMenuSeparator/>}<DropdownMenuLabel className="tsugi-card-menu-group">{action.group}</DropdownMenuLabel></>}
      <DropdownMenuItem disabled={disabled||action.disabled} data-action-id={action.id} data-tone={actionTone(action)} data-selected={action.selected||undefined} onSelect={event=>select(action,event,dropdownOpener(event))}><ActionBody action={action} confirm={confirm}/></DropdownMenuItem>
    </React.Fragment>)}
    {confirm&&<DropdownMenuItem onSelect={event=>{event.preventDefault();reset();}}><TsugiIcon name="close" className="tsugi-card-menu-icon" aria-hidden="true"/><Trans>Cancel</Trans></DropdownMenuItem>}
  </DropdownMenu>;
}

export function TitleActionMenu({title,actions,disabled}:{title:string;actions:CardContextAction[];disabled?:boolean}){
  return <CardActionDropdown title={title} actions={actions} disabled={disabled} trigger={<button type="button" className="tsugi-read-action tsugi-watch-title-secondary tsugi-watch-title-menu-trigger" disabled={disabled} aria-label={t`More title actions`} title={t`More title actions`}><FiMoreHorizontal aria-hidden/></button>}/>;
}
