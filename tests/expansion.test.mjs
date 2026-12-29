import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, Duel } from '../src/duel.mjs';
import { SceneShuffle, AVATARS, recordBest, cleanName, escapeHTML } from '../src/catalog.mjs';
import { Analytics, analyticEvent, countingURL, isPublicHost } from '../src/analytics.mjs';
test('six scene shuffle visits all scenes before repeating and never repeats across bags', () => {
  const ids = SCENES.map(s => s.id), bag = new SceneShuffle(ids, { random: () => .5 });
  const picks = Array.from({ length: ids.length * 8 }, () => bag.next());
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1]);
  for (let i = 0; i < picks.length; i += ids.length) assert.equal(new Set(picks.slice(i, i + ids.length)).size, 6);
});
test('random bag can restore exactly where a saved game stopped', () => {
  const ids = SCENES.map(s => s.id), bag = new SceneShuffle(ids, { random: () => .25 }); bag.next(); bag.next();
  const restored = new SceneShuffle(ids, { ...bag.snapshot(), random: () => .25 });
  for (let i = 0; i < 8; i++) assert.equal(restored.next(), bag.next());
});
test('new moon mine shares the fake signal rule while ranch stays standard', () => {
  const mine = new Duel({ scene: 'mine', random: () => .5 }); mine.start(0); mine.update(mine.fakeAt); assert.equal(mine.fakeDone, true); mine.fire(0, mine.fakeAt + 10); assert.equal(mine.result.reason, 'early');
  const ranch = new Duel({ scene: 'ranch' }); ranch.start(0); assert.equal(ranch.fakeAt, Infinity);
});
test('leaderboard keeps only each name and difficulty best with stable real-score ordering', () => {
  let b = [];
  for (const entry of [{ name: '甲', time: 300 }, { name: '乙', time: 250 }, { name: '甲', time: 270 }, { name: '甲', time: 310 }, { name: '甲', time: 260, difficulty: 'normal' }]) b = recordBest(b, { difficulty: 'easy', avatar: 'violet', scene: 'mine', date: 100, ...entry });
  assert.equal(b.length, 3); assert.deepEqual(b.map(e => e.time), [250, 260, 270]); assert.equal(b.find(e => e.name === '甲' && e.difficulty === 'easy').time, 270);
});
test('leaderboard rejects predicted and invalid scores; labels are safe to render', () => {
  for (const time of [0, 35, 79, Infinity, NaN, 3501]) assert.deepEqual(recordBest([], { name: 'test', time }), []);
  assert.equal(cleanName('   '), '牛仔同学'); assert.ok(!escapeHTML('<img onerror="x">').includes('<')); assert.equal(AVATARS.length, 9);
});
test('analytics skips local, offline and private network play', () => {
  for (const hostname of ['localhost', 'foo.localhost', '127.0.0.1', '10.1.2.3', '192.168.0.11', '172.16.0.1', '172.31.0.1', '[::1]']) assert.equal(isPublicHost({ protocol: 'http:', hostname }), false);
  assert.equal(isPublicHost({ protocol: 'file:', hostname: '' }), false); assert.equal(isPublicHost({ protocol: 'https:', hostname: 'example.com' }), true);
});
test('GoatCounter sends only fixed metric fields to the requested endpoint', () => {
  const e = analyticEvent('scene', 'mine'), u = new URL(countingURL(e, () => .5));
  assert.equal(u.origin, 'https://skylinef.goatcounter.com'); assert.equal(u.pathname, '/count'); assert.equal(u.searchParams.get('p'), 'western-duel-scene-mine'); assert.equal(u.searchParams.get('e'), '1'); assert.equal(u.searchParams.get('ns'), '1'); assert.ok(!u.href.includes('nickname'));
});
test('analytics respects browser privacy and opt-out without blocking game code', async () => {
  const calls = [], fetcher = async (...args) => { calls.push(args); return { status: 200, headers: { get: () => 'image/gif' } }; };
  const loc = { protocol: 'https:', hostname: 'example.com' };
  const privateClient = new Analytics({ location: loc, navigator: { globalPrivacyControl: true }, fetcher }); privateClient.start(); privateClient.event('match-start', 'solo'); assert.equal(calls.length, 0);
  const client = new Analytics({ location: loc, navigator: {}, fetcher }); client.setEnabled(false); client.start(); assert.equal(calls.length, 0); client.setEnabled(true); await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(calls.length, 1); assert.equal(calls[0][1].credentials, 'omit'); assert.equal(calls[0][1].referrerPolicy, 'no-referrer'); assert.equal(client.status, 'accepted');
});
