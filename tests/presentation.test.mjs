import test from 'node:test';
import assert from 'node:assert/strict';
import { Duel } from '../src/duel.mjs';
import { presentation, REVEAL_DELAY } from '../src/presentation.mjs';
const make = () => { const d = new Duel({ random: () => .5, mode: 'duo' }); d.start(0); return d; };
const shot = () => { const d = make(); d.update(d.fireAt); d.fire(0, d.signalAt + 250); d.update(d.signalAt + 271); return { d, at: d.signalAt + 250 }; };
test('eye closeup hands off to holster anticipation before the cue', () => {
  const d = make(); assert.equal(presentation(d, 600).stage, 'eye-closeup'); d.update(d.readyEnd + 300);
  const f = presentation(d, d.readyEnd + 300); assert.equal(f.stage, 'hand-to-holster'); assert.equal(f.closeup, 0); assert.equal(f.holster, 1);
});
test('impact stops briefly and reliably releases with no residual shake', () => {
  const { d, at } = shot(); const f = presentation(d, at + 150);
  assert.equal(f.hitStop, true); assert.equal(f.visualNow, at + 110);
  assert.equal(presentation(d, at + 260).hitStop, false);
  assert.equal(presentation(d, at + 1200).shake, 0); assert.equal(presentation(d, at + 1200).zoom, 1);
});
test('two nearly simultaneous shots share one bounded hold', () => {
  const d = make(); d.update(d.fireAt); const at = d.signalAt + 200;
  d.fire(0, at); d.fire(1, at + 12);
  assert.equal(presentation(d, at + 130).hitStop, true);
  assert.equal(presentation(d, at + 260).hitStop, false);
});
test('reactions have time to play before the result card covers them', () => {
  const { d, at } = shot(); const f = presentation(d, d.result.at + 900);
  assert.equal(f.reaction, true); assert.equal(f.stage, 'victory-and-hat'); assert.ok(REVEAL_DELAY > 2400);
});
test('reducing motion disables camera changes and holds but keeps reaction poses', () => {
  const { d, at } = shot(); const f = presentation(d, at + 150, false);
  assert.equal(f.hitStop, false); assert.equal(f.shake, 0); assert.equal(f.zoom, 1);
  assert.equal(presentation(d, at + 1000, false).reaction, true);
});
test('an early shot is still presented once without inventing a valid reaction time', () => {
  const d = make(); d.fire(1, 80); const f = presentation(d, 200);
  assert.deepEqual(f.shotTimes, [null, 80]); assert.deepEqual(d.result.times, [null, null]);
});
