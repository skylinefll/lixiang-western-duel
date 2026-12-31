import { assetURL } from './resources.mjs?v=1.11.1';
// Original non-musical toy pops, chimes and short air noise. No music recordings.
export class Sound {
  constructor() { this.muted = false; this.ctx = null; this.ambient = new Audio(); this.ambient.preload = 'none'; this.ambient.src = assetURL('assets/wind.wav'); this.ambient.loop = true; this.ambient.volume = 0.2; }
  unlock() {
    try { this.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); this.ctx.resume().catch(() => {}); } catch {}
  }
  setMuted(muted) { this.muted = muted; this.ambient.muted = muted; }
  wind(play) { if (play && !this.muted) this.ambient.play().catch(() => {}); else this.ambient.pause(); }
  stop() { this.ambient.pause(); if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {}); }
  tone(freq, duration, gain = 0.07, type = 'sine', end = freq) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + duration + 0.02);
  }
  play(kind) {
    if (kind === 'shot') {
      this.tone(180, .12, .11, 'triangle', 55);
      if (!this.muted && this.ctx?.state === 'running') {
        const count = Math.floor(this.ctx.sampleRate * .075), b = this.ctx.createBuffer(1, count, this.ctx.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < count; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / count * 7);
        const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); n.buffer = b; f.type = 'lowpass'; f.frequency.value = 2100; g.gain.value = .17; n.connect(f); f.connect(g); g.connect(this.ctx.destination); n.start();
      }
    } else if (kind === 'draw') this.tone(240, .065, .025, 'triangle', 110);
    else if (kind === 'cue') this.tone(960, .24, .075, 'sine', 720);
    else if (kind === 'fake') this.tone(390, .12, .04, 'triangle', 220);
    else if (kind === 'win') this.tone(680, .6, .065, 'sine', 940);
    else if (kind === 'lose') this.tone(320, .4, .06, 'triangle', 160);
    else this.tone(440, .055, .035, 'triangle', 580);
  }
}
