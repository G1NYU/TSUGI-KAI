/** Fractional, unscaled layout geometry for a selection marker positioned in
 * its host's padding box. Offset metrics round each grid/flex item separately. */
export function measureSelectionBox(host: HTMLElement, target: HTMLElement) {
  function dimensions(node: HTMLElement, style: CSSStyleDeclaration) {
    const horizontal = style.boxSizing === 'border-box' ? 0 : parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const vertical = style.boxSizing === 'border-box' ? 0 : parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    return { width: parseFloat(style.width) + horizontal || node.offsetWidth, height: parseFloat(style.height) + vertical || node.offsetHeight };
  }
  const hostStyle = getComputedStyle(host);
  const a = host.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const hostSize = dimensions(host, hostStyle);
  const targetSize = dimensions(target, getComputedStyle(target));
  const sx = a.width / hostSize.width || 1;
  const sy = a.height / hostSize.height || 1;
  // A centered press scale changes the painted edges but not the layout
  // center. The common host scale and scroll position cancel out.
  return {
    left: (b.left + b.width / 2 - a.left) / sx - parseFloat(hostStyle.borderLeftWidth) + host.scrollLeft - targetSize.width / 2,
    top: (b.top + b.height / 2 - a.top) / sy - parseFloat(hostStyle.borderTopWidth) + host.scrollTop - targetSize.height / 2,
    ...targetSize,
  };
}
