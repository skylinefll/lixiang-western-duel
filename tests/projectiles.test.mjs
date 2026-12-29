import test from 'node:test';
import assert from 'node:assert/strict';
import { dodgeProjectionLayout, incomingBulletProjection } from '../src/projectiles.mjs';
test('the incoming projectile ray starts at the actual muzzle and meets the collision plane on time', () => {
  for (const [w, h] of [[1280, 720], [900, 500], [390, 844]]) for (const targetX of [.10, .32, .50, .68, .90]) {
    const b = { fireAt: 2, duration: 1.36, targetX }, layout = dodgeProjectionLayout(w, h);
    const start = incomingBulletProjection(b, 2, w, h), end = incomingBulletProjection(b, 3.36, w, h);
    assert.equal(start.x, layout.muzzleX); assert.equal(start.y, layout.muzzleY);
    assert.ok(Math.abs(end.x - targetX * w) < 1e-8); assert.ok(Math.abs(end.y - layout.impactY) < 1e-8);
    let radius = 0;
    for (const p of [.1, .3, .5, .7, .9, 1]) {
      const q = incomingBulletProjection(b, b.fireAt + b.duration * p, w, h);
      const cross = (q.x - start.x) * (end.y - start.y) - (q.y - start.y) * (end.x - start.x);
      assert.ok(Math.abs(cross) < 1e-7, 'Perspective must not bend the screen-space ray'); assert.ok(q.radius > radius); radius = q.radius;
    }
  }
});
test('a missed projectile passes along the same ray then clears; hits disappear at impact', () => {
  const b = { fireAt: 1, duration: 1, targetX: .32 }, before = incomingBulletProjection(b, 1.9999, 1280, 720), after = incomingBulletProjection(b, 2.0001, 1280, 720);
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y) < 1); assert.ok(after.radius > before.radius); assert.ok(after.alpha < 1);
  assert.equal(incomingBulletProjection(b, .99, 1280, 720), null); assert.equal(incomingBulletProjection(b, 2.19, 1280, 720), null);
  assert.equal(incomingBulletProjection({ ...b, outcome: 'hit' }, 2, 1280, 720), null);
});
