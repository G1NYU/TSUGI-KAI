import { magneticAction } from '@/components/interaction-motion';
import type { ReactNode } from 'react';
import { Trans } from '@lingui/react/macro';
import { LandscapeDecoration } from './landscape-decoration';
import { BrushHeading } from './brush-heading';

type SpotlightProps = {
  title:string;eyebrow:string;description:string;actionLabel:string;onAction:()=>void;disabled?:boolean;fileAction?:boolean;
  featuredKey?:string;featuredArtwork?:ReactNode;featuredPresentation?:ReactNode;onNextFeatured?:()=>void;
  designArea?:'read'|'music'|'vault';localArtwork?:string;active?:boolean;
  readingHeader?:{area:'library'|'novels'|'books'|'setup';content:ReactNode};
  actionFeedback?:ReactNode;
};

export function LandscapeSpotlight({title,eyebrow,description,actionLabel,onAction,disabled=false,fileAction=false,featuredKey,featuredArtwork,featuredPresentation,onNextFeatured,designArea,localArtwork,active=true,readingHeader,actionFeedback}:SpotlightProps) {
  return <section className={'tsugi-spotlight tsugi-landscape-spotlight'+(designArea?' tsugi-design-spotlight':'')} data-ui="landscape-spotlight" data-artwork-mode={featuredKey?'featured':'illustration'} data-design-area={designArea} data-read-hero={readingHeader?.area}>
    {featuredPresentation??<LandscapeDecoration fallback={localArtwork} className="tsugi-spotlight-backdrop" active={active} />}
    {featuredKey && !featuredPresentation && <div className="tsugi-spotlight-source-cover">{featuredArtwork}</div>}
    {readingHeader&&<div className="tsugi-reading-hero-header">{readingHeader.content}</div>}
    <div className="tsugi-spotlight-copy">
      <p className="tsugi-feature-kicker">{eyebrow}</p><BrushHeading as="h2">{title}</BrushHeading><p>{description}</p>
      <button type="button" {...magneticAction} className={"tsugi-read-action mt-6 "+(fileAction?"tsugi-file-action":"tsugi-series-primary")} onClick={onAction} disabled={disabled}><span>{actionLabel}</span></button>
      {actionFeedback}
    </div>
    {featuredKey && onNextFeatured && <button type="button" className="tsugi-spotlight-featured-next" onClick={onNextFeatured} disabled={disabled}><Trans>Next featured title</Trans></button>}
  </section>;
}
