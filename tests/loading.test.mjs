import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAssetQueue, AssetLoadError, needsLandscape, requestLandscape } from '../src/loading.mjs';
import { AudioSystem } from '../src/audio-system.mjs';

test('loading progress reaches 100 only after the final full load or decode operation settles', async () => {
  let finishLast; const last = new Promise(resolve => finishLast = resolve), progress = []; let ready = false;
  const loading = loadAssetQueue([{ id: 'image', load: async () => {} }, { id: 'music', load: () => last }], { onProgress: value => progress.push(value.completed) }).then(() => ready = true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ready, false); assert.equal(progress.at(-1), 1);
  finishLast(); await loading; assert.equal(ready, true); assert.equal(progress.at(-1), 2);
});
test('failed resources block entry and retry keeps completed resources without fetching them again', async () => {
  let successLoads = 0, failedLoads = 0; const completed = new Set();
  const tasks = [{ id: 'hero', load: async () => { successLoads++; } }, { id: 'shot', load: async () => { if (++failedLoads === 1) throw new Error('offline'); } }];
  await assert.rejects(loadAssetQueue(tasks, { completed }), error => error instanceof AssetLoadError && error.failed[0].id === 'shot');
  assert.deepEqual([...completed], ['hero']);
  await loadAssetQueue(tasks, { completed }); assert.equal(completed.size, 2); assert.equal(successLoads, 1); assert.equal(failedLoads, 2);
});
test('resource queue deduplicates files and bounds simultaneous requests', async () => {
  let active = 0, peak = 0, loads = 0;
  const tasks = Array.from({ length: 12 }, (_, i) => ({ id: String(i % 8), load: async () => { active++; peak = Math.max(peak, active); loads++; await new Promise(resolve => setImmediate(resolve)); active--; } }));
  await loadAssetQueue(tasks, { concurrency: 3 }); assert.equal(loads, 8); assert.equal(peak, 3);
});
test('portrait and square windows stay blocked and unsupported landscape locks fail gracefully', async () => {
  assert.equal(needsLandscape(390, 844), true); assert.equal(needsLandscape(720, 720), true); assert.equal(needsLandscape(844, 390), false);
  let full = 0, locks = 0;
  const doc = { documentElement: { requestFullscreen: async () => { full++; } } };
  assert.equal(await requestLandscape({ document: doc, screen: { orientation: { lock: async type => { locks++; assert.equal(type, 'landscape'); throw new Error('unsupported'); } } }, fullscreen: true }), false);
  assert.equal(full, 1); assert.equal(locks, 1);
  assert.equal(await requestLandscape({ document: doc, screen: { orientation: { lock: async () => {} } } }), true);
});
test('audio media preparation waits for the entire response body and reuses the downloaded media', async () => {
  const originals = { Audio: globalThis.Audio, document: globalThis.document, fetch: globalThis.fetch };
  const media = [];
  class BootAudioStub extends EventTarget { constructor() { super(); this.dataset = {}; this.readyState = 0; media.push(this); } load() {} }
  let finishBytes, calls = 0; const bytes = new Promise(resolve => finishBytes = resolve);
  globalThis.Audio = BootAudioStub; globalThis.document = { body: { append() {} } };
  globalThis.fetch = async () => { calls++; return { ok: true, arrayBuffer: () => bytes }; };
  try {
    const audio = new AudioSystem({ preload: false }); let ready = false;
    const loading = audio.preloadMedia('assets/music/sunday-saddlebags.mp3').then(() => ready = true);
    await new Promise(resolve => setImmediate(resolve)); assert.equal(ready, false);
    finishBytes(new ArrayBuffer(16)); await new Promise(resolve => setImmediate(resolve));
    assert.equal(ready, false, 'Complete bytes alone do not prove that the browser can decode the audio');
    const music = media.at(-1); music.readyState = 2; music.dispatchEvent(new Event('loadeddata'));
    await loading; await audio.preloadMedia('assets/music/sunday-saddlebags.mp3');
    assert.equal(ready, true); assert.equal(calls, 1);
  } finally { for (const [key, value] of Object.entries(originals)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } }
});

test('unplayable media blocks completion and a retry can prepare a fresh playable media element', async () => {
  const originals = { Audio: globalThis.Audio, document: globalThis.document, fetch: globalThis.fetch };
  let broken = true, calls = 0;
  class FailableAudio extends EventTarget {
    constructor() { super(); this.dataset = {}; this.readyState = 0; }
    removeAttribute() { this.src = ''; }
    load() { if (!this.src) return; queueMicrotask(() => { this.readyState = broken ? 0 : 2; this.dispatchEvent(new Event(broken ? 'error' : 'loadeddata')); }); }
  }
  globalThis.Audio = FailableAudio; globalThis.document = { body: { append() {} } };
  globalThis.fetch = async () => { calls++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) }; };
  try {
    const audio = new AudioSystem({ preload: false });
    await assert.rejects(audio.preloadMedia('assets/music/waiting-on-the-hammer.mp3'), /cannot play/);
    assert.equal(audio.preloadedMedia.size, 0);
    broken = false; await audio.preloadMedia('assets/music/waiting-on-the-hammer.mp3');
    assert.equal(audio.preloadedMedia.size, 1); assert.equal(calls, 2);
  } finally { for (const [key, value] of Object.entries(originals)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } }
});
