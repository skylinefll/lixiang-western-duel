const distractionClamp = v => Math.max(0, Math.min(1, v));
export const WILDLIFE_KEYS = [...Array.from({ length: 4 }, (_, i) => `dog-${i}`), ...Array.from({ length: 4 }, (_, i) => `rabbit-${i}`), ...Array.from({ length: 3 }, (_, i) => `bird-${i}`), 'feather'];
export function makeDistractionPlan(round = 1, random = Math.random) {
  return {
    ground: { kind: round % 2 ? 'dog' : 'rabbit', at: 120 + random() * 380, duration: 3050 + random() * 650, fromLeft: random() > .35 },
    sky: { at: 160 + random() * 700, duration: 2700 + random() * 650, fromLeft: random() > .5, count: 3 + Math.floor(random() * 2) },
    // Event timing never consults the actual firing deadline.
    feathers: [{ delay: 680, side: .19 }, { delay: 1060, side: .78 }],
  };
}
export function distractionState(engine, now) {
  const empty = { ground: null, birds: null, feathers: [] };
  if (!engine.distractions || !Number.isFinite(engine.readyEnd) || engine.phase === 'idle') return empty;
  const elapsed = now - engine.readyEnd, { ground, sky, feathers } = engine.distractions;
  const gp = (elapsed - ground.at) / ground.duration, sp = (elapsed - sky.at) / sky.duration;
  return {
    ground: gp >= 0 && gp <= 1 ? { ...ground, progress: distractionClamp(gp), elapsed: elapsed - ground.at } : null,
    birds: sp >= 0 && sp <= 1 ? { ...sky, progress: distractionClamp(sp), elapsed: elapsed - sky.at } : null,
    feathers: feathers.map(f => ({ ...f, progress: (elapsed - sky.at - f.delay) / 2400 })).filter(f => f.progress >= 0 && f.progress <= 1),
  };
}
