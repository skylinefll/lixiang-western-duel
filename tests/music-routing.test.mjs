import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioSystem, DEFAULT_MUSIC_VOLUME, musicForContext, musicVolumeFromSave } from '../src/audio-system.mjs';

test('menus use Sunday Saddlebags, duels use Waiting on the Hammer, solo play retains scene music', () => {
  for (const scene of ['home', 'town', 'saloon', 'station', 'canyon', 'ranch', 'mine']) {
    assert.equal(musicForContext('menu', scene).file, 'assets/music/sunday-saddlebags.mp3');
    assert.equal(musicForContext('duel', scene).file, 'assets/music/waiting-on-the-hammer.mp3');
    assert.match(musicForContext('arcade', scene).file, /assets\/music\/cartoon-(frontier|mesa|moon)\.mp3/);
  }
});

test('lighter default migrates once while custom volume and mute-level zero remain intact', () => {
  assert.equal(musicVolumeFromSave(), DEFAULT_MUSIC_VOLUME);
  assert.equal(musicVolumeFromSave({ musicVolume: .76 }), DEFAULT_MUSIC_VOLUME);
  assert.equal(musicVolumeFromSave({ musicVolume: .76, musicMixVersion: 2 }), .76);
  for (const value of [0, .25, .42, 1]) assert.equal(musicVolumeFromSave({ musicVolume: value }), value);
});

test('audio channels crossfade by game context, keep duel music continuous across scenes, and honor pause/mute', async () => {
  const originals = { Audio: globalThis.Audio, document: globalThis.document, fetch: globalThis.fetch };
  class MusicAudioStub {
    constructor(src = '') { this.src = src; this.dataset = {}; this.paused = true; this.volume = 0; this.muted = false; this.starts = 0; }
    play() { this.paused = false; this.starts++; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  globalThis.Audio = MusicAudioStub; globalThis.document = { body: { append() {}, dataset: {} } };
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
  try {
    const audio = new AudioSystem(); await audio.prepared; audio.unlocked = true; audio.setLevels(DEFAULT_MUSIC_VOLUME, .82);
    audio.setContext('menu'); const menu = audio.current; assert.equal(audio.channels[menu].src, musicForContext('menu').file);
    audio.update(performance.now() + 800, 'home'); assert.ok(audio.channels[menu].volume > 0 && audio.channels[menu].volume < .32);
    audio.setContext('duel', 'saloon'); const duel = audio.current; assert.notEqual(duel, menu); const starts = audio.channels[duel].starts;
    audio.setScene('mine'); assert.equal(audio.current, duel); assert.equal(audio.channels[duel].starts, starts);
    audio.update(performance.now() + 900, 'waiting'); assert.equal(audio.channels[menu].paused, true); assert.equal(audio.channels[duel].paused, false);
    audio.setMuted(true); assert.ok(audio.channels.every(a => a.muted)); audio.stop(); assert.ok(audio.channels.every(a => a.paused));
    audio.setMuted(false); assert.equal(audio.channels[duel].paused, false);
    audio.setContext('menu', 'home'); assert.equal(audio.track, 'sunday-saddlebags');
    audio.setContext('arcade', 'mine'); assert.equal(audio.track, 'cartoon-moon'); audio.stop();
  } finally { for (const [name, value] of Object.entries(originals)) { if (value === undefined) delete globalThis[name]; else globalThis[name] = value; } }
});
