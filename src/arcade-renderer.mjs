import { Renderer } from './renderer.mjs?v=1.11.1';
import { targetGeometry, targetPosition, arcadeClamp } from './arcade-rules.mjs?v=1.11.1';
import { dodgeProjectionLayout, incomingBulletProjection } from './projectiles.mjs?v=1.11.1';
export class ArcadeRenderer extends Renderer {
  constructor(canvas, images) { super(canvas, images); this.effects = []; this.lastDebug = -1; }
  feedback(events, game) { for (const e of events) if (['break', 'hurt', 'near', 'empty', 'protected', 'missed-bottle'].includes(e.kind)) this.effects.push({ ...e, at: game.time }); this.effects = this.effects.slice(-22); }
  drawArcade(game, { scene, avatar }, now) {
    const c = this.ctx, w = this.width, h = this.height;
    game.setViewport(w, h); c.save(); c.clearRect(0, 0, w, h); this.cover(this.images[scene], w, h);
    const wash = c.createLinearGradient(0, 0, 0, h); wash.addColorStop(0, '#30231f55'); wash.addColorStop(.40, '#30231f05'); wash.addColorStop(1, '#30231f66'); c.fillStyle = wash; c.fillRect(0, 0, w, h);
    if (game.kind === 'dodge') this.dodge(game, avatar, w, h); else this.marksman(game, w, h);
    this.effects = this.effects.filter(e => game.time - e.at < 1.1);
    for (const e of this.effects) this.effect(e, game.time - e.at, w, h);
    c.restore();
    this.canvas.dataset.mode = game.kind; this.canvas.dataset.phase = game.phase;
    this.canvas.dataset.playerX = String(Math.round((game.x || .5) * 1000));
    if (Math.floor(now / 50) !== this.lastDebug) {
      this.lastDebug = Math.floor(now / 50);
      this.canvas.dataset.visibleTargets = JSON.stringify((game.targets || []).filter(t => { const p = targetPosition(t, game.time); return p.x > 0 && p.x < 1 && p.y > .23 && p.y < .90; }).map(t => { const g = targetGeometry(t, game.time, w, h); return { kind: t.kind, x: Math.round(g.x), y: Math.round(g.y), w: Math.round(g.w), h: Math.round(g.h) }; }));
      this.canvas.dataset.projectiles = String(game.bullets?.filter(b => b.launched && !b.resolved).length || 0);
      if (game.kind === 'dodge') { this.canvas.dataset.pattern = game.wave?.pattern || 'tap'; this.canvas.dataset.wave = String(game.waveCount || 0); this.canvas.dataset.ruleset = game.ruleset || ''; }
    }
  }
  spriteAt(img, x, floor, size, lean = 0, alpha = 1) {
    if (!img) return; const c = this.ctx; c.save(); c.globalAlpha = alpha; c.translate(x, floor); c.rotate(lean); c.drawImage(img, -size / 2, -size * 492 / 512, size, size); c.restore();
  }
  dodge(game, avatar, w, h) {
    const c = this.ctx, floor = h * .86, size = Math.min(h * .32, w * .34, 250), enemySize = Math.min(h * .20, w * .19, 146);
    const foe = avatar === 'rival' ? 'scarlet' : 'rival';
    const bullets = game.bullets.filter(b => !b.cancelled && b.locked !== false).sort((a, b) => a.fireAt - b.fireAt);
    const firing = bullets.some(b => game.time >= b.fireAt && game.time < b.fireAt + .28);
    const drawing = bullets.some(b => game.time >= b.fireAt - .08 && game.time < b.fireAt);
    const layout = dodgeProjectionLayout(w, h);
    c.fillStyle = '#39271f33'; c.beginPath(); c.ellipse(w * .5, h * .61, enemySize * .31, enemySize * .038, 0, 0, Math.PI * 2); c.fill();
    this.spriteAt(this.images[`${foe}-${firing ? 'shot' : drawing ? 'draw' : 'ready'}`], w * .5, h * .61, enemySize);
    const groups = new Map();
    for (const b of bullets) if (!b.resolved) { const key = `${b.waveId || 0}-${b.speedClass || 'normal'}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(b); }
    let bandRow = 0;
    for (const group of groups.values()) {
      const warning = group.some(b => game.time < b.fireAt), fast = group[0].speedClass === 'fast', r = game.radius + .012;
      const ranges = group.map(b => [Math.max(.07, b.targetX - r), Math.min(.93, b.targetX + r)]).sort((a, b) => a[0] - b[0]), bands = [];
      for (const range of ranges) { const last = bands.at(-1); if (last && range[0] <= last[1] + .008) last[1] = Math.max(last[1], range[1]); else bands.push([...range]); }
      c.save(); c.lineWidth = 1.2; c.strokeStyle = fast ? '#ffd0aadd' : '#fff0bdd0'; c.fillStyle = warning ? fast ? '#ee985bba' : '#eabb67b0' : fast ? '#da824b99' : '#dbad6290';
      const by = floor + 9 + bandRow++ * 6, bh = 4;
      for (const [lo, hi] of bands) { c.beginPath(); c.roundRect(lo * w, by, (hi - lo) * w, bh, 2); c.fill(); c.stroke(); }
      c.restore();
    }
    // Foot circle is the horizontal hit zone; hats and scarf do not add collision area.
    const hitAge = game.time - game.hitAt, hurt = hitAge < .6;
    c.save(); c.translate(game.x * w, floor); c.fillStyle = '#2d201a50'; c.beginPath(); c.ellipse(0, 4, size * .31, size * .055, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = hurt ? '#ffad8c' : '#fff0b6'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 5, game.radius * w, Math.max(5, h * .012), 0, 0, Math.PI * 2); c.stroke(); c.restore();
    this.spriteAt(this.images[`${avatar}-${hurt ? 'lose' : 'back'}`], game.x * w, floor, size, this.motion ? game.lean * .14 : 0, hurt && this.motion ? .75 + Math.sin(hitAge * 22) * .15 : 1);
    let depth = 'none';
    const freshShot = bullets.find(b => game.time >= b.fireAt && game.time - b.fireAt < .09);
    if (freshShot) this.star(layout.muzzleX, layout.muzzleY, 10 * (1 - (game.time - freshShot.fireAt) / .10), '#ffe7a6', 6);
    for (const b of bullets) {
      const shot = incomingBulletProjection(b, game.time, w, h); if (!shot) continue;
      const { x, y, radius, alpha, tailX, tailY, p } = shot, age = game.time - b.fireAt;
      if (p <= 1) depth = p >= .80 ? 'near' : p >= .4 ? 'mid' : 'far';
      c.save(); c.globalAlpha = alpha;
      if (this.motion) {
        const wake = c.createLinearGradient(tailX, tailY, x, y); wake.addColorStop(0, '#ffe9b000'); wake.addColorStop(1, '#fff0c7a0');
        c.strokeStyle = wake; c.lineWidth = Math.max(1, radius * .12); c.lineCap = 'round'; c.beginPath(); c.moveTo(tailX, tailY); c.lineTo(x, y); c.stroke();
      }
      const glow = c.createRadialGradient(x, y, radius * .65, x, y, radius * 1.7); glow.addColorStop(0, '#ffc36b38'); glow.addColorStop(1, '#ffc36b00');
      c.fillStyle = glow; c.fillRect(x - radius * 1.7, y - radius * 1.7, radius * 3.4, radius * 3.4);
      const bullet = this.images['bullet-front']; if (bullet) c.drawImage(bullet, x - radius, y - radius, radius * 2, radius * 2);
      if (b.speedClass === 'fast' || b.speedClass === 'slow') { c.strokeStyle = b.speedClass === 'fast' ? '#ffad79cc' : '#ffe8b2bb'; c.lineWidth = Math.max(1, radius * .075); c.beginPath(); c.arc(x, y, radius * .92, 0, Math.PI * 2); c.stroke(); }
      c.restore();
    }
    this.canvas.dataset.projectileFacing = 'front'; this.canvas.dataset.projectileDepth = depth;
    if (this.motion && game.slowLeft > 0) { c.strokeStyle = '#f9e3a655'; c.lineWidth = 2; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, cx = game.x * w, cy = floor - size * .45; c.beginPath(); c.moveTo(cx + Math.cos(a) * size * .7, cy + Math.sin(a) * size * .7); c.lineTo(cx + Math.cos(a) * size * .9, cy + Math.sin(a) * size * .9); c.stroke(); } }
  }
  marksman(game, w, h) {
    const c = this.ctx;
    if (game.phase === 'idle') for (let i = 0; i < 3; i++) {
      const size = Math.min(h * .29, w * .20, 180), img = this.images[`bottle-${i}`]; if (!img) continue;
      c.save(); c.translate(w * (.17 + .33 * i), h * (.64 + i % 2 * .07)); c.rotate((i - 1) * .27); c.globalAlpha = .9; c.drawImage(img, -size * .25, -size / 2, size * .5, size); c.restore();
    }
    for (const target of game.targets) {
      const g = targetGeometry(target, game.time, w, h), age = game.time - target.born, animal = target.kind !== 'bottle';
      const frame = target.kind === 'bird' ? [0, 1, 2, 1][Math.floor(age * 9) % 4] : Math.floor(age * 10) % 4;
      const img = animal ? this.images[`${target.kind}-${this.motion ? frame : 0}`] : this.images[`bottle-${target.variant}`];
      c.save(); c.translate(g.x, g.y); c.rotate(g.angle); if (animal && !target.fromLeft) c.scale(-1, 1);
      c.shadowColor = '#2b1e19aa'; c.shadowBlur = animal ? 4 : 8; c.shadowOffsetY = 3;
      if (img) c.drawImage(img, -g.w / 2, -g.h / 2, g.w, g.h); c.restore();
      if (animal && g.x > 0 && g.x < w && g.y > h * .22) {
        c.save(); c.font = `${Math.max(10, Math.min(13, w * .014))}px 'Microsoft YaHei',sans-serif`; c.textAlign = 'center'; const text = '保护我', tw = c.measureText(text).width + 16;
        c.fillStyle = '#fff0c9ee'; c.beginPath(); c.roundRect(g.x - tw / 2, g.y - g.h * .53 - 20, tw, 19, 8); c.fill(); c.fillStyle = '#8d6637'; c.fillText(text, g.x, g.y - g.h * .53 - 6); c.restore();
      }
    }
    if (game.phase !== 'idle') {
      const x = game.aim.x * w, y = game.aim.y * h, shotAge = game.time - game.lastShot;
      this.scope(x, y, arcadeClamp(h * .039, 23, 29), shotAge);
    }
  }
  scope(x, y, radius, shotAge) {
    const c = this.ctx, flash = shotAge >= 0 && shotAge < .12, kick = flash && this.motion ? (1 - shotAge / .12) * 2 : 0, r = radius + kick;
    c.save(); c.translate(x, y); c.lineCap = 'round';
    // The lower bronze rim gives the scope physical depth; the lens stays transparent.
    c.shadowColor = '#21160dcc'; c.shadowBlur = 7; c.shadowOffsetY = 3;
    c.strokeStyle = '#503925'; c.lineWidth = 7; c.beginPath(); c.arc(0, 2.5, r, 0, Math.PI * 2); c.stroke();
    c.shadowBlur = 0; c.shadowOffsetY = 0;
    const metal = c.createLinearGradient(-r, -r, r, r); metal.addColorStop(0, '#fff3c1'); metal.addColorStop(.28, '#e8c887'); metal.addColorStop(.53, '#9f7544'); metal.addColorStop(.78, '#dfb475'); metal.addColorStop(1, '#fff0b7');
    c.strokeStyle = metal; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#fdf2caaa'; c.lineWidth = 1; c.beginPath(); c.arc(0, -.6, r + 2, Math.PI * 1.07, Math.PI * 1.86); c.stroke();
    c.strokeStyle = '#372e27e0'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, r - 3.4, 0, Math.PI * 2); c.stroke();
    const glass = c.createLinearGradient(-r, -r, r, r); glass.addColorStop(0, '#d1f5ed24'); glass.addColorStop(.43, '#d1f5ed02'); glass.addColorStop(1, '#8fbcba14');
    c.fillStyle = glass; c.beginPath(); c.arc(0, 0, r - 4.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#edfff2a0'; c.lineWidth = 1.6; c.beginPath(); c.arc(-.5, -.5, r - 6, Math.PI * 1.13, Math.PI * 1.52); c.stroke();
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, sx = Math.cos(a) * r, sy = Math.sin(a) * r;
      c.fillStyle = '#765633'; c.beginPath(); c.arc(sx, sy, 2, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#ffebbb'; c.lineWidth = .8; c.beginPath(); c.moveTo(sx - .8, sy - .7); c.lineTo(sx + .8, sy + .7); c.stroke();
    }
    const crosshair = () => { c.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; c.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); c.lineTo(Math.cos(a) * (r - 8), Math.sin(a) * (r - 8)); c.moveTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5)); c.lineTo(Math.cos(a) * (r + 10), Math.sin(a) * (r + 10)); } };
    crosshair(); c.strokeStyle = '#392d23c0'; c.lineWidth = 3.5; c.stroke(); crosshair(); c.strokeStyle = flash ? '#ffe49c' : '#fff4d6'; c.lineWidth = 1.25; c.stroke();
    c.fillStyle = '#3a3025'; c.beginPath(); c.arc(0, 0, 2.6, 0, Math.PI * 2); c.fill(); c.fillStyle = '#ffe09b'; c.beginPath(); c.arc(0, 0, 1.4, 0, Math.PI * 2); c.fill();
    if (flash) { c.strokeStyle = '#fff1b6c0'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r + 4, 0, Math.PI * 2); c.stroke(); }
    c.restore();
  }
  effect(e, age, w, h) {
    const c = this.ctx, x = e.x * w, y = e.y * h, progress = arcadeClamp(age / .85, 0, 1), text = e.kind === 'break' ? `+${e.points}` : e.kind === 'near' ? '好险！擦弹 +15' : e.kind === 'hurt' ? '哎呀！勇气星 −1' : e.kind === 'missed-bottle' ? '漏掉了 −1' : e.kind === 'protected' ? '小动物不能打！' : '打空了';
    c.save(); c.globalAlpha = 1 - progress;
    if (e.kind === 'break' && this.motion) {
      const colors = ['#a2e3bf', '#f4b75e', '#96dcec'];
      for (let i = 0; i < 8; i++) { const a = i * 2.399 + e.angle, distance = (22 + i % 3 * 16) * progress; c.save(); c.translate(x + Math.cos(a) * distance, y + Math.sin(a) * distance + progress * progress * 70); c.rotate(a + age * 5); c.fillStyle = colors[e.variant]; c.strokeStyle = '#fff5dc'; c.lineWidth = .8; c.beginPath(); c.moveTo(-4, -8); c.lineTo(7, -3); c.lineTo(4, 9); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    }
    c.font = `bold ${Math.min(26, Math.max(15, w * .019))}px 'Microsoft YaHei',sans-serif`; c.textAlign = 'center'; c.fillStyle = ['hurt', 'missed-bottle', 'protected'].includes(e.kind) ? '#ffceaf' : '#fff0b7'; c.shadowColor = '#4b291f'; c.shadowBlur = 6;
    c.fillText(text, x, y - 30 - (this.motion ? progress * 35 : 0));
    if (e.kind === 'break' && e.combo >= 2) { c.font = '13px sans-serif'; c.fillText(`${e.combo} 连击`, x, y - 7 - progress * 25); }
    c.restore();
  }
}
