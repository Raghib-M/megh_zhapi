import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAmbientMotes,
  createRainDrops,
  easeOutCubic,
  getBengaliGreeting,
  getBengaliSkyMood,
  getStaggerDelayMs,
  interpolateValue,
} from './motionHelpers';
import { OWNER_EMAIL } from '../lib/firebase';

test('owner email is updated to user Gmail address', () => {
  assert.equal(OWNER_EMAIL, 'raghib.rm2008@gmail.com');
});

test('Bengali time-of-day greetings match morning, noon, afternoon, evening, night', () => {
  assert.equal(getBengaliGreeting(new Date('2026-12-26T08:00:00')), 'শুভ সকাল');
  assert.equal(getBengaliGreeting(new Date('2026-12-26T13:00:00')), 'শুভ দুপুর');
  assert.equal(getBengaliGreeting(new Date('2026-12-26T16:30:00')), 'শুভ বিকাল');
  assert.equal(getBengaliGreeting(new Date('2026-12-26T19:30:00')), 'শুভ সন্ধ্যা');
  assert.equal(getBengaliGreeting(new Date('2026-12-26T23:00:00')), 'শুভ রাত্রি');
  assert.ok(getBengaliSkyMood(new Date('2026-12-26T08:00:00')).length > 0);
});

test('easing, interpolation, and stagger delays clamp safely', () => {
  assert.equal(easeOutCubic(-1), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);

  assert.equal(interpolateValue(10, 110, 0), 10);
  assert.equal(interpolateValue(10, 110, 1), 110);
  assert.ok(interpolateValue(10, 110, 0.5) > 60);

  assert.equal(getStaggerDelayMs(0), 0);
  assert.equal(getStaggerDelayMs(-3), 0);
  assert.equal(getStaggerDelayMs(3, 45, 420), 135);
  assert.equal(getStaggerDelayMs(50, 45, 420), 420);
});

test('deterministic ambient rain and mote particle specs stay within bounds', () => {
  const drops = createRainDrops(20);
  assert.equal(drops.length, 20);
  assert.deepEqual(drops, createRainDrops(20));
  for (const d of drops) {
    assert.ok(d.heightPx >= 28 && d.heightPx <= 72);
    assert.ok(d.durationSec >= 0.9 && d.durationSec <= 2.0);
    assert.ok(d.opacity >= 0.14 && d.opacity <= 0.39);
  }

  const motes = createAmbientMotes(12);
  assert.equal(motes.length, 12);
  assert.deepEqual(motes, createAmbientMotes(12));
  for (const m of motes) {
    assert.ok(m.leftPct >= 0 && m.leftPct <= 100);
    assert.ok(m.topPct >= 0 && m.topPct <= 100);
    assert.ok(m.sizePx >= 2 && m.sizePx <= 6);
  }
});
