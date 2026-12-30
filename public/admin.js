const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---------- server ----------

async function api(method, path, body) {
  const isFile = body instanceof Blob;
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body && { 'Content-Type': isFile ? body.type : 'application/json' },
      body: body && (isFile ? body : JSON.stringify(body)),
    });
  } catch {
    throw new Error('Could not reach the site. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 401 && path !== '/api/login') showLogin();
  throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status });
}

// ---------- images and cropping ----------

const FRAMES = {
  mobile: { label: 'Mobile', width: 390, height: 750, output: 1080 },
  desktop: { label: 'Desktop', width: 1440, height: 810, output: 2560 },
  card: { label: 'Link image', width: 1200, height: 630, output: 1200 },
};

async function loadImage(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

// The fill shows through transparent images, since they are stored as JPEG.
function toJpeg(img, sx, sy, sw, sh, width, height, fill) {
  const canvas = el('canvas', { width: Math.round(width), height: Math.round(height) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))), 'image/jpeg', 0.87));
}

const upload = async (blob) => (await api('POST', '/api/admin/images', blob)).id;

// A preview that doubles as the crop tool: drag to move, slider, wheel or pinch to zoom.
// The crop is a center point (0 to 1 across the image) and a zoom, where 1 just covers the frame.
class Frame {
  constructor(name, onChange) {
    Object.assign(this, { name, ...FRAMES[name], img: null, crop: { x: 0.5, y: 0.5, zoom: 1 }, pointers: new Map() });
    this.onChange = onChange;
    this.sampleText = el('div');
    this.sample = el('div', { className: 'sample' }, this.sampleText);
    if (name !== 'card') {
      this.sample.append(
        el('p', { className: 'viewers', textContent: '3,482 people are viewing this site' }),
        el('p', { className: 'report', textContent: 'Report this website' }));
    }
    this.sample.style.cssText = `width:${this.width}px;height:${this.height}px`;
    this.screen = el('div', { className: 'screen' }, this.sample);
    this.screen.style.aspectRatio = `${this.width} / ${this.height}`;
    this.slider = el('input', { type: 'range', min: 1, max: 4, step: 0.01, value: 1, ariaLabel: `${this.label} zoom` });
    this.zoomRow = el('label', { className: 'zoom', hidden: true }, 'Zoom', this.slider);
    this.node = el('figure', { className: `frame ${name}` }, el('figcaption', { textContent: this.label }), this.screen, this.zoomRow);

    this.slider.addEventListener('input', () => this.change({ zoom: Number(this.slider.value) }));
    this.screen.addEventListener('wheel', (e) => {
      if (!this.img) return;
      e.preventDefault();
      this.change({ zoom: this.crop.zoom * Math.exp(-e.deltaY / 400) });
    }, { passive: false });
    this.screen.addEventListener('pointerdown', (e) => {
      if (!this.img) return;
      this.screen.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, e);
    });
    this.screen.addEventListener('pointermove', (e) => this.drag(e));
    for (const type of ['pointerup', 'pointercancel']) this.screen.addEventListener(type, (e) => this.pointers.delete(e.pointerId));
    // Without this, a quick flick counts as a scroll with momentum, and the browser swallows the next tap to stop it.
    this.screen.addEventListener('touchmove', (e) => {
      if (this.img || this.sampleText.contains(e.target)) e.preventDefault();
    }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(this.screen);
  }

  spread() {
    const [a, b] = [...this.pointers.values()];
    return b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  }

  drag(e) {
    const last = this.pointers.get(e.pointerId);
    if (!last || !this.img) return;
    const before = this.spread();
    this.pointers.set(e.pointerId, e);
    const scale = this.screen.clientWidth / this.region().sw;
    const share = this.pointers.size;
    this.change({
      x: this.crop.x - (e.clientX - last.clientX) / share / (this.img.naturalWidth * scale),
      y: this.crop.y - (e.clientY - last.clientY) / share / (this.img.naturalHeight * scale),
      zoom: before ? (this.crop.zoom * this.spread()) / before : this.crop.zoom,
    });
  }

  change(part) {
    Object.assign(this.crop, part);
    this.draw();
    this.onChange();
  }

  setImage(img, crop) {
    this.img?.remove();
    this.img = img && el('img', { src: img.src, alt: '', draggable: false });
    if (this.img) this.screen.prepend(this.img);
    this.source = img;
    this.crop = { x: 0.5, y: 0.5, zoom: 1, ...crop };
    this.node.classList.toggle('has-image', Boolean(img));
    this.zoomRow.hidden = !img;
    this.draw();
  }

