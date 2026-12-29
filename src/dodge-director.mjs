export const DODGE_RULESET = 'dodge-barrage-v3';
export const DODGE_PATTERNS = { tap: '追步点射', sweep: '左右扫射', wall: '缺口弹墙', layers: '快慢双层' };
export const DODGE_MAX_PROJECTILES = 16;
export const DODGE_ROUTE_SPEED = .94;
const dodgeBound = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dodgeRandomIndex = (length, random) => Math.min(length - 1, Math.floor(random() * length));
export function dodgeDifficulty(seconds) {
  const stage = seconds < 8 ? 0 : seconds < 18 ? 1 : seconds < 32 ? 2 : seconds < 52 ? 3 : 4;
  const ramp = stage === 4 ? dodgeBound((seconds - 52) / 38, 0, 1) : 0;
  return { stage, title: ['热身时刻', '追步挑战', '弹幕加压', '交错风暴', '西部传说'][stage], minCount: [1, 2, 4, 5, 6][stage], maxCount: [2, 4, 5, 7, 9][stage], maxActive: [3, 6, 9, 13, 16][stage], warning: [.52, .43, .37, .33, .30][stage], flight: [1.32, 1.17, 1.05, .96, .90][stage] - ramp * .06, interval: [1.42, 1.03, .80, .65, .54][stage] - ramp * .08 };
}
export function peakDodgeProjectiles(bullets, now = 0) {
  const events = [];
  for (const b of bullets) if (!b.resolved && !b.cancelled && b.fireAt + b.duration > now) { events.push([Math.max(now, b.fireAt), 1], [b.fireAt + b.duration, -1]); }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let live = 0, peak = 0;
  for (const [, change] of events) { live += change; peak = Math.max(peak, live); } return peak;
}
function dodgePrune(nodes) {
  nodes.sort((a, b) => a.lo - b.lo || b.hi - a.hi); const result = []; let best = -Infinity;
  for (const node of nodes) if (node.hi > best + .000001) { result.push(node); best = node.hi; }
  return result;
}
export function findDodgeRoute(bullets, { now = 0, x = .5, speed = DODGE_ROUTE_SPEED, radius = .043, margin = .012, reaction = .16, prefer = x } = {}) {
  // Collision is resolved on the next fixed physics step. Keep the route clear
  // through that small window as well, including when near-miss slow motion ends.
  const hazards = bullets.filter(b => !b.resolved && !b.cancelled && b.fireAt + b.duration >= now - .00001).flatMap(b => {
    const at = b.fireAt + b.duration; return [{ at, x: b.targetX }, { at: at + .010, x: b.targetX }];
  }).sort((a, b) => a.at - b.at);
  const reactionUntil = now + reaction, root = { lo: x, hi: x, at: now, parent: null }; let nodes = [root], cursor = 0;
  while (cursor < hazards.length) {
    const first = hazards[cursor], group = []; const at = first.at;
    while (cursor < hazards.length && hazards[cursor].at - at < .000001) group.push(hazards[cursor++]);
    const blocked = group.map(g => [g.x - radius - .012 - margin, g.x + radius + .012 + margin]).sort((a, b) => a[0] - b[0]);
    const next = [];
    for (const node of nodes) {
      const travel = speed * Math.max(0, at - Math.max(node.at, reactionUntil)); let intervals = [[Math.max(.10, node.lo - travel), Math.min(.90, node.hi + travel)]];
      for (const [lo, hi] of blocked) {
        const remaining = [];
        for (const [a, b] of intervals) { if (hi <= a || lo >= b) remaining.push([a, b]); else { if (lo > a) remaining.push([a, lo - .00001]); if (hi < b) remaining.push([hi + .00001, b]); } }
        intervals = remaining;
      }
      for (const [lo, hi] of intervals) if (hi >= lo) next.push({ lo, hi, at, parent: node });
    }
    nodes = dodgePrune(next); if (!nodes.length) return null;
  }
  let node = nodes.reduce((a, b) => Math.abs(dodgeBound(prefer, a.lo, a.hi) - prefer) <= Math.abs(dodgeBound(prefer, b.lo, b.hi) - prefer) ? a : b), point = dodgeBound(prefer, node.lo, node.hi); const endX = point, checkpoints = [];
  while (node.parent) { checkpoints.push({ at: node.at, x: point }); const parent = node.parent; point = dodgeBound(point, parent.lo, parent.hi); node = parent; }
  return { checkpoints: checkpoints.reverse(), endX, reactionUntil };
}
function dodgeEvenSelection(values, count) {
  if (count >= values.length) return [...values]; if (count === 1) return [values[Math.floor(values.length / 2)]];
  return Array.from({ length: count }, (_, i) => values[Math.round(i * (values.length - 1) / (count - 1))]);
}
export function planDodgeWave(seconds, playerX, random = Math.random, context = {}) {
  const difficulty = dodgeDifficulty(seconds), stage = difficulty.stage, sequence = context.waveIndex || 0, now = context.now || 0;
  const pool = stage === 0 ? ['tap'] : stage === 1 ? ['tap', 'sweep'] : stage === 2 ? ['tap', 'sweep', 'wall'] : ['tap', 'sweep', 'wall', 'layers'];
  const pattern = context.pattern && DODGE_PATTERNS[context.pattern] ? context.pattern : pool[sequence % pool.length];
  const wanted = context.count ?? (sequence === 0 && stage === 0 ? 1 : difficulty.minCount + dodgeRandomIndex(difficulty.maxCount - difficulty.minCount + 1, random));
  const count = dodgeBound(wanted, 1, difficulty.maxCount), direction = sequence % 2 ? -1 : 1;
  const previousGap = context.previousGap ?? playerX, step = (stage >= 2 ? .20 : .16) + random() * .045;
  let safeX = previousGap + direction * step; if (safeX > .82 || safeX < .18) safeX = previousGap - direction * step; safeX = dodgeBound(safeX + (random() - .5) * .025, .18, .82);
  const lanes = Array.from({ length: 11 }, (_, i) => .1 + i * .08 + (random() - .5) * .010);
  const targets = [], shots = [], add = (x, delay = 0, duration = difficulty.flight, tracking = false, speedClass = 'normal') => {
    const targetX = dodgeBound(x, .10, .90), lockAt = now + delay;
    targets.push(targetX); shots.push({ targetX, lockAt, fireAt: lockAt + difficulty.warning, duration, tracking, locked: !tracking || delay === 0, speedClass });
  };
  if (pattern === 'tap') {
    const spacing = stage < 2 ? .21 : .145;
    for (let i = 0; i < count; i++) add(playerX, i * spacing, difficulty.flight, i > 0);
  } else if (pattern === 'sweep') {
    const spread = Array.from({ length: count }, (_, i) => count === 1 ? playerX : .14 + i * .72 / (count - 1));
    if (count <= 2) spread[spread.reduce((best, value, i) => Math.abs(value - playerX) < Math.abs(spread[best] - playerX) ? i : best, 0)] = playerX;
    spread.sort((a, b) => direction * (a - b)); spread.forEach((x, i) => add(x, i * (stage < 2 ? .15 : .105)));
  } else if (pattern === 'wall') {
    const available = lanes.filter(x => Math.abs(x - safeX) > .105);
    dodgeEvenSelection(available, count).forEach(x => add(x));
  } else {
    const firstCount = Math.ceil(count / 2), secondGap = dodgeBound(safeX + (safeX > .5 ? -.15 : .15), .18, .82);
    const slowTargets = dodgeEvenSelection(lanes.filter(x => Math.abs(x - safeX) > .105), firstCount);
    const fastTargets = dodgeEvenSelection(lanes.filter(x => Math.abs(x - secondGap) > .105 && Math.abs(x - safeX) > .07), count - firstCount);
    if (fastTargets.length) fastTargets[0] = safeX;
    slowTargets.forEach(x => add(x, 0, difficulty.flight * 1.23, false, 'slow'));
    fastTargets.forEach(x => add(x, .53, Math.max(.72, difficulty.flight * .82), false, 'fast')); safeX = secondGap;
  }
  return { ...difficulty, pattern, label: DODGE_PATTERNS[pattern], safeX, targets, shots, interval: difficulty.interval + (random() - .5) * .08 };
}
export function acceptDodgeWave(seconds, playerX, random = Math.random, context = {}) {
  const existing = context.bullets || [], difficulty = dodgeDifficulty(seconds), now = context.now || 0;
  if (existing.filter(b => !b.resolved && !b.cancelled).length > 30) return null;
  for (let attempt = 0; attempt < 18; attempt++) {
    const wave = planDodgeWave(seconds, playerX, random, { ...context, count: attempt < 10 ? undefined : difficulty.minCount });
    const combined = [...existing, ...wave.shots]; if (peakDodgeProjectiles(combined, now) > difficulty.maxActive) continue;
    const route = findDodgeRoute(combined, { now, x: playerX, prefer: wave.safeX }); if (route) return { ...wave, route };
  }
  return null;
}
export function isCurrentArcadeRecord(entry, mode) { return entry.mode === mode && (mode !== 'dodge' || entry.ruleset === DODGE_RULESET); }
