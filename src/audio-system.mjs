import { Sound } from './audio.mjs?v=1.11.1';
import { assetURL, cacheMediaURL } from './resources.mjs?v=1.11.1';
import { MUSIC_TRACKS } from './duel.mjs?v=1.11.1';
export const SFX_NAMES = ['eyes', 'holster', 'draw', 'shot-a', 'shot-b', 'impact', 'cue', 'fake', 'win', 'lose', 'tie', 'whoosh', 'glass', 'dry', 'bottle-toss'];
export const DEFAULT_MUSIC_VOLUME = .58;
export const musicVolumeFromSave = options => Number.isFinite(options?.musicVolume) ? options.musicMixVersion !== 2 && options.musicVolume === .76 ? DEFAULT_MUSIC_VOLUME : Math.max(0, Math.min(1, options.musicVolume)) : DEFAULT_MUSIC_VOLUME;
export function musicForContext(context, scene = 'town') {
  if (context === 'menu') return { id: 'sunday-saddlebags', file: 'assets/music/sunday-saddlebags.mp3', title: 'Sunday Saddlebags' };
  if (context === 'duel') return { id: 'waiting-on-the-hammer', file: 'assets/music/waiting-on-the-hammer.mp3', title: 'Waiting on the Hammer' };
  const id = MUSIC_TRACKS[scene] || 'frontier'; return { id: `cartoon-${id}`, file: `assets/music/cartoon-${id}.mp3`, title: '卡通西部配乐' };
}
export const musicDuckForPhase = phase => phase === 'ready' ? .62 : phase === 'waiting' ? .80 : phase === 'signal' ? .22 : ['roundEnd', 'matchEnd'].includes(phase) ? .74 : 1;

