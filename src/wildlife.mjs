const animalClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function renderWildlife(c, images, state, w, h, now, { shadows = false, motion = true } = {}) {
  const floor = h * (w < h ? .745 : .853);
  if (shadows) {
    if (state.birds) for (let i = 0; i < state.birds.count; i++) {
      const p = motion ? state.birds.progress : .28, dir = state.birds.fromLeft ? 1 : -1, x = state.birds.fromLeft ? -140 + p * (w + 360) - i * 64 : w + 140 - p * (w + 360) + i * 64;
      const frame = motion ? [0, 1, 2, 1][Math.floor(state.birds.elapsed / 100 + i) % 4] : 1, img = images[`bird-${frame}`];
      c.save(); c.globalAlpha = .21; c.translate(x + dir * 30, h * .735 + Math.sin(i * 2) * h * .016); c.scale(dir * 1.8, .38); c.filter = 'brightness(0)';
      if (img) c.drawImage(img, -50, -37.5, 100, 75); c.restore();
    }
    return;
  }
  if (state.ground) {
    const a = state.ground, dog = a.kind === 'dog', height = Math.min(h * (dog ? .155 : .145), w * (dog ? .16 : .14), dog ? 126 : 116), width = height * (dog ? 512 / 288 : 1);
    const p = a.progress, x = !motion ? w * (a.fromLeft ? .18 : .82) : a.fromLeft ? -width + p * (w + width * 2) : w + width - p * (w + width * 2);
    const cycle = (a.elapsed % 620) / 620, hop = !dog && motion ? Math.sin(cycle * Math.PI) * height * .56 : 0;
    const frame = !motion ? 0 : dog ? Math.floor(a.elapsed / 85) % 4 : Math.min(3, Math.floor(cycle * 4));
    const img = images[`${a.kind}-${frame}`];
    c.save(); c.fillStyle = '#4930202b'; c.beginPath(); c.ellipse(x, floor + 3, width * .34 * (1 - hop / height * .30), height * .055, 0, 0, Math.PI * 2); c.fill();
    c.translate(x, floor - hop + (dog && motion ? Math.sin(a.elapsed * .032) * 2.5 : 0)); c.scale(a.fromLeft ? 1 : -1, 1);
    if (img) c.drawImage(img, -width / 2, -height, width, height); c.restore();
  }
  if (state.birds) {
    const a = state.birds, base = Math.min(h * .078, w * .085, 65), p = motion ? a.progress : .20;
    for (let i = 0; i < a.count; i++) {
      const x = a.fromLeft ? -base * 3 + p * (w + base * 7) - i * base * 1.25 : w + base * 3 - p * (w + base * 7) + i * base * 1.25;
      const y = h * .19 + Math.sin(i * 2.1) * h * .026 + (motion ? Math.sin(a.elapsed * .004 + i) * base * .15 : 0);
      const frame = motion ? [0, 1, 2, 1][Math.floor(a.elapsed / 100 + i) % 4] : 1;
      c.save(); c.translate(x, y); c.scale(a.fromLeft ? 1 : -1, 1); const img = images[`bird-${frame}`]; if (img) c.drawImage(img, -base * .65, -base * .5, base * 1.3, base); c.restore();
    }
  }
  const feather = images.feather;
  if (feather) for (const f of state.feathers) {
    const p = motion ? f.progress : .35, x = w * f.side + Math.sin(p * 7 + f.side) * Math.min(w * .04, 55), y = h * (.25 + p * .39), height = animalClamp(h * .06, 26, 48);
    c.save(); c.globalAlpha = Math.min(1, (1 - p) * 4); c.translate(x, y); c.rotate(Math.sin(p * 10) * .6 + .2); c.drawImage(feather, 12, 72, 104, 110, -height * .44, -height / 2, height * .88, height); c.restore();
  }
}
