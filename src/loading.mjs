export class AssetLoadError extends Error {
  constructor(failed) { super(`${failed.length} resources are not ready`); this.name = 'AssetLoadError'; this.failed = failed; }
}

// A resource counts only after its complete load/decode operation succeeds.
// Successful work survives retries; failed work can never unlock the game.
export async function loadAssetQueue(tasks, { completed = new Set(), concurrency = 6, onProgress = () => {} } = {}) {
  const unique = [...new Map(tasks.map(task => [task.id, task])).values()];
  const pending = unique.filter(task => !completed.has(task.id)), failed = []; let cursor = 0;
  const report = task => onProgress({ completed: unique.filter(item => completed.has(item.id)).length, total: unique.length, label: task?.label || '正在准备西部小镇' });
  report();
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), pending.length) }, async () => {
    while (cursor < pending.length) {
      const task = pending[cursor++];
      try { await task.load(); completed.add(task.id); } catch (error) { failed.push({ id: task.id, error }); }
      report(task);
    }
  }));
  if (failed.length) throw new AssetLoadError(failed);
  return completed;
}

export const needsLandscape = (width, height) => width <= height;
export async function requestLandscape({ document: doc = globalThis.document, screen: deviceScreen = globalThis.screen, fullscreen = false } = {}) {
  try { if (fullscreen && !doc.fullscreenElement && doc.documentElement.requestFullscreen) await doc.documentElement.requestFullscreen(); } catch {}
  try { if (deviceScreen?.orientation?.lock) { await deviceScreen.orientation.lock('landscape'); return true; } } catch {}
  return false;
}
