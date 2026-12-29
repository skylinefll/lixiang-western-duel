export const SOLO_ACTIVITIES = ['dodge', 'marksman'];
export function worldEntryRoute(kind, roster) {
  if (kind === 'duo') return { mode: 'duo', activity: 'duel', next: 'players', afterPlayers: 'duel' };
  return { mode: 'solo', next: roster.current ? 'solo-menu' : 'players', afterPlayers: 'solo-menu' };
}
export function worldPlayersReady(kind, roster, draft) {
  return kind === 'duo' ? draft.duoIds.length === 2 && draft.duoIds.every(id => roster.get(id)) && draft.duoIds[0] !== draft.duoIds[1] : !!roster.get(draft.soloId);
}
