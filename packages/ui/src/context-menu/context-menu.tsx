import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import { cva } from 'class-variance-authority';
import * as React from 'react';
import { cn, defineStyleAnatomy } from '../core/styling';

/* -------------------------------------------------------------------------------------------------
 * Anatomy
 * -----------------------------------------------------------------------------------------------*/

export const ContextMenuAnatomy = defineStyleAnatomy({
  root: cva('UI-ContextMenu__root tsugi-card-menu outline-none'),
  item: cva('UI-ContextMenu__item relative cursor-pointer select-none outline-none'),
  label: cva('UI-ContextMenu__label'),
  separator: cva('UI-ContextMenu__separator'),
});

/* -------------------------------------------------------------------------------------------------
 * ContextMenu
 * -----------------------------------------------------------------------------------------------*/

export const ContextMenu = ContextMenuPrimitive.Root;

export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

export const ContextMenuContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Content> & { portalContainer?: HTMLElement | null }
>(({ className, portalContainer, ...rest }, ref) => (
  <ContextMenuPrimitive.Portal container={portalContainer ?? undefined}>
    {/* Anchored to a point, partial stickiness would let it leave the screen. */}
    <ContextMenuPrimitive.Content
      ref={ref}
      className={cn(ContextMenuAnatomy.root(), className)}
      collisionPadding={8}
      sticky="always"
      data-card-menu="context"
      {...rest}
    />
  </ContextMenuPrimitive.Portal>
));
ContextMenuContent.displayName = 'ContextMenuContent';

export const ContextMenuItem = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Item>
>(({ className, ...rest }, ref) => (
  <ContextMenuPrimitive.Item
    ref={ref}
    className={cn(ContextMenuAnatomy.item(), className)}
    {...rest}
  />
));
ContextMenuItem.displayName = 'ContextMenuItem';

export const ContextMenuLabel = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Label>
>(({ className, ...rest }, ref) => (
  <ContextMenuPrimitive.Label
    ref={ref}
    className={cn(ContextMenuAnatomy.label(), className)}
    {...rest}
  />
));
ContextMenuLabel.displayName = 'ContextMenuLabel';

export const ContextMenuSeparator = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Separator>
>(({ className, ...rest }, ref) => (
  <ContextMenuPrimitive.Separator
    ref={ref}
    className={cn(ContextMenuAnatomy.separator(), className)}
    {...rest}
  />
));
ContextMenuSeparator.displayName = 'ContextMenuSeparator';
