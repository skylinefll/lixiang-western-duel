import test from 'node:test';
import assert from 'node:assert/strict';
import { DODGE_RULESET, DODGE_PATTERNS, DODGE_ROUTE_SPEED, dodgeDifficulty, planDodgeWave, acceptDodgeWave, findDodgeRoute, peakDodgeProjectiles, isCurrentArcadeRecord } from '../src/dodge-director.mjs';
import { DodgeGame, recordArcadeBest } from '../src/arcade-rules.mjs';
import { PlayerRoster } from '../src/players.mjs';
import { simulateDodge, seededDodgeRandom } from '../scripts/simulate-dodge.mjs';
const advanceDodge = (g, seconds) => { for (let i = 0; i < Math.round(seconds * 120); i++) g.step(1 / 120); };
const hazard = (targetX, at) => ({ targetX, fireAt: at - .5, duration: .5 });

test('dodge escalation uses 8/18/32/52 thresholds and finishes accelerating at 90 seconds', () => {
  const times = [0, 7.99, 8, 17.99, 18, 31.99, 32, 51.99, 52, 90, 9000];
  assert.deepEqual(times.map(t => dodgeDifficulty(t).stage), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4]);
  assert.deepEqual([0, 8, 18, 32, 52].map(t => { const d = dodgeDifficulty(t); return [d.minCount, d.maxCount, d.maxActive]; }), [[1, 2, 3], [2, 4, 6], [4, 5, 9], [5, 7, 13], [6, 9, 16]]);
  assert.ok(dodgeDifficulty(90).interval < dodgeDifficulty(52).interval);
  assert.deepEqual(dodgeDifficulty(90), dodgeDifficulty(9000));
});

test('all four patterns generate straight shots, varied targets and distinguishable fast/slow timing', () => {
  for (const [i, pattern] of Object.keys(DODGE_PATTERNS).entries()) {
    const w = planDodgeWave(80, .5, seededDodgeRandom(99), { pattern, count: 7, waveIndex: i, now: 20 });
    assert.equal(w.pattern, pattern); assert.ok(w.shots.length >= 5 && w.shots.length <= 7); assert.ok(findDodgeRoute(w.shots, { now: 20, x: .5 }));
    assert.ok(w.shots.every(b => b.targetX >= .1 && b.targetX <= .9 && b.fireAt - b.lockAt >= w.warning - 1e-9));
    if (pattern === 'tap') { assert.equal(w.shots[0].targetX, .5); assert.equal(w.shots[1].locked, false); assert.ok(w.shots[1].lockAt > 20); }
    if (pattern === 'sweep') assert.equal(new Set(w.targets).size, w.targets.length);
    if (pattern === 'wall') assert.ok(w.targets.every(x => Math.abs(x - w.safeX) > .105));
    if (pattern === 'layers') { const slow = w.shots.find(b => b.speedClass === 'slow'), fast = w.shots.find(b => b.speedClass === 'fast'); assert.ok(fast.fireAt > slow.fireAt); assert.ok(fast.duration < slow.duration); assert.ok(fast.fireAt + fast.duration > slow.fireAt + slow.duration); }
  }
});

test('cross-wave route rejects two individually safe walls whose gaps cannot be reached in sequence', () => {
  const a = Array.from({ length: 8 }, (_, i) => hazard(.2 + i * .1, 1));
  const b = Array.from({ length: 8 }, (_, i) => hazard(.1 + i * .1, 1.08));
  assert.ok(findDodgeRoute(a)); assert.ok(findDodgeRoute(b)); assert.equal(findDodgeRoute([...a, ...b]), null);
  assert.equal(findDodgeRoute([hazard(.5, .05)], { x: .5, reaction: .16 }), null);
});

test('accepted route checkpoints respect reaction time, movement speed, bounds and every impact', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const random = seededDodgeRandom(seed), x = .1 + random() * .8;
    const wave = acceptDodgeWave(100, x, random, { now: 10, waveIndex: seed }); assert.ok(wave);
    let previous = { at: 10, x };
    for (const point of wave.route.checkpoints) {
      assert.ok(point.x >= .1 && point.x <= .9);
      assert.ok(Math.abs(point.x - previous.x) <= DODGE_ROUTE_SPEED * Math.max(0, point.at - Math.max(previous.at, wave.route.reactionUntil)) + 1e-7);
      for (const b of wave.shots) if (Math.abs(b.fireAt + b.duration - point.at) < .000001) assert.ok(Math.abs(point.x - b.targetX) >= .067 - 1e-7);
      previous = point;
    }
    assert.ok(peakDodgeProjectiles(wave.shots, 10) <= 16);
  }
});

test('tracking acquires a fresh position before warning and never homes after firing', () => {
  const g = new DodgeGame({ random: () => .5, motion: false }); g.phase = 'playing'; g.elapsed = 12; g.nextWave = 0; g.step(1 / 120);
  const shot = g.bullets.find(b => !b.locked); assert.ok(shot); g.x = .72;
  while (!shot.locked && !shot.cancelled) g.step(1 / 120);
  assert.equal(shot.cancelled, undefined); assert.equal(shot.targetX, .72); assert.ok(shot.fireAt - g.time >= .43 - .000001);
  const endpoint = shot.targetX; g.x = .2; while (g.time < shot.fireAt + .1) g.step(1 / 120); assert.equal(shot.targetX, endpoint);
  assert.ok(g.trackedShots > 0);
});

