import { DODGE_RULESET, dodgeDifficulty, planDodgeWave, acceptDodgeWave, findDodgeRoute, peakDodgeProjectiles } from './dodge-director.mjs?v=1.11.1';
export const ARCADE_MODES = {
  dodge: { name: '子弹时刻', en: 'BULLET BALLET', intro: '左右滑动，躲开迎面飞来的子弹', rule: '3颗勇气星 · 擦弹加分 · 坚持越久越难' },
  marksman: { name: '神枪手', en: 'BOTTLE BONANZA', intro: '点碎飞来的瓶子，保护每一只小动物', rule: '漏瓶扣星 · 打空断连击 · 误打动物立即结束' },
};
export const arcadeClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const arcadeStage = seconds => seconds < 15 ? 0 : seconds < 35 ? 1 : seconds < 60 ? 2 : 3;
const arcadeStages = ['热身时刻', '渐入佳境', '高手过招', '西部传说'];
export const arcadeStageName = seconds => arcadeStages[arcadeStage(seconds)];
export function targetPosition(target, time) {
  const t = Math.max(0, time - target.born);
  return { x: target.x + target.vx * t, y: target.y + target.vy * t + .5 * target.gravity * t * t, angle: target.kind === 'bottle' ? target.angle + target.spin * t : 0 };
}
export function targetGeometry(target, time, width = 1280, height = 720) {
  const pos = targetPosition(target, time), animal = target.kind !== 'bottle';
  const size = Math.min(height * (animal ? .145 : .175), width * (animal ? .18 : .19), animal ? 114 : 132);
  const h = Math.max(Math.min(height * .19, 64), size), ratio = target.kind === 'bottle' ? .50 : target.kind === 'dog' ? 512 / 288 : target.kind === 'bird' ? 256 / 192 : 1;
  return { x: pos.x * width, y: pos.y * height, w: h * ratio, h, angle: pos.angle };
}
export function hitArcadeTarget(target, time, x, y, width = 1280, height = 720) {
  const g = targetGeometry(target, time, width, height), dx = x * width - g.x, dy = y * height - g.y;
  const lx = dx * Math.cos(g.angle) + dy * Math.sin(g.angle), ly = -dx * Math.sin(g.angle) + dy * Math.cos(g.angle);
  if (target.kind === 'bottle') {
    const bodyWidth = ly < -g.h * .22 ? g.w * .25 : g.w * .48;
    return Math.abs(ly) <= g.h * .48 + 6 && Math.abs(lx) <= bodyWidth + 7;
  }
  return (lx / (g.w * .37)) ** 2 + ((ly - g.h * .07) / (g.h * .34)) ** 2 <= 1;
}
class ArcadeClock {
  constructor() { this.phase = 'idle'; this.time = 0; this.elapsed = 0; this.life = 3; this.score = 0; this.events = []; this.resumeLeft = 0; this.countdown = 2.4; this.result = null; this.accumulator = 0; }
  start() { if (this.phase !== 'idle') return false; this.phase = 'countdown'; this.events.push({ kind: 'ready' }); return true; }
  pause() { if (['countdown', 'playing'].includes(this.phase)) { this.beforePause = this.phase; this.phase = 'paused'; return true; } return false; }
  resume() { if (this.phase !== 'paused') return false; this.phase = this.beforePause; this.resumeLeft = 1.6; return true; }
  drainEvents() { return this.events.splice(0); }
  step(dt) {
    if (!['countdown', 'playing'].includes(this.phase)) return;
    let left = arcadeClamp(Number(dt) || 0, 0, .25);
    // A fixed step prevents fast projectiles from tunnelling through the arrival plane.
    while (left > .000001 && this.phase !== 'ended') { const d = Math.min(left, 1 / 120); left -= d;
      if (this.resumeLeft > 0) { this.resumeLeft = Math.max(0, this.resumeLeft - d); continue; }
      if (this.phase === 'countdown') { this.countdown -= d; if (this.countdown <= 0) { this.phase = 'playing'; this.events.push({ kind: 'go' }); } continue; }
      this.elapsed += d; this.advance(d);
    }
  }
  finish(reason) {
    if (this.result) return this.result;
    this.phase = 'ended'; this.result = Object.freeze({ mode: this.kind, ...(this.ruleset ? { ruleset: this.ruleset, waves: this.waveCount } : {}), reason, score: this.score, seconds: Math.round(this.elapsed * 10) / 10, dodged: this.dodged || 0, nearMisses: this.nearMisses || 0, broken: this.broken || 0, shots: this.shots || 0, bestCombo: this.bestCombo || 0, accuracy: this.shots ? Math.round((this.broken || 0) / this.shots * 100) : 0 });
    this.events.push({ kind: 'end', reason }); return this.result;
  }
}
export function makeDodgeWave(seconds, playerX, random = Math.random, context = {}) { return planDodgeWave(seconds, playerX, random, context); }
export class DodgeGame extends ArcadeClock {
  constructor({ random = Math.random, motion = true } = {}) { super(); this.kind = 'dodge'; this.ruleset = DODGE_RULESET; this.waveCount = 0; this.trackedShots = 0; this.cancelledShots = 0; this.random = random; this.motion = motion; this.x = .5; this.axis = 0; this.lean = 0; this.bullets = []; this.nextWave = .55; this.serial = 0; this.dodged = 0; this.nearMisses = 0; this.combo = 0; this.bestCombo = 0; this.invulnerableUntil = 0; this.slowLeft = 0; this.hitAt = -100; this.width = 1280; this.height = 720; }
  get radius() { return arcadeClamp(this.height / this.width * .054, .026, .043); }
  setViewport(width, height) { this.width = width; this.height = height; }
  movePointer(delta, dt = 1 / 60) {
    if (this.phase !== 'playing' || this.resumeLeft > 0) return false;
    const before = this.x, max = 2.2 * arcadeClamp(dt, .008, .10);
    this.x = arcadeClamp(this.x + arcadeClamp(delta, -max, max), .10, .90); this.lean = arcadeClamp((this.x - before) * 24, -.7, .7); return true;
  }
  advance(dt) {
    const slow = this.motion && this.slowLeft > 0; this.slowLeft = Math.max(0, this.slowLeft - dt);
    const simDt = dt * (slow ? .24 : 1); this.time += simDt;
    this.x = arcadeClamp(this.x + this.axis * 1.05 * dt, .10, .90); this.lean += (this.axis * .55 - this.lean) * Math.min(1, dt * 12);
    if (this.time >= this.nextWave) {
      const wave = acceptDodgeWave(this.elapsed, this.x, this.random, { now: this.time, waveIndex: this.waveCount, previousGap: this.wave?.safeX, bullets: this.bullets });
      if (wave) {
        this.wave = wave; this.waveCount++;
        for (const shot of wave.shots) this.bullets.push({ ...shot, id: ++this.serial, waveId: this.waveCount, pattern: wave.pattern, born: this.time, sourceX: .5, launched: false, resolved: false });
        this.nextWave = this.time + wave.interval; this.events.push({ kind: 'warning', stage: wave.stage, pattern: wave.pattern, label: wave.label, wave: this.waveCount });
      } else this.nextWave = this.time + .09;
    }
    // Each point shot acquires a fresh position before its own warning; flight is immutable.
    for (const b of this.bullets) if (!b.locked && !b.cancelled && this.time >= b.lockAt) {
      let accepted = false;
      for (const delay of [0, .08, .16, .26, .38]) {
        const next = { ...b, targetX: this.x, locked: true, fireAt: this.time + dodgeDifficulty(this.elapsed).warning + delay };
        const combined = this.bullets.map(v => v === b ? next : v);
        if (peakDodgeProjectiles(combined, this.time) <= dodgeDifficulty(this.elapsed).maxActive && findDodgeRoute(combined, { now: this.time, x: this.x })) { Object.assign(b, next); this.trackedShots++; accepted = true; break; }
      }
      if (!accepted) { b.cancelled = true; this.cancelledShots++; }
    }
    let launched = false;
    for (const b of this.bullets) {
      if (b.cancelled || !b.locked && b.lockAt !== undefined) continue;
      if (!b.launched && this.time >= b.fireAt) { b.launched = true; launched = true; }
      if (b.resolved || this.time < b.fireAt + b.duration) continue;
      b.resolved = true; const distance = Math.abs(this.x - b.targetX), hit = distance < this.radius + .012;
      b.outcome = hit ? 'hit' : 'miss';
      if (hit && this.time >= this.invulnerableUntil) { this.life--; this.combo = 0; this.hitAt = this.time; this.invulnerableUntil = this.time + .38; this.events.push({ kind: 'hurt', x: this.x, y: .80 }); if (this.life === 0) { this.finish('hit'); break; } }
      else if (!hit) { this.dodged++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo); const near = distance < this.radius + .070;
        this.score += 10 + (near ? 15 : 0) + Math.min(15, Math.floor(this.combo / 5) * 3);
        if (near) { this.nearMisses++; if (!this.slowLeft) this.slowLeft = .14; this.events.push({ kind: 'near', x: this.x, y: .72 }); } else this.events.push({ kind: 'dodge', x: b.targetX, y: .80 });
      }
    }
    if (launched) this.events.push({ kind: 'launch' });
    this.bullets = this.bullets.filter(b => !b.cancelled && this.time < b.fireAt + b.duration + .36);
  }
}
function newFlyingTarget(kind, time, index, stage, random) {
  const bird = kind === 'bird', animal = kind !== 'bottle'; let x, y, vx, vy, gravity;
  const side = index === 0 ? 2 : Math.floor(random() * 4), speed = .29 + stage * .035;
  if (side === 0 || side === 1 || bird) { const left = bird ? random() < .5 : side === 0; x = left ? -.10 : 1.10; y = bird ? .38 + random() * .12 : .48 + random() * .20; vx = (left ? 1 : -1) * speed; vy = bird ? -.06 : -.18 - random() * .07; gravity = bird ? .04 : .23; }
  else if (side === 2 || animal) { x = index === 0 ? .46 + random() * .08 : .18 + random() * .64; y = 1.10; vx = (random() - .5) * .25; vy = -.86 - random() * .13; gravity = .59; }
  else { x = .20 + random() * .60; y = .30; vx = (random() - .5) * .35; vy = .18; gravity = .31; }
  return { id: index + 1, kind, variant: index % 3, born: time, x, y, vx, vy, gravity, angle: (random() - .5) * .7, spin: (random() - .5) * (1.0 + stage * .2), entered: false, fromLeft: vx > 0 };
}
export function targetsHaveSafeSeparation(candidate, existing, time, width = 1280, height = 720) {
  for (const other of existing) {
    if (candidate.kind === 'bottle' && other.kind === 'bottle') continue;
    for (let t = 0; t <= 1.8; t += .15) {
      const a = targetGeometry(candidate, time + t, width, height), b = targetGeometry(other, time + t, width, height);
      if ((a.x - b.x) ** 2 / ((a.w + b.w) * .62) ** 2 + (a.y - b.y) ** 2 / ((a.h + b.h) * .62) ** 2 < 1) return false;
    }
  }
  return true;
}
export class MarksmanGame extends ArcadeClock {
  constructor({ random = Math.random } = {}) { super(); this.kind = 'marksman'; this.random = random; this.targets = []; this.nextBottle = .45; this.nextAnimal = 7.5; this.serial = 0; this.animalSerial = 0; this.shots = 0; this.broken = 0; this.combo = 0; this.bestCombo = 0; this.lastShot = -10; this.width = 1280; this.height = 720; this.aim = { x: .5, y: .5 }; this.misses = 0; }
  setViewport(width, height) { this.width = width; this.height = height; }
  spawn(kind) {
    if (this.targets.length >= 7) return null;
    for (let attempt = 0; attempt < 14; attempt++) {
      const t = newFlyingTarget(kind, this.time, this.serial, arcadeStage(this.elapsed), this.random);
      if (!targetsHaveSafeSeparation(t, this.targets, this.time, this.width, this.height)) continue;
      this.serial++; t.id = this.serial; this.targets.push(t); this.events.push({ kind: kind === 'bottle' ? 'toss' : 'animal', animal: kind, x: .5, y: .23 }); return t;
    }
    return null;
  }
  advance(dt) {
    this.time += dt; const stage = arcadeStage(this.elapsed);
    if (this.time >= this.nextBottle) { this.spawn('bottle'); this.nextBottle = this.time + [1.34, 1.02, .78, .64][stage] + this.random() * .18; }
    if (this.time >= this.nextAnimal) { const kinds = ['bird', 'rabbit', 'dog']; const t = this.spawn(kinds[this.animalSerial % 3]); if (t) this.animalSerial++; this.nextAnimal = this.time + (t ? [4.7, 3.8, 3.1, 2.5][stage] : .65); }
    for (const t of [...this.targets]) {
      const p = targetPosition(t, this.time); if (p.x >= 0 && p.x <= 1 && p.y >= .23 && p.y <= .90) t.entered = true;
      if ((t.entered && (p.x < -.17 || p.x > 1.17 || p.y > 1.14)) || this.time - t.born > 7) {
        this.targets.splice(this.targets.indexOf(t), 1);
        if (t.kind === 'bottle') { this.life--; this.misses++; this.combo = 0; this.events.push({ kind: 'missed-bottle', x: arcadeClamp(p.x, .12, .88), y: .82 }); if (!this.life) { this.finish('missed'); return; } }
      }
    }
  }
  shoot(x, y) {
    if (this.phase !== 'playing' || this.resumeLeft > 0 || this.time - this.lastShot < .16) return null;
    this.aim = { x, y }; this.lastShot = this.time; this.shots++; this.events.push({ kind: 'shot', x, y });
    // The frontmost visible silhouette receives the shot, never a hidden object behind it.
    const target = [...this.targets].reverse().find(t => { const p = targetPosition(t, this.time); return p.y >= .22 && p.y <= 1.0 && hitArcadeTarget(t, this.time, x, y, this.width, this.height); });
    if (!target) { this.combo = 0; this.events.push({ kind: 'empty', x, y }); return { kind: 'empty' }; }
    if (target.kind !== 'bottle') { this.life = 0; this.events.push({ kind: 'protected', animal: target.kind, x, y }); this.finish('animal'); return { kind: 'animal', target }; }
    this.targets.splice(this.targets.indexOf(target), 1); this.broken++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
    const points = 10 * Math.min(5, 1 + Math.floor((this.combo - 1) / 5)); this.score += points;
    this.events.push({ kind: 'break', x, y, points, combo: this.combo, variant: target.variant, angle: targetPosition(target, this.time).angle }); return { kind: 'bottle', target, points };
  }
}
export function recordArcadeBest(board = [], entry) {
  if (!ARCADE_MODES[entry.mode] || !/^p-[a-zA-Z0-9-]{1,96}$/.test(entry.playerId) || !Number.isFinite(entry.score) || entry.score <= 0) return board;
  const ruleset = entry.mode === 'dodge' ? ['dodge-barrage-v2', DODGE_RULESET].includes(entry.ruleset) ? entry.ruleset : 'dodge-v1' : null;
  const safe = { ...(ruleset ? { ruleset } : {}), playerId: entry.playerId, name: String(entry.name || '').slice(0, 12), avatar: entry.avatar, mode: entry.mode, score: Math.floor(entry.score), seconds: Math.max(0, Number(entry.seconds) || 0), bestCombo: Math.max(0, Math.floor(entry.bestCombo || 0)), accuracy: arcadeClamp(Number(entry.accuracy) || 0, 0, 100), date: Number(entry.date) || Date.now() };
  const old = board.find(v => v.playerId === safe.playerId && v.mode === safe.mode && (safe.mode !== 'dodge' || (v.ruleset || 'dodge-v1') === ruleset));
  if (old && (old.score > safe.score || old.score === safe.score && old.seconds >= safe.seconds)) return board;
  return [...board.filter(v => v.playerId !== safe.playerId || v.mode !== safe.mode || safe.mode === 'dodge' && (v.ruleset || 'dodge-v1') !== ruleset), safe].sort((a, b) => b.score - a.score || b.seconds - a.seconds || a.date - b.date).slice(0, 100);
}