  // Part of the source image inside the frame, in image pixels. Also keeps the crop inside the image.
  region() {
    const { naturalWidth: iw, naturalHeight: ih } = this.source;
    const crop = this.crop;
    crop.zoom = Math.min(4, Math.max(1, crop.zoom));
    const base = Math.max(this.width / iw, this.height / ih) * crop.zoom;
    const sw = this.width / base;
    const sh = this.height / base;
    crop.x = Math.min(1 - sw / iw / 2, Math.max(sw / iw / 2, crop.x));
    crop.y = Math.min(1 - sh / ih / 2, Math.max(sh / ih / 2, crop.y));
    return { sx: crop.x * iw - sw / 2, sy: crop.y * ih - sh / 2, sw, sh };
  }

  // ---- text position ----

  enableText(onMove) {
    this.onMove = onMove;
    this.position = { x: 0.5, y: 0.5 };
    this.centerButton = el('button', { type: 'button', className: 'plain', textContent: 'Center text', hidden: true });
    this.centerButton.addEventListener('click', () => this.moveText(0.5, 0.5));
    this.node.querySelector('figcaption').append(this.centerButton);
    this.guides = ['x', 'y'].map((axis) => el('div', { className: `guide ${axis}`, hidden: true }));
    this.screen.append(...this.guides);

    const node = this.sampleText;
    node.tabIndex = 0;
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', `Text position on ${this.name}. Use the arrow keys to move it.`);
    let grab = null;
    const release = () => {
      grab = null;
      for (const guide of this.guides) guide.hidden = true;
    };
    node.addEventListener('pointerdown', (e) => {
      if (this.img && (grab || this.pointers.size)) {
        // A second finger means a pinch, so the picture takes over.
        if (grab) {
          this.screen.setPointerCapture(grab.id);
          this.pointers.set(grab.id, grab.last);
          release();
        }
        return;
      }
      e.stopPropagation(); // one finger moves the text and leaves the picture alone
      if (grab) return;
      node.setPointerCapture(e.pointerId);
      grab = { id: e.pointerId, last: e, x: e.clientX, y: e.clientY, from: { ...this.position } };
    });
    node.addEventListener('pointermove', (e) => {
      if (e.pointerId !== grab?.id) return;
      grab.last = e;
      const shrink = this.screen.clientWidth / this.width;
      const along = (axis, delta) => {
        if (!this.free[axis]) return grab.from[axis];
        const value = grab.from[axis] + delta / shrink / this.free[axis];
        // Catches the exact center when within 6 pixels of it.
        return Math.abs(value - 0.5) * this.free[axis] * shrink < 6 ? 0.5 : value;
      };
      const dx = e.clientX - grab.x;
      const dy = e.clientY - grab.y;
      if (!grab.moved && Math.hypot(dx, dy) < 4) return;
      grab.moved = true;
      this.moveText(along('x', dx), along('y', dy));
      this.guides[0].hidden = this.position.x !== 0.5;
      this.guides[1].hidden = this.position.y !== 0.5;
    });
    for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, (e) => {
      if (e.pointerId === grab?.id) release();
    });
    node.addEventListener('keydown', (e) => {
      const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [];
      if (x === undefined) return;
      e.preventDefault();
      this.moveText(this.position.x + x * 0.02, this.position.y + y * 0.02);
    });
  }

  moveText(x, y) {
    const clamp = (v) => Math.min(1, Math.max(0, v));
    this.position = { x: clamp(x), y: clamp(y) };
    this.drawText();
    this.onMove();
  }

  drawText() {
    if (!this.position || !this.size) return;
    this.free = layoutText(this.sampleText, this.size, this.position);
    this.centerButton.hidden = this.position.x === 0.5 && this.position.y === 0.5;
  }

  draw() {
    const shrink = this.screen.clientWidth / this.width;
    this.sample.style.transform = `scale(${shrink})`;
    this.drawText();
    if (!this.source) return;
    const { sx, sy, sw } = this.region();
    const scale = this.screen.clientWidth / sw;
    this.img.style.width = this.source.naturalWidth + 'px';
    this.img.style.height = this.source.naturalHeight + 'px';
    this.img.style.transform = `translate(${-sx * scale}px, ${-sy * scale}px) scale(${scale})`;
    this.slider.value = this.crop.zoom;
  }

  export(fill) {
    const { sx, sy, sw, sh } = this.region();
    // Link images are always full size, because the page promises 1200 by 630.
    const width = this.name === 'card' ? this.output : Math.min(this.output, sw);
    return toJpeg(this.source, sx, sy, sw, sh, width, (width * this.height) / this.width, fill);
  }
}

