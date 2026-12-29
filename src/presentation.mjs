const fxBound = (v, a, b) => Math.max(a, Math.min(b, v));
export const REVEAL_DELAY = 2750;

export function presentation(engine, now, motion = true) {
  const result = engine.result;
  const hitAge = result ? Math.max(0, now - result.at) : Infinity;
  const shotTimes = [0, 1].map(p => engine.shots?.[p] !== null && engine.shots?.[p] !== undefined ? engine.signalAt + engine.shots[p] : result?.reason === 'early' && result.offender === p ? result.at : null);
  const shotAges = shotTimes.map(t => t === null ? Infinity : Math.max(0, now - t));
  const first = Math.min(...shotTimes.filter(t => t !== null));
  const firstAge = Number.isFinite(first) ? now - first : Infinity;
  const hitStop = motion && firstAge >= 110 && firstAge < 240;
  const visualNow = hitStop ? first + 110 : now;
  const readyDuration = engine.scene === 'station' ? 2100 : 1500;
  const elapsed = engine.readyEnd === undefined ? 0 : now - (engine.readyEnd - readyDuration);
  const waiting = ['ready', 'waiting'].includes(engine.phase);
  const closeupEnd = readyDuration - 40;
  const closeup = motion && engine.phase === 'ready' ? fxBound((elapsed - 100) / 160, 0, 1) * fxBound((closeupEnd - elapsed) / 200, 0, 1) : 0;
  const holster = waiting ? fxBound((elapsed - readyDuration + 360) / 520, 0, 1) : 0;
  const impactAge = Math.max(0, firstAge - 240);
  const shake = motion && Number.isFinite(firstAge) && firstAge >= 240 ? Math.max(0, 1 - impactAge / 340) ** 2 * 7 : 0;
  const zoom = motion ? result ? 1 + .03 * Math.max(0, 1 - hitAge / 850) : waiting ? 1 + Math.min(.028, Math.max(0, elapsed) / 180000) : 1 : 1;
  return { hitAge, shotTimes, shotAges, firstAge, hitStop, visualNow, elapsed, waiting, closeup, holster, shake, zoom,
    reaction: !!result && hitAge >= 360,
    stage: closeup > .05 ? 'eye-closeup' : waiting && holster > .5 ? 'hand-to-holster' : hitStop ? 'impact-hold' : result && hitAge >= 360 ? 'victory-and-hat' : Number.isFinite(firstAge) && firstAge < 300 ? 'draw-and-flash' : engine.phase,
  };
}
