import assert from 'node:assert/strict';

/** The same computed visual contract, exercised from the real hub entry points. */
export async function assertDropdownDesign(menu, rowSelector, { native = false } = {}) {
  const visual = await menu.evaluate((node, { rowSelector, native }) => {
    const popup = getComputedStyle(node, native ? '::picker(select)' : null);
    const rows = [...node.querySelectorAll(rowSelector)];
    const ink = document.createElement('span');
    ink.style.backgroundColor = 'var(--tsugi-picker-surface)';
    document.body.append(ink);
    const paletteSurface = getComputedStyle(ink).backgroundColor;
    ink.remove();
    return {
      surface:popup.backgroundColor,paletteSurface,image:popup.backgroundImage,blur:popup.backdropFilter,
      rim:popup.borderTopWidth,radius:popup.borderStartStartRadius,gutter:popup.paddingInlineStart,
      font:popup.fontSize,shadow:popup.boxShadow,
      rows:rows.map(row=>{
        const css=getComputedStyle(row);
        return [css.fontSize,css.minBlockSize,css.borderStartStartRadius,css.paddingInlineStart];
      }),
      idleRows:rows.filter(row=>!row.matches(':hover,:focus-within,[data-highlighted],[data-selected="true"],[data-state="checked"],:has(.UI-Combobox__checkIcon[data-selected="true"]),[aria-current="page"],[aria-checked="true"],[aria-pressed="true"],:checked'))
        .map(row=>getComputedStyle(row).backgroundColor),
      expectedHeight:matchMedia('(pointer:coarse)').matches?'44px':'36px',
    };
  }, { rowSelector, native });
  const evidence = JSON.stringify(visual);
  assert.equal(visual.surface,visual.paletteSurface,evidence);
  assert.deepEqual([visual.image,visual.blur,visual.rim,visual.radius,visual.gutter,visual.font],
    ['none','none','1px','12px','6px','13px'],evidence);
  assert.notEqual(visual.shadow,'none',evidence);
  assert.ok(visual.idleRows.every(color=>color==='rgba(0, 0, 0, 0)'), 'Inactive dropdown options must be flat, not alternate bands: '+evidence);
  assert.ok(visual.rows.length && visual.rows.every(row=>row.join(' ')===['13px',visual.expectedHeight,'7px','10px'].join(' ')),evidence);
}

export async function assertDropdownFilterFocus(filter) {
  const visual = await filter.evaluate(input => {
    const field = getComputedStyle(input);
    const header = getComputedStyle(input.parentElement);
    return { field:field.outlineStyle,header:header.outlineStyle,cue:header.boxShadow };
  });
  assert.equal(visual.field,'none','the dropdown filter has no inner focus box');
  assert.equal(visual.header,'none','the search header does not draw a second box');
  assert.match(visual.cue,/inset/,'the search header has one visible inset focus cue');
}