// One uploaded image plus a crop for each frame.
class ImagePicker {
  constructor(names, onChange) {
    this.saved = null;
    this.source = null;
    this.file = null; // re-encoded upload, only for a new image
    this.dirty = false;
    this.turn = 0;
    const changed = () => { this.dirty = true; onChange(); };
    this.changed = changed;
    this.frames = names.map((name) => new Frame(name, changed));
    this.input = el('input', { type: 'file', accept: 'image/*' });
    this.inputLabel = el('span');
    this.removeButton = el('button', { type: 'button', textContent: 'Remove' });
    this.error = el('p', { className: 'error' });
    this.error.setAttribute('role', 'alert');
    this.hint = el('p', { className: 'dim', textContent: 'Drag the picture in the preview to position it.' });
    this.buttons = [el('label', { className: 'button' }, this.input, this.inputLabel), this.removeButton, this.hint, this.error];
    this.input.addEventListener('change', () => this.pick(this.input.files[0]));
    this.removeButton.addEventListener('click', () => { this.show(null); changed(); });
    this.show(null);
  }

  show(img, crops = {}) {
    this.turn++;
    this.source = img;
    this.file = null;
    this.error.textContent = '';
    this.inputLabel.textContent = img ? 'Replace image' : 'Upload image';
    this.removeButton.hidden = this.hint.hidden = !img;
    for (const frame of this.frames) frame.setImage(img, crops[frame.name]);
  }

