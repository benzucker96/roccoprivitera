const page = document.getElementById('page');
const text = document.getElementById('text');
const portrait = matchMedia('(max-aspect-ratio: 1/1)');
let look = JSON.parse(document.getElementById('look').textContent);
let turn = 0;

const place = () => layoutText(text, look.size, portrait.matches ? look.positions.mobile : look.positions.desktop);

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
  place();
  page.style.backgroundColor = document.body.style.backgroundColor = document.documentElement.style.backgroundColor = look.background;
  document.querySelector('meta[name=theme-color]').content = look.background;
  page.style.backgroundImage = src ? `url("${src}")` : 'none';
}
show();
portrait.addEventListener('change', show);
addEventListener('resize', place);

let events;
let retry;
function listen() {
  clearTimeout(retry);
  events?.close();
  events = new EventSource('/api/events');
  events.onmessage = (event) => { look = JSON.parse(event.data); show(); };
  events.onerror = () => {
    // Browsers retry dropped connections, but give up on error pages, such as during a deploy.
    if (events.readyState === EventSource.CLOSED) retry = setTimeout(listen, 4000);
  };
}
listen();
// Phones quietly drop the connection while the screen is locked or another app is open.
document.addEventListener('visibilitychange', () => { if (!document.hidden) listen(); });
addEventListener('pageshow', (event) => { if (event.persisted) listen(); });

fetch('/api/visit', { method: 'POST', keepalive: true }).catch(() => {});

const viewers = document.getElementById('viewers');
function countViewers() {
  viewers.textContent = `${viewersAt(Math.floor(Date.now() / 1000)).toLocaleString()} people are viewing this site`;
  setTimeout(countViewers, 1000 - (Date.now() % 1000)); // stay on the second, so every screen matches
}
countViewers();

let taps = [];
document.getElementById('dot').addEventListener('click', () => {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 900), now];
  if (taps.length >= 3) location.href = '/admin';
});
