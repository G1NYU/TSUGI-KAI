// Capture the live heading's line breaks and baseline, not a second font/layout.
export function paintTextMask(text: HTMLElement, baseline: HTMLElement, layer: HTMLVideoElement) {
  const box = layer.getBoundingClientRect();
  const width = layer.offsetWidth, height = layer.offsetHeight;
  if (!width || !height || !box.width || !box.height) return;
  const canvas = document.createElement('canvas');
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ink = canvas.getContext('2d');
  if (!ink) return;
  const css = getComputedStyle(text);
  ink.font = [css.fontWeight, css.fontSize, css.fontFamily].join(' ');
  ink.direction = css.direction === 'rtl' ? 'rtl' : 'ltr';
  ink.textAlign = ink.direction === 'rtl' ? 'right' : 'left';
  ink.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
  ink.scale(canvas.width / box.width, canvas.height / box.height);

  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  type Word = { top: number; left: number; right: number; value: string };
  const words: Word[] = [];
  let lastTop: number | undefined, word: Word | undefined;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const decorative = node.parentElement?.closest('[data-video-text-static]');
    let offset = 0;
    for (const char of node.textContent ?? '') {
      range.setStart(node, offset);
      offset += char.length;
      range.setEnd(node, offset);
      const rect = range.getBoundingClientRect();
      if (rect.height && rect.width) lastTop = rect.top;
      if (decorative || /\s/u.test(char)) {
        word = undefined;
        continue;
      }
      if (!rect.height || !rect.width) continue;
      if (!word || word.top !== rect.top) {
        word = { top: rect.top, left: rect.left, right: rect.right, value: '' };
        words.push(word);
      }
      word.value += char;
      word.left = Math.min(word.left, rect.left);
      word.right = Math.max(word.right, rect.right);
    }
  }
  if (lastTop === undefined || !words.length) return;
  const baselineOffset = baseline.getBoundingClientRect().top - lastTop;
  for (const { top, left, right, value } of words) {
    ink.fillText(value, (ink.direction === 'rtl' ? right : left) - box.left, top + baselineOffset - box.top);
  }
  layer.style.maskImage = 'url(' + canvas.toDataURL() + ')';
  // Imported light palettes retain dark ink rather than putting white film over it.
  const canvasColor = css.color.match(/^rgba?\((\d+), (\d+), (\d+)/);
  if (canvasColor) {
    const [, red, green, blue] = canvasColor.map(Number);
    layer.style.filter = .2126 * red + .7152 * green + .0722 * blue < 128 ? 'brightness(.32)' : '';
  }
}
