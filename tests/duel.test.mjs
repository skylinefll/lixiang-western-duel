import test from 'node:test';
import assert from 'node:assert/strict';
import { Duel } from '../src/duel.mjs';

const started = (extra = {}) => { const d = new Duel({ random: () => 0.5, ...extra }); d.start(0); return d; };
const signaled = (extra = {}) => { const d = started(extra); d.update(d.fireAt); return d; };
test('early shot loses once; duplicate inputs cannot award extra points', () => {
  const d = started(); d.fire(0, 50); d.fire(0, 60); d.update(99999);
  assert.deepEqual(d.score, [0, 1]); assert.equal(d.result.reason, 'early'); assert.equal(d.history.length, 1);
});
test('a delayed render starts the clock when the cue is presented', () => {
  const d = started(); const late = d.fireAt + 800; d.update(late);
  assert.equal(d.signalAt, late); d.fire(0, late + 220); d.update(late + 241);
  assert.equal(d.result.times[0], 220); assert.equal(d.result.winner, 0);
});
test('input before the first signal frame is a false start', () => {
  const d = started(); d.fire(0, d.fireAt + 1); assert.equal(d.result.reason, 'early');
});
test('AI reaction is preselected and wins if player is late', () => {
  const d = signaled(); const expected = d.aiDelay; d.fire(0, d.signalAt + expected + 100);
  assert.equal(d.result.winner, 1); assert.equal(d.result.times[1], expected);
});
test('two players within 20ms draw without awarding a point', () => {
  const d = signaled({ mode: 'duo' }); const s = d.signalAt;
  d.fire(0, s + 250); d.fire(1, s + 265);
  assert.equal(d.result.winner, -1); assert.deepEqual(d.score, [0, 0]);
});
test('two players outside tie window resolve first valid shot', () => {
  const d = signaled({ mode: 'duo' }); const s = d.signalAt;
  d.fire(1, s + 250); d.fire(0, s + 290);
  assert.equal(d.result.winner, 1);
});
test('saloon fake cue never permits firing', () => {
  const d = started({ scene: 'saloon' }); d.update(d.fakeAt);
  assert.ok(d.fakeDone); assert.equal(d.phase, 'waiting'); d.fire(0, d.fakeAt + 80);
  assert.equal(d.result.reason, 'early');
});
test('pause keeps the reaction clock and deadlines intact', () => {
  const d = signaled(); const original = d.signalAt; d.pause(original + 100);
  assert.equal(d.fire(0, original + 200), false); d.update(original + 99999); assert.equal(d.result, null);
  d.resume(original + 10100); d.fire(0, original + 10250); d.update(original + 10271);
  assert.equal(d.result.times[0], 250); assert.equal(d.result.winner, 0);
});
test('first to two wins ends the match and cannot start another round', () => {
  const d = started(); d.fire(0, 100); d.start(500); d.fire(0, 550);
  assert.equal(d.phase, 'matchEnd'); assert.equal(d.start(900), false); assert.deepEqual(d.score, [0, 2]);
});
test('no input in duo times out as draw; continuing retains scores', () => {
  const d = signaled({ mode: 'duo' }); d.update(d.signalAt + 3501);
  assert.equal(d.result.reason, 'timeout'); assert.equal(d.result.winner, -1);
  assert.ok(d.start(99999)); assert.equal(d.round, 2);
});
