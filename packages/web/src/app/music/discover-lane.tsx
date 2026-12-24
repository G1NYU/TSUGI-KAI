import React from 'react';
import { t } from '@lingui/core/macro';
import { FiChevronLeft, FiChevronRight, FiPlay, FiMoreHorizontal, FiSearch } from 'react-icons/fi';
import './discover-lane.css';

type LaneProps = {
  heading: React.ReactNode; level?: 'h3' | 'h4' | 'h5'; caption?: React.ReactNode;
  actions?: (viewportId: string) => React.ReactNode; children?: React.ReactNode;
};

function laneScrollBehavior(): ScrollBehavior {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
}

/** Keep native touch/trackpad scrolling. Controls and edge cues reflect
 * actual overflow, not item counts or a hardcoded viewport. */
export function DiscoverLane({ heading, level: Heading = 'h3', caption, actions, children }: LaneProps) {
  const id = React.useId();
  const headingId = id + '-heading';
  const viewport = React.useRef<HTMLDivElement>(null);
  const track = React.useRef<HTMLDivElement>(null);
  const controls = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ before: false, after: false });
  const populated = React.Children.count(children) > 0;
  React.useLayoutEffect(() => {
    const node = viewport.current, line = track.current;
    if (!node || !line) {
      setEdges(current => (current.before || current.after) ? { before: false, after: false } : current);
      return;
    }
    const measure = () => {
      const remaining = node.scrollWidth - node.clientWidth;
      const offset = Math.min(remaining, Math.abs(node.scrollLeft));
      const before = offset > 2, after = remaining - offset > 2;
      if (!before && !after && controls.current?.contains(document.activeElement)) node.focus({ preventScroll: true });
      setEdges(current => current.before === before && current.after === after ? current : { before, after });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(line);
    node.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => { observer.disconnect(); node.removeEventListener('scroll', measure); };
  }, [populated]);

  function scroll(direction: -1 | 1) {
    const node = viewport.current;
    if (!node || !(direction > 0 ? edges.after : edges.before)) return;
    const rtl = getComputedStyle(node).direction === 'rtl';
    const item = track.current?.firstElementChild;
    const step = Math.max(item?.getBoundingClientRect().width ?? 0, node.clientWidth * .84);
    node.scrollBy({ left: Math.round(step) * direction * (rtl ? -1 : 1), behavior: laneScrollBehavior() });
  }

  return <>
    <header className="oto-discover-lane-header">
      <div className="oto-discover-lane-heading">
        <Heading id={headingId}>{heading}</Heading>
        {(edges.before || edges.after) && <div ref={controls} className="oto-discover-lane-controls">
          <button type="button" className="oto-discover-lane-arrow" aria-controls={id} aria-label={t({ id: "Scroll back", message: "Scroll back" })}
            aria-disabled={!edges.before} tabIndex={edges.before ? undefined : -1} onClick={() => scroll(-1)}><FiChevronLeft aria-hidden/></button>
          <button type="button" className="oto-discover-lane-arrow" aria-controls={id} aria-label={t({ id: "Scroll forward", message: "Scroll forward" })}
            aria-disabled={!edges.after} tabIndex={edges.after ? undefined : -1} onClick={() => scroll(1)}><FiChevronRight aria-hidden/></button>
        </div>}
      </div>
      {actions && <div className="oto-discover-lane-actions">{actions(id)}</div>}
      {caption && <p className="oto-shelf-origin">{caption}</p>}
    </header>
    {populated && <div ref={viewport} id={id} role="group" aria-labelledby={headingId}
      data-discover-scroll="covers" data-lane-after={edges.after ? 'true' : undefined}
      className="oto-discover-lane-viewport" tabIndex={edges.before || edges.after ? 0 : -1}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || !(edges.before || edges.after)) return;
        // A native arrow animation can overwrite a subsequent carousel
        // click. Use the same policy for arrows when the viewport has focus.
        event.preventDefault();
        event.currentTarget.scrollBy({ left: event.key === 'ArrowRight' ? 44 : -44, behavior: laneScrollBehavior() });
      }}>
      <div ref={track} className="oto-discover-lane-track">{children}</div>
    </div>}
  </>;
}

export function DiscoverCoverTile({ children, playable }: { children: React.ReactNode; playable: boolean }) {
  return <span className="oto-discover-tile-cover">
    {children}
    {playable && <span className="oto-discover-tile-play" aria-hidden="true"><FiPlay aria-hidden/></span>}
  </span>;
}

/** A sibling overlay, never a button inside a clickable collection card. */
export function DiscoverCollectionPlay({ title: name, pending, available, match, onPlay }: {
  title: string; pending: boolean; available: boolean; match: boolean; onPlay(): void;
}) {
  const label = match ? t`Find & play` + ': ' + name : t`Play ${name}`;
  return <span className="oto-discover-collection-overlay">
    <button className="oto-discover-tile-play oto-discover-collection-play" type="button"
      aria-label={label} title={match ? label + ' · ' + t`Preview` : label} aria-busy={pending || undefined}
      aria-disabled={pending || !available} tabIndex={available ? undefined : -1}
      onClick={() => { if (!pending && available) onPlay(); }}>
      {pending ? <FiMoreHorizontal aria-hidden/> : match ? <FiSearch aria-hidden/> : <FiPlay aria-hidden/>}
    </button>
  </span>;
}