export class AudioSystem extends Sound {
  constructor({ preload = true } = {}) {
    super(); this.musicVolume = DEFAULT_MUSIC_VOLUME; this.sfxVolume = .82; this.unlocked = false; this.scene = 'home'; this.musicContext = 'menu'; this.active = true;
    this.channels = [new Audio(), new Audio()]; this.current = 0; this.track = ''; this.fade = null; this.lastTick = 0; this.duck = 1; this.noiseBuffers = new Map();
    this.buffers = new Map(); this.sampleBytes = new Map(); this.voices = new Set(); this.lastShot = 0; this.duckUntil = 0; this.previewTimers = []; this.sampleErrors = [];
    for (const [i, a] of this.channels.entries()) { a.loop = true; a.preload = 'none'; a.hidden = true; a.dataset.musicChannel = String(i); a.volume = 0; document.body.append(a); }
    this.ambient.hidden = true; this.ambient.dataset.audioBus = 'ambience'; document.body.append(this.ambient);
    this.sampleLoads = new Map(); this.mediaLoads = new Map(); this.preloadedMedia = new Map();
    this.prepared = preload ? Promise.all(SFX_NAMES.map(name => this.prepareSample(name).catch(() => { this.sampleErrors.push(name); }))) : Promise.resolve();
  }
  async fetchAudioFile(path) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
    try { const r = await fetch(assetURL(path), { signal: controller.signal }); if (!r.ok) throw new Error(`Audio HTTP ${r.status}`); return await r.arrayBuffer(); }
    finally { clearTimeout(timer); }
  }
  prepareSample(name) {
    if (this.sampleLoads.has(name)) return this.sampleLoads.get(name);
    const loading = (async () => {
      const bytes = this.sampleBytes.get(name) || await this.fetchAudioFile(`assets/sfx/${name}.wav`); this.sampleBytes.set(name, bytes);
      const AudioContextType = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (AudioContextType && !this.ctx) this.ctx = new AudioContextType();
      if (this.ctx && !this.buffers.has(name)) this.buffers.set(name, await this.ctx.decodeAudioData(bytes.slice(0)));
    })().catch(error => { this.sampleLoads.delete(name); throw error; });
    this.sampleLoads.set(name, loading); return loading;
  }
  preloadMedia(path) {
    if (this.mediaLoads.has(path)) return this.mediaLoads.get(path);
    const loading = (async () => {
      const bytes = await this.fetchAudioFile(path), type = path.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
      if (!bytes.byteLength) throw new Error(`Empty audio: ${path}`);
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const media = path === 'assets/wind.wav' ? this.ambient : new Audio();
      try {
        await new Promise((resolve, reject) => {
          const finish = error => { clearTimeout(timer); media.removeEventListener('loadeddata', ready); media.removeEventListener('canplay', ready); media.removeEventListener('error', failed); error ? reject(error) : resolve(); };
          const ready = () => { if (media.readyState >= 2) finish(); };
          const failed = () => finish(new Error(`Audio cannot play: ${path}`));
          const timer = setTimeout(() => finish(new Error(`Audio preparation timeout: ${path}`)), 30000);
          media.addEventListener('loadeddata', ready); media.addEventListener('canplay', ready); media.addEventListener('error', failed);
          media.preload = 'auto'; media.src = url; media.load(); ready();
        });
        cacheMediaURL(path, url); this.preloadedMedia.set(path, media);
      } catch (error) { media.removeAttribute('src'); media.load(); URL.revokeObjectURL(url); throw error; }
    })().catch(error => { this.mediaLoads.delete(path); throw error; });
    this.mediaLoads.set(path, loading); return loading;
  }
  unlock() {
    super.unlock(); this.unlocked = true; this.active = true;
    if (this.ctx && !this.sfxBus) {
      this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = .80;
      const limit = this.ctx.createDynamicsCompressor(); limit.threshold.value = -5; limit.knee.value = 5; limit.ratio.value = 8; limit.attack.value = .002; limit.release.value = .12;
      this.sfxBus.connect(limit); limit.connect(this.ctx.destination);
    }
    if (this.ctx && !this.decoding) this.decoding = this.prepared.then(() => Promise.all([...this.sampleBytes].filter(([name]) => !this.buffers.has(name)).map(async ([name, b]) => { try { this.buffers.set(name, await this.ctx.decodeAudioData(b.slice(0))); } catch { this.sampleErrors.push(name); } })));
    if (!this.track) this.setScene(this.scene);
    if (!this.muted && this.musicVolume > 0) this.channels[this.current].play().catch(() => {});
  }
  setLevels(music, sfx) { this.musicVolume = Math.max(0, Math.min(1, Number(music))); this.sfxVolume = Math.max(0, Math.min(1, Number(sfx))); }
  setMuted(muted) { super.setMuted(muted); for (const a of this.channels || []) a.muted = muted; if (!muted && this.unlocked) this.channels[this.current].play().catch(() => {}); }
  setScene(scene) {
    this.scene = scene;
    this.setContext(this.musicContext, scene);
  }
  setContext(context, scene = this.scene) {
    this.musicContext = ['menu', 'duel', 'arcade'].includes(context) ? context : 'menu'; this.scene = scene;
    const next = musicForContext(this.musicContext, scene);
    if (!this.unlocked || next.id === this.track) return;
    const old = this.current; this.current = this.track ? 1 - this.current : this.current;
    const channel = this.channels[this.current]; channel.src = assetURL(next.file); channel.volume = 0; channel.muted = this.muted; channel.dataset.musicTrack = next.id; channel.play().catch(() => {});
    this.fade = { from: old === this.current ? null : old, to: this.current, at: performance.now() }; this.track = next.id;
  }
  update(now, phase = 'home') {
    const dt = Math.min(.1, Math.max(0, (now - (this.lastTick || now)) / 1000)); this.lastTick = now;
    const targetDuck = Math.min(musicDuckForPhase(phase), now < this.duckUntil ? .24 : 1);
    this.duck += (targetDuck - this.duck) * Math.min(1, dt * (targetDuck < this.duck ? 16 : 3));
    const bus = this.musicVolume ** 2 * .92 * this.duck;
    if (this.fade) {
      const t = Math.max(0, Math.min(1, (now - this.fade.at) / 700));
      this.channels[this.fade.to].volume = Math.min(1, bus * Math.sin(t * Math.PI / 2));
      if (this.fade.from !== null) this.channels[this.fade.from].volume = Math.min(1, bus * Math.cos(t * Math.PI / 2));
      if (t >= 1) { if (this.fade.from !== null) this.channels[this.fade.from].pause(); this.fade = null; }
    } else this.channels[this.current].volume = Math.min(1, bus);
    this.ambient.volume = this.sfxVolume ** 2 * .20;
    const a = this.channels[this.current]; a.dataset.mixVolume = a.volume.toFixed(3); document.body.dataset.sfxReady = String(this.buffers.size); document.body.dataset.musicContext = this.musicContext;
  }
  tone(freq, duration, gain = .07, type = 'sine', end = freq) { super.tone(freq, duration, gain * this.sfxVolume ** 2, type, end); }
  noise(seconds, gain, cutoff, pitch = 1) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const key = `${seconds}`;
    if (!this.noiseBuffers.has(key)) {
      const n = Math.round(this.ctx.sampleRate * seconds), b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.min(1, i / 24) * Math.exp(-i / n * 6);
      this.noiseBuffers.set(key, b);
    }
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); n.buffer = this.noiseBuffers.get(key); n.playbackRate.value = pitch; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = gain * this.sfxVolume ** 2; n.connect(f); f.connect(g); g.connect(this.ctx.destination); n.start();
  }
  play(kind) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    if (['eyes', 'shot', 'impact', 'cue'].includes(kind)) this.duckUntil = performance.now() + (kind === 'eyes' ? 440 : 340);
    const sample = kind === 'shot' ? `shot-${(this.lastShot = 1 - this.lastShot) ? 'a' : 'b'}` : kind;
    if (this.buffers.has(sample) && this.sfxBus) {
      while (this.voices.size >= 8) { const oldest = this.voices.values().next().value; try { oldest.stop(); } catch {} this.voices.delete(oldest); }
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buffers.get(sample); s.playbackRate.value = ['eyes', 'cue'].includes(kind) ? 1 : .98 + Math.random() * .04;
      const level = kind === 'eyes' ? .72 : kind === 'impact' ? .74 : kind === 'cue' ? .70 : .88;
      g.gain.value = this.sfxVolume ** 2 * level; s.connect(g); g.connect(this.sfxBus); this.voices.add(s); s.onended = () => { this.voices.delete(s); s.disconnect(); g.disconnect(); }; s.start();
      document.body.dataset.lastSfx = kind; document.body.dataset.sfxSource = 'sample'; document.body.dataset.sfxSerial = String((Number(document.body.dataset.sfxSerial) || 0) + 1);
      return true;
    }
    document.body.dataset.lastSfx = kind; document.body.dataset.sfxSource = 'synthesis';
    const variance = .97 + Math.random() * .06;
    if (kind === 'shot') { this.tone(190 * variance, .17, .17, 'triangle', 52); this.noise(.16, .26, 2400, variance); }
    else if (kind === 'eyes') { this.noise(.25, .10, 2100); this.tone(390, .42, .12, 'triangle', 125); }
    else if (kind === 'holster') { this.noise(.21, .09, 1400); this.tone(760, .07, .025, 'triangle', 520); }
    else if (kind === 'impact') { this.noise(.18, .14, 1300); this.tone(260, .29, .12, 'triangle', 85); }
    else if (kind === 'draw') { this.noise(.12, .08, 1800); this.tone(320 * variance, .11, .034, 'triangle', 145); }
    else if (kind === 'ready') { this.noise(.10, .06, 900); this.tone(120, .12, .055, 'triangle', 60); }
    else if (kind === 'wind') this.noise(.65, .05, 1000);
    else if (kind === 'whoosh') this.noise(.24, .13, 3200);
    else if (kind === 'glass') { this.noise(.14, .08, 6200); this.tone(2441, .20, .05, 'sine', 2111); }
    else if (kind === 'dry') this.noise(.06, .07, 950);
    else if (kind === 'bottle-toss') this.noise(.16, .05, 2100);
    else if (kind === 'cue') { this.tone(980, .29, .12, 'sine', 920); this.tone(1470, .16, .026, 'sine', 1380); }
    else if (kind === 'fake') { this.tone(380, .13, .055, 'triangle', 230); this.noise(.06, .035, 1500); }
    else if (kind === 'win') { this.tone(710, .62, .09, 'sine', 990); this.tone(1420, .25, .025, 'sine', 1500); }
    else if (kind === 'lose') { this.tone(320, .44, .07, 'triangle', 135); this.noise(.16, .035, 650); }
    else this.tone(480 * variance, .045, .045, 'triangle', 640);
    return true;
  }
  preview() {
    this.cancelPreview(); this.unlock();
    for (const [delay, kind] of [[100, 'eyes'], [1250, 'holster'], [2350, 'cue'], [2520, 'draw'], [2595, 'shot'], [2705, 'impact'], [3300, 'win']]) this.previewTimers.push(setTimeout(() => { if (!this.muted && !document.hidden) this.play(kind); }, delay));
  }
  async audition(kind) { this.unlock(); await this.decoding; if (this.muted || document.hidden) return; this.cancelPreview(); if (kind === 'sequence') this.preview(); else this.play(kind); }
  cancelPreview() { for (const t of this.previewTimers) clearTimeout(t); this.previewTimers = []; }
  get statusText() { return this.muted ? '当前已静音' : !this.unlocked ? '点击后启动声音' : this.channels[this.current].error ? '音乐加载失败，请刷新重试' : this.channels[this.current].paused ? '音乐已暂停，点击试听即可播放' : `正在播放 ${musicForContext(this.musicContext, this.scene).title} · ${this.buffers.size === SFX_NAMES.length ? '音效已就绪' : '音效准备中'}`; }
  stop() { this.cancelPreview(); super.stop(); this.active = false; for (const a of this.channels) a.pause(); for (const s of this.voices) { try { s.stop(); } catch {} } this.voices.clear(); }
}
