// Adapted from Magic UI Bento Grid (MIT). See public/licenses/magic-ui.txt.
import { MagicCardLight, useMagicCardSpotlight } from '@/components/magic-card';
import type { ComponentPropsWithRef, ComponentPropsWithoutRef, ReactNode, Ref } from 'react';

export function BentoGrid(props: ComponentPropsWithRef<'div'>) {
  const spotlight = useMagicCardSpotlight();
  return <div className="tsugi-streaming-bento" {...spotlight} {...props}/>;
}

type BentoCardProps = {
  name: string;
  description: string;
  background: ReactNode;
  icon: ReactNode;
  selected: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  button: Omit<ComponentPropsWithoutRef<'button'>, 'children' | 'className'> & {'data-watch-destination': string; 'data-focus': 'own'};
  indicator: ReactNode;
  headingId: string;
};

// The browser navigates with a native button instead of the demo's marketing link.
export function BentoCard({name, description, background, icon, selected, buttonRef, button, indicator, headingId}:BentoCardProps) {
  return <article className="tsugi-streaming-feature tsugi-streaming-bento-card" data-selected={selected} data-magic-card={button.disabled ? undefined : ""}>
    <div className="tsugi-streaming-art" aria-hidden>{background}</div>
    <MagicCardLight/>
    <div className="tsugi-streaming-feature-copy">
      <span className="tsugi-bento-icon" aria-hidden>{icon}</span>
      <h2 id={headingId}>{name}</h2>
      <p id={headingId+'-description'}>{description}</p>
    </div>
    <button {...button} ref={buttonRef} type="button" className="tsugi-watch-destination"
      aria-labelledby={headingId} aria-describedby={headingId+'-description'} aria-pressed={selected}>
      {indicator}
    </button>
  </article>;
}
