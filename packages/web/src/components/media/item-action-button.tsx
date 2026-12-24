import React from 'react';
import { Button, IconButton, type IconButtonProps } from '@aiostreams/ui/button';
import { Tooltip, type TooltipProps } from '@aiostreams/ui/tooltip';

/** Preserve the same action and busy/pressed state in the details dropdown. */
export const ItemActionMenuContext = React.createContext(false);

export const ItemActionButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  function ItemActionButton(props, ref) {
    const menu = React.useContext(ItemActionMenuContext);
    if (!menu) return <IconButton {...props} ref={ref} />;
    const { icon, className: _className, size: _size, ...rest } = props;
    return (
      <Button
        {...rest}
        intent="gray-basic"
        ref={ref}
        className="tsugi-item-menu-row"
        leftIcon={icon}
      >
        {props['aria-label']}
      </Button>
    );
  }
);

/** Labelled menu rows need no duplicate hint; ordinary icon buttons still do. */
export function ItemActionTooltip(props: TooltipProps) {
  const menu = React.useContext(ItemActionMenuContext);
  return menu ? props.trigger : <Tooltip {...props} />;
}
