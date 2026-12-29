import { DodgeGame } from '../src/arcade-rules.mjs';
import { findDodgeRoute, dodgeDifficulty } from '../src/dodge-director.mjs';
export const seededDodgeRandom = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
// A rules-only route follower. This measures feasibility, not human reaction or device performance.
export function simulateDodge(seed, { seconds = 140, dt = 1 / 60, motion = true, viewport = [1280, 720], strategy = 'route' } = {}) {
  const game = new DodgeGame({ random: seededDodgeRandom(seed), motion }); game.setViewport(...viewport); game.start();
  for (let n = 0; n < 300; n++) game.step(1 / 120);
  const metrics = { seed, dt, motion, viewport, strategy, maxLive: 0, maxQueue: 0, maxWave: 0, noRoute: 0, capViolations: 0, patterns: [], stages: Array.from({ length: 5 }, () => ({ maxLive: 0, waves: 0, maxWave: 0 })) };
  let lastWave = 0; const patterns = new Set();
  for (let i = 0; i < seconds / dt && game.phase === 'playing'; i++) {
    if (strategy === 'route') {
      const route = findDodgeRoute(game.bullets, { now: game.time, x: game.x, reaction: 0 }), next = route?.checkpoints[0];
      if (!route) metrics.noRoute++;
      game.axis = next ? Math.max(-1, Math.min(1, (next.x - game.x) / (1.05 * dt))) : 0;
    } else game.axis = strategy === 'one-flick' && game.elapsed > 1.5 && game.elapsed < 1.9 ? 1 : 0;
    game.step(dt); game.drainEvents();
    const live = game.bullets.filter(b => b.launched && !b.resolved).length, difficulty = dodgeDifficulty(game.elapsed), stage = metrics.stages[difficulty.stage];
    metrics.maxLive = Math.max(metrics.maxLive, live); metrics.maxQueue = Math.max(metrics.maxQueue, game.bullets.length); stage.maxLive = Math.max(stage.maxLive, live);
    if (live > difficulty.maxActive) metrics.capViolations++;
    if (game.waveCount !== lastWave) { lastWave = game.waveCount; const count = game.wave.shots.length; patterns.add(game.wave.pattern); metrics.maxWave = Math.max(metrics.maxWave, count); stage.waves++; stage.maxWave = Math.max(stage.maxWave, count); }
  }
  return { ...metrics, patterns: [...patterns], elapsed: Number(game.elapsed.toFixed(2)), life: game.life, waves: game.waveCount, dodged: game.dodged, tracked: game.trackedShots, cancelled: game.cancelledShots };
}
