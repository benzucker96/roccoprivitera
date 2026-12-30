import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const viewersAt = new Function(`${readFileSync('public/viewers.js', 'utf8')}; return viewersAt;`)();

test('viewer count stays in the thousands, moves every second or so, and spikes near 10k', () => {
  const from = 1_798_000_000;
  const day = Array.from({ length: 86_400 }, (_, i) => viewersAt(from + i));
  let low = Infinity, high = 0, same = 0, drop = 0, rise = 0, spikes = 0, above = false;
  day.forEach((n, i) => {
    low = Math.min(low, n); high = Math.max(high, n);
    if (i) { same += n === day[i - 1]; drop = Math.max(drop, day[i - 1] - n); rise = Math.max(rise, n - day[i - 1]); }
    if (n > 8500 && !above) { above = true; spikes++; }
    if (n < 6000) above = false;
  });
  console.log({ low, high, spikes, biggestDrop: drop, biggestRise: rise, unchanged: same });
  assert.ok(low >= 2000 && high >= 10_000 && high < 20_000);
  assert.ok(spikes > 100 && spikes < 288);
  assert.ok(drop < 400, 'comes back down gradually');
  assert.ok(same < day.length * 0.05);
});
