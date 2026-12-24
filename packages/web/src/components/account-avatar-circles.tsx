import type { ReactNode } from 'react';
import { Trans } from '@lingui/react/macro';
import './account-avatar-circles.css';

type AccountAvatar = { id:string | number; name:string; avatar:ReactNode };

// The Magic UI stack is a visual preview, not a row of nested controls.
// Account names and actions remain in the native profile picker.
export function AccountAvatarCircles({ entries }: { entries:readonly AccountAvatar[] }) {
  if (!entries.length) return null;
  const visible = entries.slice(0,4);
  const remaining = entries.length - visible.length;
  return <span className="tsugi-account-avatar-circles" data-ui="account-avatar-circles" aria-hidden="true">
    {visible.map(({id,name,avatar})=><span className="tsugi-account-avatar-circle" data-ui="account-avatar-circle" key={id} title={name}>{avatar}</span>)}
    {remaining > 0 && <span className="tsugi-account-avatar-circle tsugi-account-avatar-more"><Trans>+{remaining}</Trans></span>}
  </span>;
}