test('pause and resume countdown freeze queued target acquisitions, warnings and wave creation', () => {
  const g = new DodgeGame({ random: () => .5 }); g.phase = 'playing'; g.elapsed = 12; g.nextWave = 0; g.step(1 / 120);
  assert.ok(g.bullets.some(b => !b.locked)); const snapshot = JSON.stringify({ bullets: g.bullets, time: g.time, elapsed: g.elapsed, waves: g.waveCount });
  g.pause(); advanceDodge(g, 4); g.resume(); advanceDodge(g, 1.5);
  assert.equal(JSON.stringify({ bullets: g.bullets, time: g.time, elapsed: g.elapsed, waves: g.waveCount }), snapshot);
  advanceDodge(g, .5); assert.ok(g.trackedShots > 0);
});

test('seeded 140-second route simulations reach nine-shot waves and 16 flying bullets without unavoidable hits', () => {
  for (const seed of [1, 2, 3, 7, 19, 99, 8123, 314159]) {
    const m = simulateDodge(seed, { dt: seed % 2 ? 1 / 60 : 1 / 30, motion: seed % 3 !== 0, viewport: seed % 2 ? [900, 500] : [390, 844] });
    assert.equal(m.life, 3, JSON.stringify(m)); assert.equal(m.noRoute, 0); assert.equal(m.capViolations, 0); assert.ok(m.maxQueue <= 39);
    assert.equal(m.maxWave, 9); assert.equal(m.maxLive, 16); assert.equal(m.patterns.length, 4); assert.ok(m.tracked > 100); assert.ok(m.waves > 150);
    assert.ok(m.stages[0].maxLive >= 1 && m.stages[0].maxLive <= 3); assert.ok(m.stages[1].maxLive >= 5 && m.stages[1].maxLive <= 6); assert.deepEqual(m.stages.slice(2).map(s => s.maxLive), [9, 13, 16]);
  }
});

test('standing still or making only one early move cannot survive by camping at an edge', () => {
  for (const strategy of ['stationary', 'one-flick']) { const m = simulateDodge(19, { strategy, seconds: 35 }); assert.equal(m.life, 0); assert.ok(m.elapsed < 25); }
});

test('old profile scores migrate once and new/old ranking bests stay separate through save and rename', () => {
  const oldStats = { plays: 8, bestScore: 900, bestSeconds: 70, bestCombo: 50 };
  const roster = new PlayerRoster({ players: [{ id: 'p-old', name: '老牛仔', challenges: { dodge: oldStats, marksman: { plays: 3, bestScore: 140 } } }] });
  assert.deepEqual(roster.current.challenges.dodge.legacy, oldStats); assert.equal(roster.current.challenges.dodge.bestScore, 0);
  roster.recordChallenge('dodge', 'p-old', { score: 120, seconds: 13, bestCombo: 7 }); roster.rename('p-old', '新牛仔');
  const copy = new PlayerRoster(roster.serialize()); assert.equal(copy.current.challenges.dodge.ruleset, DODGE_RULESET); assert.equal(copy.current.challenges.dodge.bestScore, 120); assert.deepEqual(copy.current.challenges.dodge.legacy, oldStats); assert.equal(copy.current.challenges.marksman.bestScore, 140);
  let board = [{ playerId: 'p-old', mode: 'dodge', score: 900, seconds: 70 }];
  for (const score of [120, 90, 150]) board = recordArcadeBest(board, { playerId: 'p-old', mode: 'dodge', ruleset: DODGE_RULESET, score, seconds: 15 });
  assert.equal(board.length, 2); assert.equal(board.find(e => isCurrentArcadeRecord(e, 'dodge')).score, 150); assert.equal(board.find(e => !isCurrentArcadeRecord(e, 'dodge')).score, 900);
  const g = new DodgeGame(); g.phase = 'playing'; const result = g.finish('quit'); assert.equal(result.ruleset, DODGE_RULESET); assert.equal(result.waves, 0);
});

test('second difficulty upgrade preserves both generations of profile and ranking history', () => {
  const roster = new PlayerRoster({ players: [{ id: 'p-two', name: '老朋友', challenges: { dodge: { ruleset: 'dodge-barrage-v2', plays: 4, bestScore: 1200, bestSeconds: 85, bestCombo: 60, legacy: { plays: 5, bestScore: 400, bestSeconds: 40, bestCombo: 18 } } } }] });
  assert.deepEqual(roster.current.challenges.dodge.legacy, { plays: 9, bestScore: 1200, bestSeconds: 85, bestCombo: 60 });
  assert.equal(roster.current.challenges.dodge.bestScore, 0);
  assert.deepEqual(new PlayerRoster(roster.serialize()).current.challenges.dodge, roster.current.challenges.dodge);
  let board = [{ playerId: 'p-two', mode: 'dodge', score: 400, seconds: 40 }];
  board = recordArcadeBest(board, { playerId: 'p-two', mode: 'dodge', ruleset: 'dodge-barrage-v2', score: 1200, seconds: 85 });
  board = recordArcadeBest(board, { playerId: 'p-two', mode: 'dodge', ruleset: DODGE_RULESET, score: 200, seconds: 18 });
  assert.equal(board.length, 3); assert.equal(board.find(e => e.ruleset === 'dodge-barrage-v2').score, 1200); assert.equal(board.find(e => isCurrentArcadeRecord(e, 'dodge')).score, 200);
});
