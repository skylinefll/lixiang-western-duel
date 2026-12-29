import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { AVATARS, FRAME_NAMES } from '../src/catalog.mjs';
import { PlayerRoster } from '../src/players.mjs';

const newcomers = ['sheep', 'panda', 'tiger', 'fox', 'cactus'];
test('every new costume has all duel states, a rear view and its own eye portrait in the release manifest', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
  for (const id of newcomers) {
    const avatar = AVATARS.find(a => a.id === id); assert.ok(avatar?.eyes);
    for (const pose of [...FRAME_NAMES, 'back', 'eyes']) {
      const file = `assets/${id}-${pose}.webp`;
      assert.ok(manifest.assets.some(a => a.file === file), file);
      assert.ok((await stat(new URL('../' + file, import.meta.url))).size > 1000, file);
    }
  }
});
test('new costumes retain identity through selecting, renaming and reloading players without disturbing old avatars', () => {
  const roster = new PlayerRoster();
  for (const avatar of AVATARS) roster.add('玩家' + avatar.id, avatar.id);
  const restored = new PlayerRoster(roster.serialize());
  assert.deepEqual(restored.players.map(p => p.avatar), AVATARS.map(a => a.id));
  const sheep = restored.players.find(p => p.avatar === 'sheep');
  restored.rename(sheep.id, '小羊警长', 'cactus');
  assert.equal(new PlayerRoster(restored.serialize()).get(sheep.id).avatar, 'cactus');
});
