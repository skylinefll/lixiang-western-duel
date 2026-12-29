const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Renderer {
  constructor(canvas, images) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.images = images;
    this.width = 1280; this.height = 720;
    this.motion = true;
    this.shotFx = [0, 0];
    this.resize();
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas);
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.width = r.width; this.height = r.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  cover(img, w, h) {
    const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
    this.ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * .55, sw, sh, 0, 0, w, h);
  }
  draw(engine, now) {
    const c = this.ctx, w = this.width, h = this.height, motion = this.motion;
    c.save(); c.clearRect(0, 0, w, h);
    const hitAge = engine.result ? now - engine.result.at : 9999;
    if (motion && hitAge >= 0 && hitAge < 220) {
      const shake = (1 - hitAge / 220) ** 2 * 4;
      c.translate(Math.sin(hitAge * .17) * shake, Math.sin(hitAge * .12) * shake * .5);
    }
    this.cover(this.images[engine.scene], w, h);
    const g = c.createLinearGradient(0, h * .5, 0, h); g.addColorStop(0, 'transparent'); g.addColorStop(1, '#2c1b2928'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (motion) this.atmosphere(engine.scene, now, w, h);
    const size = Math.min(h * .43, w * .32, 410);
    const baseY = h * (w / h < 1 ? .66 : .78);
    const positions = [w * .245, w * .755];
    for (let p = 0; p < 2; p++) {
      const x = positions[p], shot = engine.shots?.[p], hasShot = shot !== undefined && shot !== null;
      const shotAge = hasShot ? now - (engine.signalAt + shot) : Infinity;
      const loser = engine.result && engine.result.winner >= 0 && engine.result.winner !== p;
      const progress = clamp(hitAge / 420, 0, 1), eased = 1 - (1 - progress) ** 3;
      const fall = loser ? eased : 0;
      const bob = motion && !engine.result ? Math.sin(now * .0027 + p) * 2 : 0;
      c.fillStyle = '#40291c33'; c.beginPath(); c.ellipse(x, baseY + 2, size * .31, size * .044, 0, 0, Math.PI * 2); c.fill();
      c.save(); c.translate(x, baseY + bob + (motion ? fall * size * .08 : 0));
      c.scale(p === 1 ? -1 : 1, 1);
      if (motion) { c.rotate(fall * .31); c.translate(shotAge >= 0 && shotAge < 170 ? -Math.sin(shotAge / 170 * Math.PI) * size * .025 : 0, 0); }
      const image = this.images[`${p === 0 ? 'hero' : 'rival'}-${hasShot ? 'shot' : 'idle'}`];
      c.drawImage(image, -size * 215 / 512, -size * 492 / 512, size, size);
      if (shotAge >= 0 && shotAge < 140) {
        const s = size * .14 * (1 - shotAge / 170); this.star(size * .51, -size * .40, s, '#ffe3a0', 7); this.star(size * .51, -size * .40, s * .47, '#fff8d9', 5);
      }
      c.restore();
      if (loser && hitAge < 1500) {
        for (let k = 0; k < 3; k++) { const a = now * .002 + k * Math.PI * 2 / 3; this.star(x + Math.cos(a) * size * .18, baseY - size * .82 + Math.sin(a) * size * .05, size * .023, '#ffdc78', 5); }
      }
    }
    if (engine.result && engine.result.winner >= 0 && hitAge >= 0 && hitAge < 1200 && motion) {
      const p = engine.result.winner, x = positions[p], t = hitAge / 1000;
      for (let k = 0; k < 18; k++) {
        const a = k * 2.399, speed = 45 + k % 5 * 17;
        c.globalAlpha = clamp(1 - t, 0, 1);
        this.star(x + Math.cos(a) * speed * t, baseY - size * .72 + Math.sin(a) * speed * t + t * t * 95, 3 + k % 3, k % 2 ? '#fff2b6' : '#e7b45f', 4);
      }
      c.globalAlpha = 1;
    }
    c.restore();
  }
  star(x, y, radius, fill, points = 5) {
    const c = this.ctx; c.beginPath();
    for (let j = 0; j < points * 2; j++) { const a = j * Math.PI / points - Math.PI / 2, r = j % 2 ? radius * .46 : radius; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (!j) c.moveTo(px, py); else c.lineTo(px, py); }
    c.closePath(); c.fillStyle = fill; c.fill();
  }
  atmosphere(scene, now, w, h) {
    const c = this.ctx;
    c.save();
    for (let j = 0; j < 24; j++) {
      const x = ((now * (.008 + j % 4 * .003) + j * 137) % (w + 40)) - 20;
      const y = h * .22 + ((j * 71.4) % (h * .65)) + Math.sin(now * .0008 + j) * 10;
      c.fillStyle = `rgba(255,231,179,${.1 + j % 4 * .04})`; c.beginPath(); c.arc(x, y, .7 + j % 3 * .45, 0, Math.PI * 2); c.fill();
    }
    if (scene === 'station') {
      for (let j = 0; j < 7; j++) { const t = ((now / 6500 + j / 7) % 1); c.fillStyle = `rgba(239,221,209,${(1 - t) * .1})`; c.beginPath(); c.ellipse(w * (.84 - t * .18), h * (.3 - t * .23), 12 + t * 60, 9 + t * 33, 0, 0, Math.PI * 2); c.fill(); }
    } else {
      const x = ((now * .023) % (w + 100)) - 50, y = h * .82, r = clamp(h * .025, 8, 20);
      c.translate(x, y + Math.sin(now * .009) * 3); c.rotate(now * .0009); c.strokeStyle = '#81552e70'; c.lineWidth = 1.4;
      for (let k = 0; k < 5; k++) { c.rotate(.62); c.beginPath(); c.ellipse(0, 0, r, r * .55, 0, 0, Math.PI * 2); c.stroke(); }
    }
    c.restore();
  }
}