  async pick(file) {
    this.input.value = '';
    if (!file) return;
    const turn = ++this.turn;
    this.error.textContent = '';
    const url = URL.createObjectURL(file);
    try {
      const original = await loadImage(url);
      const { naturalWidth: w, naturalHeight: h } = original;
      const shrink = Math.min(1, 3200 / Math.max(w, h));
      const blob = await toJpeg(original, 0, 0, w, h, Math.max(1, w * shrink), Math.max(1, h * shrink), '#000');
      const img = await loadImage(URL.createObjectURL(blob));
      if (turn !== this.turn) return;
      this.show(img);
      this.file = blob;
      this.changed();
    } catch {
      this.error.textContent = 'This browser can’t open that file. Try a JPG or PNG.';
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async load(saved) {
    this.saved = saved;
    this.dirty = false;
    this.show(null);
    if (!saved) return;
    const turn = this.turn;
    try {
      const img = await loadImage(`/img/${saved.source}.jpg`);
      if (turn === this.turn) this.show(img, saved.crops);
    } catch {
      if (turn === this.turn) this.error.textContent = 'The saved image did not load. Refresh before saving.';
    }
  }

  async value() {
    if (!this.dirty) return this.saved;
    if (!this.source) return null;
    const crops = Object.fromEntries(this.frames.map((f) => [f.name, { ...f.crop }]));
    const blobs = await Promise.all(this.frames.map((f) => f.export('#000')));
    const [source, ...ids] = await Promise.all([this.file ? upload(this.file) : this.saved.source, ...blobs.map(upload)]);
    return { source, crops, ...Object.fromEntries(this.frames.map((f, i) => [f.name, ids[i]])) };
  }
}

// ---------- editors ----------

class LookEditor {
  constructor(onChange) {
    this.node = $('look-fields').content.firstElementChild.cloneNode(true);
    this.input = Object.fromEntries([...this.node.querySelectorAll('[name]')].map((n) => [n.getAttribute('name'), n]));
    this.picker = new ImagePicker(['mobile', 'desktop'], onChange);
    this.node.querySelector('.image-buttons').append(...this.picker.buttons);
    for (const frame of this.picker.frames) frame.enableText(onChange);
    this.node.querySelector('.frames').append(...this.picker.frames.map((f) => f.node));
    this.node.querySelector('.fields').addEventListener('input', (e) => {
      if (e.target.type === 'file') return;
      this.preview();
      onChange();
    });
  }

  load(look) {
    for (const key of ['text', 'size', 'color', 'background']) this.input[key].value = look[key];
    for (const frame of this.picker.frames) frame.position = { x: 0.5, y: 0.5, ...look.positions?.[frame.name] };
    this.preview();
    return this.picker.load(look.image);
  }

  fields() {
    const { text, size, color, background } = this.input;
    return { text: text.value, size: Number(size.value), color: color.value, background: background.value };
  }

  preview() {
    const { text, size, color, background } = this.fields();
    this.input.sizeOut.textContent = `${size}px`;
    for (const frame of this.picker.frames) {
      frame.screen.style.background = background;
      frame.sampleText.textContent = text;
      frame.sampleText.style.color = color;
      frame.size = size;
      frame.drawText();
    }
  }

  async value() {
    const positions = Object.fromEntries(this.picker.frames.map((f) => [f.name, { ...f.position }]));
    return { ...this.fields(), positions, image: await this.picker.value() };
  }
}

// Save button with its status line. Edits made while a save is running stay marked as unsaved.
class SaveBar {
  constructor(label, onSave, ...extra) {
    this.button = el('button', { type: 'button', className: 'primary', textContent: label });
    this.status = el('p');
    this.status.setAttribute('role', 'status');
    this.node = el('div', { className: 'bar' }, this.button, ...extra, this.status);
    this.edits = 0;
    this.dirty = false;
    this.button.addEventListener('click', async () => {
      const edits = this.edits;
      this.button.disabled = true;
      this.say('Saving…');
      try {
        await onSave(() => edits === this.edits);
        if (edits === this.edits) { this.dirty = false; this.say('Saved'); } else this.say('Unsaved changes');
      } catch (error) {
        this.say(error.message, true);
      }
      this.button.disabled = false;
    });
  }
  touch() { this.edits++; this.dirty = true; if (!this.button.disabled) this.say('Unsaved changes'); }
  say(text, isError = false) { this.status.textContent = text; this.status.className = isError ? 'error' : 'dim'; }
}

const formatTime = (t) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' });
function toLocalInput(t) {
  const d = new Date(t);
  return new Date(t - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

let data;
let refresh = () => {};
const bars = {};

function buildLookPanel() {
  const notice = el('p', { className: 'notice', hidden: true, textContent: 'A scheduled message is showing right now. Changes here appear once it ends or you delete it.' });
  const editor = new LookEditor(() => bar.touch());
  const bar = new SaveBar('Save and publish', async (untouched) => {
    const next = await api('PUT', '/api/admin/look', await editor.value());
    if (untouched()) await editor.load(next.look);
    update(next);
  });
  bars.look = bar;
  $('panel-look').append(notice, editor.node, bar.node);
  editor.load(data.look);
  return () => { notice.hidden = !data.activeId; };
}

function buildSchedulePanel() {
  const panel = $('panel-schedule');
  const list = el('ul', { className: 'list' });
  const empty = el('p', { className: 'notice', textContent: 'Nothing scheduled. A scheduled message takes over the page at the time you pick.' });
  const add = el('button', { type: 'button', textContent: 'Schedule a message' });
  const error = el('p', { className: 'error' });
  error.setAttribute('role', 'alert');
  const overview = el('div', {}, empty, list, add, error);
  const form = el('div', { hidden: true });
  panel.append(overview, form);

  function close() { form.replaceChildren(); form.hidden = true; overview.hidden = false; delete bars.schedule; }

  function open(entry) {
    const start = el('input', { type: 'datetime-local', value: entry ? toLocalInput(entry.start) : '' });
    const end = el('input', { type: 'datetime-local', value: entry?.end ? toLocalInput(entry.end) : '' });
    const cancel = el('button', { type: 'button', textContent: 'Cancel' });
    const editor = new LookEditor(() => bar.touch());
    const bar = new SaveBar('Save schedule', async () => {
      if (!start.value) throw new Error('Pick a start time.');
      if (end.validity.badInput) throw new Error('Finish the end time or clear it.');
      const body = { start: new Date(start.value).getTime(), end: end.value ? new Date(end.value).getTime() : null, look: await editor.value() };
      const next = await api(entry ? 'PUT' : 'POST', `/api/admin/schedules${entry ? '/' + entry.id : ''}`, body);
      close();
      update(next);
    }, cancel);
    bars.schedule = bar;
    for (const input of [start, end]) input.addEventListener('input', () => bar.touch());
    cancel.addEventListener('click', () => { if (!bar.dirty || confirm('Discard your changes?')) close(); });
    form.replaceChildren(
      el('div', { className: 'times' }, el('label', { className: 'field' }, 'Starts', start), el('label', { className: 'field' }, 'Ends (optional)', end)),
      editor.node,
      bar.node,
    );
    overview.hidden = true;
    form.hidden = false;
    editor.load(entry?.look ?? { ...data.look, text: '', image: null });
    scrollTo(0, 0);
  }
  add.addEventListener('click', () => open());

  return () => {
    empty.hidden = data.schedules.length > 0;
    list.replaceChildren(...data.schedules.map((entry) => {
      const label = entry.look.text.trim() || (entry.look.image ? '(image only)' : '(blank)');
      const status = entry.id === data.activeId ? 'Showing now. ' : entry.end && entry.end <= Date.now() ? 'Finished. ' : '';
      const edit = el('button', { type: 'button', textContent: 'Edit' });
      const remove = el('button', { type: 'button', textContent: 'Delete' });
      edit.addEventListener('click', () => open(entry));
      remove.addEventListener('click', async () => {
        if (!confirm(`Delete “${label.slice(0, 60)}”?`)) return;
        error.textContent = '';
        try { update(await api('DELETE', `/api/admin/schedules/${entry.id}`)); } catch (e) { error.textContent = e.message; }
      });
      const when = `${status}${formatTime(entry.start)}${entry.end ? ` to ${formatTime(entry.end)}` : ', no end'}`;
      return el('li', {},
        el('div', { className: 'what' }, el('p', { textContent: label }), el('div', { className: 'when', textContent: when })),
        el('div', { className: 'actions' }, edit, remove));
    }));
  };
}

function buildLinkPanel() {
  const title = el('input', { type: 'text', maxLength: 200 });
  const description = el('input', { type: 'text', maxLength: 400 });
  const picker = new ImagePicker(['card'], () => bar.touch());
  const load = (link) => { title.value = link.title; description.value = link.description; return picker.load(link.image); };
  const bar = new SaveBar('Save link preview', async (untouched) => {
    const next = await api('PUT', '/api/admin/link', { title: title.value, description: description.value, image: await picker.value() });
    if (untouched()) await load(next.link);
    update(next);
  });
  bars.link = bar;
  for (const input of [title, description]) input.addEventListener('input', () => bar.touch());
  $('panel-link').append(
    el('div', { className: 'link' },
      el('p', { className: 'dim', textContent: 'What shows up when the link is texted. Phones keep a copy, so a link that was already sent may keep its old preview.' }),
      el('label', { className: 'field' }, 'Title', title),
      el('label', { className: 'field' }, 'Description (optional)', description),
      el('div', { className: 'field' }, 'Image', el('div', { className: 'image-buttons' }, ...picker.buttons)),
      picker.frames[0].node),
    bar.node);
  load(data.link);
}

// ---------- page ----------

function update(next) {
  data = next;
  const { count, last } = data.visits;
  $('visits').textContent = count ? `${count.toLocaleString()} ${count === 1 ? 'visit' : 'visits'}, last ${new Date(last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'No visits yet';
  refresh();
}

const tabs = [...document.querySelectorAll('[role=tab]')];
function selectTab(tab) {
  for (const t of tabs) {
    t.setAttribute('aria-selected', t === tab);
    t.tabIndex = t === tab ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});

function showLogin() {
  $('app').hidden = true;
  $('login').hidden = false;
  $('passcode').value = '';
  $('passcode').focus();
}

let built = false;
async function start() {
  const next = await api('GET', '/api/admin/state');
  $('login').hidden = true;
  $('app').hidden = false;
  if (!built) {
    // Built once, so signing in again after a timeout keeps unsaved edits.
    built = true;
    data = next;
    const refreshers = [buildLookPanel(), buildSchedulePanel()];
    buildLinkPanel();
    refresh = () => refreshers.forEach((f) => f());
    selectTab(tabs[0]);
  }
  update(next);
}

let signingIn = false;
async function signIn() {
  if (signingIn) return;
  signingIn = true;
  $('login-error').textContent = '';
  try {
    await api('POST', '/api/login', { passcode: $('passcode').value });
    await start();
  } catch (error) {
    $('login-error').textContent = error.message;
    $('passcode').value = '';
    $('passcode').focus();
  }
  signingIn = false;
}
$('passcode').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '');
  if (e.target.value.length === 6) signIn();
});
$('login').addEventListener('submit', (e) => { e.preventDefault(); signIn(); });

const unsaved = () => Object.values(bars).some((bar) => bar.dirty);
addEventListener('beforeunload', (e) => { if (unsaved()) e.preventDefault(); });
$('logout').addEventListener('click', async () => {
  if (unsaved() && !confirm('Sign out and lose your unsaved changes?')) return;
  await api('POST', '/api/logout').catch(() => {});
  for (const bar of Object.values(bars)) bar.dirty = false;
  location.href = '/';
});
setInterval(() => {
  if (built && !$('app').hidden && !document.hidden) api('GET', '/api/admin/state').then(update).catch(() => {});
}, 20_000);

start().catch((error) => {
  showLogin();
  if (error.status !== 401) $('login-error').textContent = error.message;
});
