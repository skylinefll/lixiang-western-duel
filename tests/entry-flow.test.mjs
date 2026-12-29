import test from 'node:test';
import assert from 'node:assert/strict';
import { SOLO_ACTIVITIES, worldEntryRoute, worldPlayersReady } from '../src/entry-flow.mjs';
import { PlayerRoster } from '../src/players.mjs';
test('a first solo entry creates a character before choosing one of the two solo modes', () => {
  const roster = new PlayerRoster({}, { makeId: () => 'p-first' });
  assert.deepEqual(worldEntryRoute('solo', roster), { mode: 'solo', next: 'players', afterPlayers: 'solo-menu' });
  assert.equal(worldPlayersReady('solo', roster, { soloId: null }), false);
  const p = roster.add('理想牛仔'); assert.equal(worldPlayersReady('solo', roster, { soloId: p.id }), true);
  assert.equal(worldEntryRoute('solo', roster).next, 'solo-menu'); assert.deepEqual(SOLO_ACTIVITIES, ['dodge', 'marksman']);
});
test('duo entry always selects two distinct characters then routes directly to western duel', () => {
  let id = 0; const roster = new PlayerRoster({}, { makeId: () => `p-duo-${++id}` });
  assert.deepEqual(worldEntryRoute('duo', roster), { mode: 'duo', activity: 'duel', next: 'players', afterPlayers: 'duel' });
  const a = roster.add('爸爸'), draft = { duoIds: [a.id, null] }; assert.equal(worldPlayersReady('duo', roster, draft), false);
  draft.duoIds[1] = a.id; assert.equal(worldPlayersReady('duo', roster, draft), false);
  draft.duoIds[1] = 'p-missing'; assert.equal(worldPlayersReady('duo', roster, draft), false);
  draft.duoIds[1] = roster.add('小小').id; assert.equal(worldPlayersReady('duo', roster, draft), true);
  roster.duoIds = [...draft.duoIds]; const copy = new PlayerRoster(roster.serialize()); assert.equal(worldPlayersReady('duo', copy, { duoIds: copy.duoIds }), true);
  assert.equal(worldEntryRoute('duo', copy).next, 'players');
});
