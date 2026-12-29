import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerRoster } from '../src/players.mjs';
import { recordBest } from '../src/catalog.mjs';
import { Duel } from '../src/duel.mjs';
import { makeDistractionPlan, distractionState } from '../src/distractions.mjs';

const testRoster = () => { let id = 0; return new PlayerRoster({}, { makeId: () => `p-test-${++id}` }); };
test('player creation requires a name and rejects equivalent duplicate names', () => {
  const r = testRoster(); assert.throws(() => r.add('   '));
  const p = r.add('  Cowboy  ', 'violet'); assert.equal(p.name, 'Cowboy'); assert.equal(r.current.id, p.id);
  assert.throws(() => r.add('ＣＯＷＢＯＹ')); assert.throws(() => r.add('cowboy'));
  assert.equal(r.players.length, 1); assert.equal(p.avatar, 'violet');
});
test('two players can use the same avatar but cannot occupy both duel slots', () => {
  const r = testRoster(), a = r.add('爸爸', 'hero'), b = r.add('小明', 'hero');
  assert.equal(r.chooseDuo(0, a.id), true); assert.equal(r.chooseDuo(1, a.id), false); assert.equal(r.duoReady, false);
  assert.equal(r.chooseDuo(1, b.id), true); assert.equal(r.duoReady, true); assert.deepEqual(r.getIds('duo'), [a.id, b.id]);
});
test('solo and duel records stay with their profiles across rename and restore', () => {
  const r = testRoster(), a = r.add('爸爸'), b = r.add('小明'); r.chooseDuo(0, a.id); r.chooseDuo(1, b.id);
  r.recordRound('solo', [a.id, null], { reason: 'shot', times: [280, 620], winner: 0 });
  r.recordMatch('solo', [a.id, null], 0, [2, 0]);
  r.recordRound('duo', [a.id, b.id], { reason: 'shot', times: [320, 250], winner: 1 });
  r.recordMatch('duo', [a.id, b.id], 1, [0, 2], 1234);
  r.rename(a.id, '理想爸爸', 'scarlet'); const restored = new PlayerRoster(r.serialize());
  assert.equal(restored.get(a.id).name, '理想爸爸'); assert.equal(restored.get(a.id).bestSolo, 280); assert.equal(restored.get(a.id).soloWins, 1);
  assert.equal(restored.get(a.id).duelLosses, 1); assert.equal(restored.get(b.id).duelWins, 1); assert.equal(restored.get(b.id).bestSolo, null);
  assert.equal(restored.get(b.id).bestDuo, 250); assert.equal(restored.history[0].winner, b.id); assert.equal(restored.duoReady, true);
  const copy = restored.serialize(); copy.players[0].duelWins = 999; assert.equal(restored.get(a.id).duelWins, 0);
});
test('early fire and implausible scores never become personal bests', () => {
  const r = testRoster(), a = r.add('玩家');
  for (const result of [{ reason: 'early', times: [100, null], winner: 1 }, { reason: 'shot', times: [30, 400], winner: 0 }]) r.recordRound('solo', [a.id, null], result);
  assert.equal(a.bestSolo, null);
});
test('restoration rejects unsafe profile IDs and duplicate duel slots', () => {
  const r = new PlayerRoster({ players: [{ id: 'p-good', name: '甲' }, { id: 'p-"bad', name: '乙' }], duoIds: ['p-good', 'p-good'] });
  assert.equal(r.players.length, 1); assert.equal(r.duoReady, false); assert.equal(r.duoIds[1], null);
});
test('renaming retains the same ranking identity while preserving legacy scores', () => {
  let board = recordBest([], { name: '甲', time: 300, difficulty: 'easy' });
  board = recordBest(board, { playerId: 'p-1', name: '甲', time: 280 });
  board = recordBest(board, { playerId: 'p-1', name: '新名字', time: 260 });
  assert.equal(board.length, 2); assert.equal(board[0].playerId, 'p-1'); assert.equal(board[0].time, 260); assert.equal(board[1].playerId, undefined);
});
test('ground and sky distractions appear during every scene waiting phase without changing cue timing', () => {
  for (const scene of ['town', 'saloon', 'station', 'canyon', 'ranch', 'mine']) for (let round = 1; round <= 4; round++) {
    const e = new Duel({ scene, mode: 'duo', random: () => .5 }); e.round = round - 1; e.start(100);
    const deadline = e.fireAt; e.distractions = makeDistractionPlan(e.round, () => .5);
    assert.equal(distractionState(e, 100).ground, null);
    e.update(e.readyEnd + 1700); const s = distractionState(e, e.readyEnd + 1700);
    assert.equal(e.phase, 'waiting'); assert.equal(s.ground.kind, round % 2 ? 'dog' : 'rabbit'); assert.equal(s.birds.count, 4); assert.equal(s.feathers.length, 2);
    assert.equal(e.fireAt, deadline); assert.deepEqual(e.score, [0, 0]);
    assert.equal(distractionState(e, e.readyEnd + 10000).ground, null);
  }
});
test('an animal crossing does not authorize a shot', () => {
  const e = new Duel({ mode: 'duo', random: () => .5 }); e.start(0); e.distractions = makeDistractionPlan(1, () => .5);
  const now = e.readyEnd + 1700; e.update(now); assert.ok(distractionState(e, now).ground); e.fire(0, now);
  assert.equal(e.result.reason, 'early'); assert.equal(e.result.winner, 1);
});
