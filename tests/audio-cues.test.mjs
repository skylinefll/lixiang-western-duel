import test from 'node:test';
import assert from 'node:assert/strict';
import { Duel } from '../src/duel.mjs';
import { presentation } from '../src/presentation.mjs';
import { createAudioRound, roundAudioEvents } from '../src/audio-cues.mjs';
import { musicDuckForPhase } from '../src/audio-system.mjs';
const events = (d, now, memory, motion = true) => roundAudioEvents(d, presentation(d, now, motion), memory);
test('eye cut and hand-to-holster sounds occur once at their visible cues', () => {
  const d = new Duel({ random: () => .5 }); d.start(0); const memory = createAudioRound();
  assert.deepEqual(events(d, 50, memory), []); assert.deepEqual(events(d, 500, memory), ['eyes']); assert.deepEqual(events(d, 600, memory), []);
  d.update(d.readyEnd + 250); assert.deepEqual(events(d, d.readyEnd + 250, memory), ['holster']); assert.deepEqual(events(d, d.readyEnd + 350, memory), []);
});
test('shot matches muzzle frame, impact matches stop, result feedback is delayed', () => {
  const d = new Duel({ random: () => .5, mode: 'duo' }); d.start(0); d.update(d.fireAt); const at = d.signalAt + 250; d.fire(0, at); d.update(at + 21); const memory = createAudioRound();
  assert.deepEqual(events(d, at + 50, memory), []); assert.deepEqual(events(d, at + 80, memory), ['shot']); assert.deepEqual(events(d, at + 130, memory), ['impact']); assert.deepEqual(events(d, at + 200, memory), []); assert.deepEqual(events(d, d.result.at + 700, memory), ['win']); assert.deepEqual(events(d, d.result.at + 800, memory), []);
});
test('new round re-arms audio; reduced motion does not play a hidden eye cut', () => {
  const d = new Duel(); d.start(0); assert.deepEqual(events(d, 600, createAudioRound(), false), []); assert.deepEqual(events(d, 600, createAudioRound()), ['eyes']);
});
test('ties get neutral sound rather than defeat feedback', () => {
  const d = new Duel({ mode: 'duo' }); d.start(0); d.update(d.fireAt); const at = d.signalAt + 200; d.fire(0, at); d.fire(1, at + 10); const memory = createAudioRound(); events(d, at + 150, memory); assert.deepEqual(events(d, d.result.at + 700, memory), ['tie']);
});
test('waiting retains audible music while the real firing cue receives headroom', () => {
  assert.ok(musicDuckForPhase('waiting') >= .7); assert.ok(musicDuckForPhase('signal') < musicDuckForPhase('waiting') / 2); assert.equal(musicDuckForPhase('home'), 1);
});
