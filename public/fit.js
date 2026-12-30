// Shrinks big text just enough that no word is wider than the screen. Shared by the page and the admin previews.
function fitText(node, size) {
  node.style.overflowWrap = 'normal';
  node.style.fontSize = size + 'px';
  while (size > 12 && node.clientWidth && node.scrollWidth > node.clientWidth) {
    size = Math.max(12, Math.min(size - 1, Math.floor((size * node.clientWidth) / node.scrollWidth)));
    node.style.fontSize = size + 'px';
  }
  node.style.overflowWrap = 'break-word'; // for things like long links that never fit
}
