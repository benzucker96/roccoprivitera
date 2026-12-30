// The made-up viewer count. It depends only on the clock, so everyone looking at the same moment sees the same number.
function viewersAt(second) {
  const random = (n) => { // 0 to 1, always the same for the same n
    let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  const drift = (period, salt) => { // wanders smoothly between random points
    const t = second / period;
    const i = Math.floor(t);
    const f = (t - i) ** 2 * (3 - 2 * (t - i));
    return random(i * 7 + salt) * (1 - f) + random((i + 1) * 7 + salt) * f;
  };
  let count = 2600 + 1500 * drift(300, 1) + 350 * drift(25, 2) + 46 * random(second);

  // About two of every three five-minute stretches get a spike: up in seconds, back down over a few minutes.
  const stretch = Math.floor(second / 300);
  for (const s of [stretch - 1, stretch]) {
    if (random(s * 11 + 3) > 0.66) continue;
    const age = second - (s * 300 + Math.floor(random(s * 11 + 4) * 240));
    if (age < 0) continue;
    const shape = age < 10 ? age / 10 : Math.exp(-(age - 10) / 60);
    count += (6200 + 1500 * random(s * 11 + 5)) * shape;
  }
  return Math.round(count);
}
