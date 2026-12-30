// Sizes and places the text inside its container. Shared by the page and the admin previews.
// The position is a share of the free space (0 is left or top, 1 is right or bottom), so text never leaves the screen.
function layoutText(node, size, position) {
  const box = node.parentElement;
  if (!box.clientWidth) return { x: 0, y: 0 };
  node.classList.add('measuring'); // hides the admin grab area, which would count as width
  Object.assign(node.style, { width: 'auto', margin: '0', overflowWrap: 'normal', fontSize: size + 'px' });
  // Shrink big text just enough that no word is wider than the screen.
  while (size > 12 && node.scrollWidth > node.clientWidth) {
    size = Math.max(12, Math.min(size - 1, Math.floor((size * node.clientWidth) / node.scrollWidth)));
    node.style.fontSize = size + 'px';
  }
  node.classList.remove('measuring');
  node.style.overflowWrap = 'break-word'; // for things like long links that never fit

  // Wrapped text keeps the full width of its box, so trim it to the widest line.
  const range = document.createRange();
  range.selectNodeContents(node);
  const scale = node.getBoundingClientRect().width / node.offsetWidth || 1; // admin previews are scaled down
  if (node.textContent) node.style.width = Math.ceil(range.getBoundingClientRect().width / scale) + 1 + 'px';

  const pad = getComputedStyle(box);
  const free = {
    x: Math.max(0, box.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) - node.offsetWidth),
    y: Math.max(0, box.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom) - node.offsetHeight),
  };
  node.style.marginLeft = free.x * position.x + 'px';
  node.style.marginTop = free.y * position.y + 'px';
  return free;
}
