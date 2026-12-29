import test from 'node:test';
import assert from 'node:assert/strict';
import { DodgeGame, MarksmanGame, makeDodgeWave, arcadeStage, targetPosition, targetGeometry, hitArcadeTarget, recordArcadeBest, targetsHaveSafeSeparation } from '../src/arcade-rules.mjs';
import { RelativeSlide, arcadeStick } from '../src/arcade-input.mjs';
import { PlayerRoster } from '../src/players.mjs';
import { dodgeDifficulty, findDodgeRoute } from '../src/dodge-director.mjs';
const tickArcade = (g, seconds, dt = 1 / 120) => { for (let t = 0; t < seconds - .000001; t += dt) g.step(Math.min(dt, seconds - t)); };
const beginArcade = g => { g.start(); tickArcade(g, 2.5); return g; };
test('relative slide does not jump on touch down, rejects extra fingers and can re-anchor', () => {
  const s = new RelativeSlide(); assert.equal(s.down(4, 900, 0), true); assert.equal(s.down(5, 10, 0), false);
  assert.equal(s.move(5, 100, 20, 1000), null); assert.deepEqual(s.move(4, 800, 20, 1000), { delta: -.1, dt: .02 });
  s.up(4); assert.equal(s.move(4, 0, 100, 1000), null); s.down(6, 200, 120); assert.equal(s.move(6, 220, 140, 1000).delta, .02); s.clear(); assert.equal(s.id, null);
});
test('stick has a radial dead zone and bounds diagonal speed', () => {
  assert.deepEqual(arcadeStick(.1, -.1), { x: 0, y: 0 }); const v = arcadeStick(1, 1); assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) < 1e-9); assert.deepEqual(arcadeStick(NaN), { x: 0, y: 0 });
});
test('all challenge clocks freeze during pause and resume countdown', () => {
  for (const Game of [DodgeGame, MarksmanGame]) {
    const g = beginArcade(new Game({ random: () => .5 })); tickArcade(g, .7); const at = g.time, elapsed = g.elapsed;
    assert.equal(g.pause(), true); tickArcade(g, 20); assert.equal(g.time, at); assert.equal(g.elapsed, elapsed);
    g.resume(); tickArcade(g, 1.4); assert.equal(g.time, at); tickArcade(g, .4); assert.ok(g.time > at);
  }
});
test('difficulty has staged changes and a finite ceiling', () => {
  assert.deepEqual([0, 14.9, 15, 35, 60, 6000].map(arcadeStage), [0, 0, 1, 2, 3, 3]);
});
test('point-shot waves aim at the current position and retain a reachable route at every stage', () => {
  for (const seconds of [0, 20, 40, 80, 10000]) for (let i = 0; i < 50; i++) {
    const x = .1 + i / 49 * .8, w = makeDodgeWave(seconds, x, () => (i * .137) % 1);
    assert.equal(w.targets[0], x); assert.ok(findDodgeRoute(w.shots, { x }));
    assert.ok(w.shots.length <= dodgeDifficulty(seconds).maxCount); assert.ok(w.flight >= .84);
  }
});
test('dodge shots lock their endpoint and standing still loses exactly three stars', () => {
  const g = beginArcade(new DodgeGame({ random: () => .5 })); tickArcade(g, .6); const b = g.bullets[0], target = b.targetX;
  g.movePointer(.2, .1); assert.equal(b.targetX, target); g.x = target; tickArcade(g, 12);
  assert.equal(g.life, 0); assert.equal(g.result.reason, 'hit'); const result = g.result; tickArcade(g, 20); assert.equal(g.result, result); assert.equal(g.life, 0);
});
test('swipe release has no inertia; movement is clamped to the play area', () => {
  const g = beginArcade(new DodgeGame()); g.movePointer(.1, .1); const x = g.x; tickArcade(g, .15); assert.equal(g.x, x);
  for (let i = 0; i < 30; i++) g.movePointer(1, .1); assert.equal(g.x, .9); g.movePointer(-.1, .1); assert.ok(g.x < .9);
});
test('near misses award once and slow simulation and collisions on the same clock', () => {
  const g = beginArcade(new DodgeGame({ random: () => .5 })); g.nextWave = 100; g.x = .55;
  g.bullets.push({ id: 1, born: 0, fireAt: g.time, duration: .1, targetX: .5, sourceX: .5, launched: true, resolved: false });
  tickArcade(g, .11); assert.equal(g.nearMisses, 1); assert.equal(g.score, 25); const t = g.time; tickArcade(g, .04); assert.ok(g.time - t < .02);
  tickArcade(g, .3); assert.equal(g.nearMisses, 1); assert.equal(g.slowLeft, 0); assert.equal(g.life, 3);
});
test('marksman bottle hits score once, break combos on empty fire and respect fire rate', () => {
  const g = beginArcade(new MarksmanGame({ random: () => .5 })); g.nextBottle = 100; g.nextAnimal = 100;
  const b = g.spawn('bottle'); tickArcade(g, 1); const p = targetPosition(b, g.time);
  assert.equal(g.shoot(p.x, p.y).kind, 'bottle'); assert.equal(g.score, 10); assert.equal(g.broken, 1); assert.equal(g.targets.length, 0);
  assert.equal(g.shoot(p.x, p.y), null); tickArcade(g, .2); assert.equal(g.shoot(.01, .3).kind, 'empty'); assert.equal(g.combo, 0); assert.equal(g.life, 3);
});
test('all three protected animals cause immediate failure', () => {
  for (const kind of ['dog', 'rabbit', 'bird']) {
    const g = beginArcade(new MarksmanGame({ random: () => .5 })); g.targets = []; const a = { id: 99, kind, born: g.time, x: .5, y: .5, vx: 0, vy: 0, gravity: 0, angle: 0, spin: 0 }; g.targets.push(a);
    assert.equal(g.shoot(.5, .51).kind, 'animal'); assert.equal(g.phase, 'ended'); assert.equal(g.life, 0); assert.equal(g.result.reason, 'animal');
  }
});
test('three escaped bottles end a challenge while escaped animals do not cost stars', () => {
  const g = beginArcade(new MarksmanGame({ random: () => .5 })); g.nextBottle = 100; g.nextAnimal = 100;
  const escaped = kind => ({ kind, born: g.time, entered: true, x: .5, y: 1.3, vx: 0, vy: 0, gravity: 0 });
  g.targets = [escaped('bird'), escaped('dog')]; tickArcade(g, .02); assert.equal(g.life, 3);
  g.targets = [escaped('bottle'), escaped('bottle'), escaped('bottle')]; tickArcade(g, .02); assert.equal(g.life, 0); assert.equal(g.result.reason, 'missed');
});
test('rotated bottle geometry stays aligned with hit detection across viewport sizes', () => {
  const b = { kind: 'bottle', born: 0, x: .4, y: .5, vx: .1, vy: 0, gravity: 0, angle: .8, spin: .2 };
  for (const [w, h] of [[1440, 900], [900, 500], [390, 844]]) { const p = targetPosition(b, 1), g = targetGeometry(b, 1, w, h); assert.equal(g.x, p.x * w); assert.equal(hitArcadeTarget(b, 1, p.x, p.y, w, h), true); assert.equal(hitArcadeTarget(b, 1, .9, .9, w, h), false); }
});
test('a protected target may not spawn through an existing bottle path', () => {
  const base = { born: 0, x: .5, y: .5, vx: 0, vy: 0, gravity: 0, angle: 0, spin: 0 };
  assert.equal(targetsHaveSafeSeparation({ ...base, kind: 'dog' }, [{ ...base, kind: 'bottle' }], 0), false);
  assert.equal(targetsHaveSafeSeparation({ ...base, kind: 'dog', x: .1 }, [{ ...base, kind: 'bottle', x: .9 }], 0), true);
});
test('each new mode has an independent best score bound to a stable player profile', () => {
  const r = new PlayerRoster({}, { makeId: () => 'p-test' }), p = r.add('爸爸');
  r.recordChallenge('dodge', p.id, { score: 100, seconds: 20, bestCombo: 8 }); r.recordChallenge('marksman', p.id, { score: 50, seconds: 15, bestCombo: 5 }); r.rename(p.id, '理想爸爸');
  const copy = new PlayerRoster(r.serialize()); assert.equal(copy.get(p.id).challenges.dodge.bestScore, 100); assert.equal(copy.get(p.id).challenges.marksman.bestScore, 50); assert.equal(copy.get(p.id).bestSolo, null);
  const data = r.serialize(); data.players[0].challenges.dodge.bestScore = 999; assert.equal(p.challenges.dodge.bestScore, 100);
  let board = []; for (const [mode, score] of [['dodge', 100], ['marksman', 50], ['dodge', 80], ['dodge', 120]]) board = recordArcadeBest(board, { mode, score, playerId: p.id, name: p.name, seconds: 20 });
  assert.equal(board.length, 2); assert.equal(board.find(e => e.mode === 'dodge').score, 120); assert.equal(board.find(e => e.mode === 'marksman').score, 50);
});
test('a full 90 second marksman session reaches the capped stage and visits all animal types', () => {
  let seed = 8123; const rng = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const g = beginArcade(new MarksmanGame({ random: rng })), animals = new Set(); let maxTargets = 0;
  for (let i = 0; i < 90 * 120; i++) {
    for (const t of g.targets) { if (t.kind !== 'bottle') animals.add(t.kind); else { const p = targetPosition(t, g.time); if (p.x > .06 && p.x < .94 && p.y > .28 && p.y < .87) g.shoot(p.x, p.y); } }
    g.step(1 / 120); maxTargets = Math.max(maxTargets, g.targets.length);
  }
  assert.equal(g.phase, 'playing'); assert.equal(g.life, 3); assert.ok(g.broken > 45); assert.equal(arcadeStage(g.elapsed), 3); assert.deepEqual([...animals].sort(), ['bird', 'dog', 'rabbit']); assert.ok(maxTargets <= 7);
});
