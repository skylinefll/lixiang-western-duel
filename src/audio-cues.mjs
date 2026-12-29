export const createAudioRound = () => ({ eyes: false, holster: false, shots: [false, false], impact: false, reaction: false });
export function roundAudioEvents(engine, fx, memory) {
  const events = [];
  if (!memory.eyes && fx.closeup > .05) { memory.eyes = true; events.push('eyes'); }
  if (!memory.holster && fx.waiting && fx.holster >= .55) { memory.holster = true; events.push('holster'); }
  for (const p of [0, 1]) if (fx.shotTimes[p] !== null && fx.shotAges[p] >= 75 && !memory.shots[p]) { memory.shots[p] = true; events.push('shot'); }
  if (engine.result && engine.result.winner >= 0 && fx.firstAge >= 110 && !memory.impact) { memory.impact = true; events.push('impact'); }
  if (engine.result && fx.hitAge >= 650 && !memory.reaction) { memory.reaction = true; events.push(engine.result.winner < 0 ? 'tie' : engine.result.winner === 0 || engine.mode === 'duo' ? 'win' : 'lose'); }
  return events;
}
