export function dodgeProjectionLayout(width, height) {
  const enemySize = Math.min(height * .20, width * .19, 146), playerSize = Math.min(height * .32, width * .34, 250);
  // These offsets are the muzzle pixel in the normalized firing sprite (474, 282).
  return { muzzleX: width * .5 + enemySize * 218 / 512, muzzleY: height * .61 - enemySize * 210 / 512, impactY: height * .86 - playerSize * .40, enemySize, playerSize };
}
export function incomingBulletProjection(bullet, time, width, height) {
  const age = time - bullet.fireAt, passDuration = .18;
  if (age < 0 || age > bullet.duration + passDuration || bullet.outcome === 'hit' && age >= bullet.duration) return null;
  const p = age / bullet.duration, farDepth = 4.2, depth = farDepth - (farDepth - 1) * p;
  if (depth <= .20) return null;
  const layout = dodgeProjectionLayout(width, height), progress = p / depth;
  const x = layout.muzzleX + (bullet.targetX * width - layout.muzzleX) * progress, y = layout.muzzleY + (layout.impactY - layout.muzzleY) * progress;
  const impactRadius = Math.max(14, Math.min(22, width * .015)), radius = impactRadius / depth;
  const dx = bullet.targetX * width - layout.muzzleX, dy = layout.impactY - layout.muzzleY, length = Math.hypot(dx, dy) || 1;
  // A compact wake follows the same straight ray. The sprite itself always faces the camera.
  const trailLength = Math.min(22, Math.max(3, radius * .7)) * Math.min(1, Math.max(0, (p - .25) * 2));
  return { x, y, radius, progress, p, alpha: age <= bullet.duration ? 1 : Math.max(0, 1 - (age - bullet.duration) / passDuration), tailX: x - dx / length * trailLength, tailY: y - dy / length * trailLength, ...layout };
}
