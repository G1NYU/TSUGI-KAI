import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';

export function PlayerSettingHeading({ icon: Icon, title, description, action }: {
  icon: IconType; title: string; description?: string; action?: ReactNode;
}) {
  return <div className="tsugi-player-setting-heading">
    <Icon aria-hidden />
    <div className="tsugi-player-setting-heading-copy"><h3>{title}</h3>{description && <p>{description}</p>}</div>
    {action && <div className="tsugi-player-setting-heading-action">{action}</div>}
  </div>;
}
