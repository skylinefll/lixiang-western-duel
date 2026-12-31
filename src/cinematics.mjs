import { Renderer } from './renderer.mjs?v=1.11.1';
import { presentation } from './presentation.mjs?v=1.11.1';
import { avatarById } from './catalog.mjs?v=1.11.1';
import { distractionState } from './distractions.mjs?v=1.11.1';
import { renderWildlife } from './wildlife.mjs?v=1.11.1';

const limit = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => 1 - (1 - limit(t, 0, 1)) ** 3;

export class CinematicRenderer extends Renderer {
  draw(engine, now) {
    const c = this.ctx, w = this.width, h = this.height, motion = this.motion;
    const fx = presentation(engine, now, motion), vn = fx.visualNow;
    const wildlife = distractionState(engine, vn);
    this.canvas.dataset.distractionGround = wildlife.ground?.kind || 'none'; this.canvas.dataset.distractionSky = wildlife.birds ? 'birds' : 'none';
    this.canvas.dataset.distractionCrossing = wildlife.ground && wildlife.ground.progress >= .35 && wildlife.ground.progress <= .62 ? wildlife.ground.kind : 'none';
    this.canvas.dataset.presentation = fx.stage;
    this.canvas.dataset.hitStop = String(fx.hitStop);
    this.canvas.dataset.hatFlight = String(fx.reaction && !!engine.result && engine.result.winner >= 0);
    c.save(); c.clearRect(0, 0, w, h);
    if (fx.shake > 0) c.translate(Math.sin(fx.firstAge * .12) * fx.shake, Math.sin(fx.firstAge * .085) * fx.shake * .6);
    c.translate(w / 2, h * .58); c.scale(fx.zoom, fx.zoom); c.translate(-w / 2, -h * .58);
    this.cover(this.images[engine.scene], w, h);
    const ground = c.createLinearGradient(0, h * .45, 0, h); ground.addColorStop(0, '#2c1b2900'); ground.addColorStop(1, '#2c1b2938'); c.fillStyle = ground; c.fillRect(0, 0, w, h);
    if (motion) this.air(engine.scene, vn, w, h);
    renderWildlife(c, this.images, wildlife, w, h, vn, { shadows: true, motion });
    const size = Math.min(h * .48, w * .34, 440), baseY = h * (w < h ? .66 : .79), xs = [w * .245, w * .755];
    const impactProgress = engine.result ? ease((fx.hitAge - 240) / 220) : 0;
    for (let p = 0; p < 2; p++) {
      const prefix = engine.avatars?.[p] || (p ? 'rival' : 'hero'), dir = p ? -1 : 1, x = xs[p];
      const loser = engine.result && engine.result.winner >= 0 && engine.result.winner !== p;
      const winner = engine.result?.winner === p;
      const shotAge = fx.shotAges[p], visualShotAge = fx.hitStop && Number.isFinite(shotAge) ? Math.max(0, fx.visualNow - fx.shotTimes[p]) : shotAge;
      const isShot = Number.isFinite(shotAge);
      let key = 'idle';
      if (fx.waiting && fx.holster > .5) key = 'ready';
      if (isShot) key = visualShotAge < 75 ? 'draw' : 'shot';
      if (fx.reaction && loser) key = 'lose';
      if (fx.reaction && winner && fx.hitAge > 650) key = 'win';
      const img = this.images[`${prefix}-${key}`] || this.images[`${prefix}-idle`];
      const jump = motion && key === 'win' ? -Math.max(0, Math.sin((fx.hitAge - 650) / 440 * Math.PI)) * size * .085 * Math.max(0, 1 - (fx.hitAge - 650) / 1400) : 0;
      const bob = motion && !engine.result ? Math.sin(vn * .0025 + p) * 1.6 : 0;
      const recoil = motion && isShot && visualShotAge > 75 && visualShotAge < 330 ? Math.sin(limit((visualShotAge - 75) / 255, 0, 1) * Math.PI) * size * .042 : 0;
      const knockback = motion && loser ? impactProgress * size * .065 : 0;
      c.fillStyle = '#36231e36'; c.beginPath(); c.ellipse(x - dir * knockback, baseY + 2, size * (loser && fx.reaction ? .27 : .30), size * .04, 0, 0, Math.PI * 2); c.fill();
      c.save(); c.translate(x - dir * knockback, baseY + bob + jump); c.scale(dir, 1);
      c.translate(-recoil, 0);
      if (motion && loser && !fx.reaction && fx.hitAge > 240) c.rotate(Math.sin(impactProgress * Math.PI) * .12);
      if (fx.waiting && fx.holster > 0 && fx.holster < 1 && this.images[`${prefix}-ready`]) {
        c.globalAlpha = 1 - fx.holster; this.sprite(this.images[`${prefix}-idle`], size); c.globalAlpha = fx.holster; this.sprite(this.images[`${prefix}-ready`], size); c.globalAlpha = 1;
      } else this.sprite(img, size);
      // Local muzzle light is held on screen during the impact stop, instead of disappearing in one frame.
      if (isShot && visualShotAge >= 75 && visualShotAge < 300) this.muzzle(size * .51, -size * .40, size, visualShotAge, engine.result?.reason === 'early');
      c.restore();
      if (loser && fx.reaction) {
        this.flyingHat(prefix, x, baseY, size, fx.hitAge, dir, motion);
        const spin = motion ? vn * .004 : 0;
        for (let k = 0; k < 3; k++) { const a = spin + k * Math.PI * 2 / 3; this.star(x + Math.cos(a) * size * .18, baseY - size * .58 + Math.sin(a) * size * .055, size * .027, '#ffe18a', 5); }
        if (fx.hitAge > 1000) this.bubble('帽子飞啦！', x - dir * size * .10, baseY - size * .76, size, false);
      } else if (winner && fx.reaction && fx.hitAge > 1000) this.bubble('稳稳的一枪！', x + dir * size * .13, baseY - size * .94 + jump, size, true);
    }
    if (motion && fx.waiting && fx.closeup < .6) this.tumbleweed(engine, now, w, h);
    if (motion && Number.isFinite(fx.firstAge) && fx.firstAge >= 90 && fx.firstAge < 280 && engine.result?.reason !== 'early') this.trace(engine, fx, xs, baseY, size);
    if (motion && engine.result?.winner >= 0 && fx.hitAge >= 240 && fx.hitAge < 950) {
      const p = engine.result.winner, t = (fx.hitAge - 240) / 1000;
      for (let k = 0; k < 6; k++) { const a = k * 2.399; c.globalAlpha = limit(1 - t * 1.5, 0, 1); this.star(xs[1 - p] + Math.cos(a) * 100 * t, baseY - size * .45 + Math.sin(a) * 60 * t + t * t * 80, 3 + k % 2, '#ffe2a1', 4); } c.globalAlpha = 1;
    }
    renderWildlife(c, this.images, wildlife, w, h, vn, { motion });
    c.restore();
    if (fx.closeup > .01) this.eyeCloseups(engine, now, fx.closeup, w, h);
    if (motion && fx.waiting) {
      const bars = 11 * ease(fx.elapsed / 400); c.fillStyle = '#261a17b8'; c.fillRect(0, 0, w, bars); c.fillRect(0, h - bars, w, bars);
    }
  }
  sprite(img, size) { this.ctx.drawImage(img, -size * 215 / 512, -size * 492 / 512, size, size); }
  eyeCloseups(engine, now, alpha, w, h) {
    const c = this.ctx, small = w / h < 1, panelY = h * .45, panelH = Math.min(h * .21, 166), margin = w * .07, gap = Math.max(12, w * .012), panelW = (w - margin * 2 - gap) / 2;
    c.save(); c.globalAlpha = alpha; c.fillStyle = '#291b18a0'; c.fillRect(0, panelY - 8, w, panelH + 16);
    for (let p = 0; p < 2; p++) {
      const x = margin + p * (panelW + gap);
      c.save(); c.beginPath(); c.moveTo(x + (p ? 18 : 0), panelY); c.lineTo(x + panelW, panelY); c.lineTo(x + panelW - (p ? 0 : 18), panelY + panelH); c.lineTo(x, panelY + panelH); c.closePath(); c.clip();
      const g = c.createLinearGradient(x, panelY, x + panelW, panelY + panelH); g.addColorStop(0, p ? '#405c56' : '#b78650'); g.addColorStop(1, p ? '#243e3c' : '#6b422c'); c.fillStyle = g; c.fillRect(x, panelY, panelW, panelH);
      const id = engine.avatars?.[p] || (p ? 'rival' : 'hero');
      const portrait = this.images[`${id}-eyes`], eye = portrait || this.images[`${id}-ready`], pan = Math.sin(now * .0013) * 4;
      const sourceW = 216, sourceH = sourceW * panelH / panelW;
      const sw = portrait ? eye.width * .94 : sourceW, sh = sw * panelH / panelW, sx = portrait ? eye.width * .03 : 198 + pan, sy = portrait ? eye.height * (avatarById(id).eyesY || .61) - sh / 2 : 308 - sourceH / 2;
      if (p) { c.translate(x + panelW, panelY); c.scale(-1, 1); c.drawImage(eye, sx, Math.max(0, sy), sw, Math.min(sh, eye.height), 0, 0, panelW, panelH); }
      else c.drawImage(eye, sx, Math.max(0, sy), sw, Math.min(sh, eye.height), x, panelY, panelW, panelH);
      c.restore();
      c.strokeStyle = '#f3d493'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + (p ? 18 : 0), panelY); c.lineTo(x + panelW, panelY); c.stroke();
      c.fillStyle = '#fff1ce'; c.font = `${small ? 9 : 11}px Western, sans-serif`; c.textAlign = p ? 'right' : 'left'; c.fillText(avatarById(id).name, p ? x + panelW - 12 : x + 12, panelY + panelH - 11);
    }
    c.fillStyle = '#f5d6a0'; c.font = `italic bold ${small ? 16 : 25}px Georgia`; c.textAlign = 'center'; c.fillText('VS', w / 2, panelY + panelH * .58); c.restore();
  }
  muzzle(x, y, size, age, early) {
    const c = this.ctx, f = 1 - limit((age - 75) / 225, 0, 1), r = size * (.12 + .075 * f);
    c.save(); c.translate(x, y); if (early) c.rotate(.7);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.9); g.addColorStop(0, '#ffe5a5b0'); g.addColorStop(.4, '#f9ba5660'); g.addColorStop(1, '#f9ba5600'); c.fillStyle = g; c.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    c.globalAlpha = f; this.star(r * .1, 0, r, '#f5ac46', 7); this.star(r * .1, 0, r * .72, '#ffe5a1', 6); this.star(r * .1, 0, r * .35, '#fff8dd', 5);
    c.lineWidth = size * .008; c.strokeStyle = '#fff2c0';
    for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(r * 1.2, k * r * .6); c.lineTo(r * (1.8 + k % 2 * .25), k * r); c.stroke(); }
    c.restore();
  }
  trace(engine, fx, xs, baseY, size) {
    const c = this.ctx, p = engine.result?.winner >= 0 ? engine.result.winner : fx.shotTimes[0] !== null ? 0 : 1;
    const from = xs[p] + (p ? -1 : 1) * size * .51, to = xs[1 - p], y = baseY - size * .43;
    const t = fx.hitStop ? .38 : limit((fx.firstAge - 90) / 160, 0, 1), x = from + (to - from) * t;
    c.save(); c.globalAlpha = .7 * (1 - t); c.strokeStyle = '#ffe0a1'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x - (p ? -1 : 1) * Math.min(90, Math.abs(to - from) * .12), y + 2); c.stroke(); c.restore();
  }
  flyingHat(prefix, x, baseY, size, hitAge, dir, motion) {
    const c = this.ctx, img = this.images[`${prefix}-hat`]; if (!img) return;
    const t = Math.max(0, (hitAge - 360) / 1000), travel = Math.min(t, 1.65);
    const hatX = motion ? x - dir * size * (.03 + travel * .42) : x - dir * size * .43;
    const hatY = motion ? baseY - size * .81 - size * .70 * travel + size * .39 * travel * travel : baseY - size * .14;
    c.save(); c.translate(hatX, hatY); c.rotate(motion ? -dir * travel * 3.7 : -.4);
    const ww = size * .72, hh = ww * img.height / img.width; c.drawImage(img, -ww / 2, -hh / 2, ww, hh); c.restore();
  }
  bubble(text, x, y, size, win) {
    const c = this.ctx, font = limit(size * .040, 10, 18); c.save(); c.font = `${font}px Western, sans-serif`; const bw = c.measureText(text).width + 24, bh = font + 18;
    c.fillStyle = win ? '#fff2d8ee' : '#f0e1d2ee'; c.strokeStyle = win ? '#c18c48' : '#a08c7b'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(x - bw / 2, y - bh / 2, bw, bh, 9); c.fill(); c.stroke();
    c.fillStyle = '#704b31'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 1); c.restore();
  }
  tumbleweed(engine, now, w, h) {
    const c = this.ctx, r = limit(h * .048, 19, 38), age = Math.max(0, now - (engine.readyEnd || now) + 180);
    const progress = age / 2600, x = -r * 2 + (w + r * 4) * progress; if (x > w + r * 2) return;
    const y = h * .862 + Math.sin(age * .012) * r * .13;
    c.save(); c.fillStyle = '#49301c32'; c.beginPath(); c.ellipse(x, y + r * .9, r * .9, r * .16, 0, 0, Math.PI * 2); c.fill(); c.translate(x, y); c.rotate(age * .0055);
    c.strokeStyle = '#70421be0'; c.lineWidth = Math.max(1.4, r * .045);
    for (let k = 0; k < 9; k++) { c.rotate(.71); c.beginPath(); c.ellipse(r * .03, 0, r * (.84 + k % 3 * .06), r * (.35 + k % 4 * .09), 0, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(-r * .9, 0); c.quadraticCurveTo(0, r * .7, r, -.1 * r); c.stroke(); }
    c.lineWidth = Math.max(1.1, r * .032);
    for (let k = 0; k < 13; k++) {
      const a = k * 2.399, x1 = Math.cos(a) * r * .88, y1 = Math.sin(a) * r * .88;
      const x2 = Math.cos(a + 2.15) * r * .79, y2 = Math.sin(a + 2.15) * r * .79;
      c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(Math.sin(k * 1.7) * r * .22, Math.cos(k * 2.2) * r * .23, x2, y2); c.stroke();
      c.beginPath(); c.moveTo(x1 * .4, y1 * .4); c.lineTo(x1 * .4 + Math.cos(a + .9) * r * .24, y1 * .4 + Math.sin(a + .9) * r * .24); c.stroke();
    }
    c.strokeStyle = '#deac62d0'; c.lineWidth = 1; c.beginPath(); c.arc(-r * .08, -r * .06, r * .86, Math.PI, Math.PI * 1.8); c.stroke(); c.restore();
  }
  air(scene, now, w, h) {
    const c = this.ctx; c.save();
    for (let j = 0; j < 13; j++) { const x = ((now * (.012 + j % 4 * .003) + j * 137) % (w + 40)) - 20, y = h * .23 + ((j * 71.4) % (h * .61)) + Math.sin(now * .0008 + j) * 10; c.fillStyle = `rgba(255,231,179,${.10 + j % 4 * .035})`; c.beginPath(); c.arc(x, y, .8 + j % 3 * .4, 0, Math.PI * 2); c.fill(); }
    if (scene === 'station') for (let j = 0; j < 8; j++) { const t = (now / 5300 + j / 8) % 1; c.fillStyle = `rgba(239,221,209,${(1 - t) * .18})`; c.beginPath(); c.ellipse(w * (.85 - t * .18), h * (.27 - t * .20), 15 + t * 80, 10 + t * 43, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
}
