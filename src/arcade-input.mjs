export class RelativeSlide {
  constructor() { this.clear(); }
  down(id, x, now) { if (this.id !== null) return false; this.id = id; this.lastX = x; this.at = now; return true; }
  move(id, x, now, width, sensitivity = 1) { if (id !== this.id || width <= 0) return null; const delta = (x - this.lastX) / width * sensitivity, dt = Math.max(.008, (now - this.at) / 1000); this.lastX = x; this.at = now; return { delta, dt }; }
  up(id) { if (id === this.id) { this.clear(); return true; } return false; }
  clear() { this.id = null; this.lastX = 0; this.at = 0; }
}
export function arcadeStick(x = 0, y = 0, dead = .20) {
  const length = Math.hypot(x, y); if (!Number.isFinite(length) || length <= dead) return { x: 0, y: 0 };
  const gain = Math.min(1, (length - dead) / (1 - dead)) / length; return { x: x * gain, y: y * gain };
}
