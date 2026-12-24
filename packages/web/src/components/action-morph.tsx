import type { ReactNode } from 'react';

/** Visual states of a button with its own accessible name. The widest state
 * reserves space for both; neither one owns focus or announces duplicate text. */
export function ActionMorph({ active, idle, selected }: {
  active: boolean;
  idle: ReactNode;
  selected: ReactNode;
}) {
  return <span data-tsugi-action-morph aria-hidden="true">
    <span data-morph-current={!active}>{idle}</span>
    <span data-morph-current={active}>{selected}</span>
  </span>;
}
