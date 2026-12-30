const page = document.getElementById('page');
const text = document.getElementById('text');
const portrait = matchMedia('(max-aspect-ratio: 1/1)');
let look = JSON.parse(document.getElementById('look').textContent);
let turn = 0;

async function show() {
  const mine = ++turn;
  const src = look.image && (portrait.matches ? look.image.mobile : look.image.desktop);
  if (src) {
    // Load first, so text and picture change together.
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => {});
    if (mine !== turn) return;
  }
  text.textContent = look.text;
  text.style.color = look.color;
  text.style.fontSize = look.size + 'px';
  page.style.backgroundColor = document.body.style.backgroundColor = look.background;
  page.style.backgroundImage = src ? `url("${src}")` : 'none';
}
show();
portrait.addEventListener('change', show);

function listen() {
  const events = new EventSource('/api/events');
  events.onmessage = (event) => { look = JSON.parse(event.data); show(); };
  events.onerror = () => {
    // Browsers retry dropped connections, but give up on error pages, such as during a deploy.
    if (events.readyState === EventSource.CLOSED) setTimeout(listen, 4000);
  };
}
listen();

fetch('/api/visit', { method: 'POST', keepalive: true }).catch(() => {});

let taps = [];
document.getElementById('dot').addEventListener('click', () => {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 900), now];
  if (taps.length >= 3) location.href = '/admin';
});
