import { cleanName, validAvatar } from './catalog.mjs?v=1.11.1';
import { DODGE_RULESET } from './dodge-director.mjs?v=1.11.1';
const countValue = value => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
const scoreValue = value => Number.isFinite(value) && value >= 80 && value <= 3500 ? Math.round(value) : null;
const nameKey = value => String(value).normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const defaultPlayerId = () => `p-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)}`;
const challengeValues = v => ({ plays: countValue(v?.plays), bestScore: countValue(v?.bestScore), bestSeconds: Number.isFinite(v?.bestSeconds) ? Math.max(0, v.bestSeconds) : 0, bestCombo: countValue(v?.bestCombo) });
const mergedChallengeHistory = (current, legacy) => { const a = challengeValues(current), b = challengeValues(legacy); return { plays: a.plays + b.plays, bestScore: Math.max(a.bestScore, b.bestScore), bestSeconds: Math.max(a.bestSeconds, b.bestSeconds), bestCombo: Math.max(a.bestCombo, b.bestCombo) }; };
const playerChallenges = value => ({ dodge: { ...challengeValues(value?.dodge?.ruleset === DODGE_RULESET ? value.dodge : null), ruleset: DODGE_RULESET, legacy: value?.dodge?.ruleset === DODGE_RULESET ? challengeValues(value.dodge.legacy) : mergedChallengeHistory(value?.dodge, value?.dodge?.legacy) }, marksman: challengeValues(value?.marksman) });
function playerName(value) {
  const name = cleanName(value); if (!String(value || '').trim()) throw new Error('先给玩家起一个名字吧'); return name;
}
export class PlayerRoster {
  constructor(data = {}, { makeId = defaultPlayerId } = {}) {
    this.makeId = makeId;
    this.players = Array.isArray(data.players) ? data.players.filter((p, i, list) => p && /^p-[a-zA-Z0-9-]{1,96}$/.test(p.id) && list.findIndex(v => v?.id === p.id) === i).map(p => ({
      id: p.id, name: cleanName(p.name), avatar: validAvatar(p.avatar) ? p.avatar : 'hero', createdAt: Number.isFinite(p.createdAt) ? p.createdAt : 0,
      bestSolo: scoreValue(p.bestSolo), bestDuo: scoreValue(p.bestDuo), soloMatches: countValue(p.soloMatches), soloWins: countValue(p.soloWins), duelMatches: countValue(p.duelMatches), duelWins: countValue(p.duelWins), duelLosses: countValue(p.duelLosses), roundsWon: countValue(p.roundsWon),
      challenges: playerChallenges(p.challenges),
    })).slice(0, 20) : [];
    this.soloId = this.get(data.soloId)?.id || this.players[0]?.id || null;
    this.duoIds = [0, 1].map(p => this.get(data.duoIds?.[p])?.id || null);
    if (this.duoIds[0] && this.duoIds[0] === this.duoIds[1]) this.duoIds[1] = null;
    this.history = Array.isArray(data.history) ? data.history.filter(v => v && Array.isArray(v.players) && v.players.length === 2 && Array.isArray(v.score)).slice(-30) : [];
  }
  get(id) { return this.players.find(p => p.id === id) || null; }
  get current() { return this.get(this.soloId); }
  get duoReady() { return !!this.get(this.duoIds[0]) && !!this.get(this.duoIds[1]) && this.duoIds[0] !== this.duoIds[1]; }
  getIds(mode) { return mode === 'duo' ? [...this.duoIds] : [this.soloId, null]; }
  validateName(name, excludeId = null) {
    const cleaned = playerName(name);
    if (this.players.some(p => p.id !== excludeId && nameKey(p.name) === nameKey(cleaned))) throw new Error('这个名字已有档案，直接选择它就可以');
    return cleaned;
  }
  add(name, avatar = 'hero', now = Date.now()) {
    if (this.players.length >= 20) throw new Error('已有20位玩家，可以选择已有玩家继续');
    const cleaned = this.validateName(name); let id = this.makeId(); if (this.get(id)) id += '-' + this.players.length;
    const p = { id, name: cleaned, avatar: validAvatar(avatar) ? avatar : 'hero', createdAt: now, bestSolo: null, bestDuo: null, soloMatches: 0, soloWins: 0, duelMatches: 0, duelWins: 0, duelLosses: 0, roundsWon: 0, challenges: playerChallenges() };
    this.players.push(p); if (!this.soloId) this.soloId = id; return p;
  }
  rename(id, name, avatar) { const p = this.get(id); if (!p) throw new Error('请先选择一位玩家'); p.name = this.validateName(name, id); if (validAvatar(avatar)) p.avatar = avatar; return p; }
  chooseSolo(id) { if (!this.get(id)) return false; this.soloId = id; return true; }
  chooseDuo(side, id) { if (![0, 1].includes(side) || !this.get(id) || this.duoIds[1 - side] === id) return false; this.duoIds[side] = id; return true; }
  recordRound(mode, ids, result) {
    const players = mode === 'duo' ? [this.get(ids[0]), this.get(ids[1])] : [this.get(ids[0])];
    players.forEach((p, index) => {
      if (!p) return;
      const time = result.reason === 'shot' ? scoreValue(result.times[index]) : null, key = mode === 'duo' ? 'bestDuo' : 'bestSolo';
      if (time !== null) p[key] = p[key] === null ? time : Math.min(p[key], time);
      if (result.winner === index) p.roundsWon++;
    });
  }
  recordMatch(mode, ids, winner, score, now = Date.now()) {
    if (mode === 'solo') { const p = this.get(ids[0]); if (!p) return; p.soloMatches++; if (winner === 0) p.soloWins++; return; }
    const left = this.get(ids[0]), right = this.get(ids[1]); if (!left || !right || left.id === right.id || ![0, 1].includes(winner)) return;
    const players = [left, right]; for (const [i, p] of players.entries()) { p.duelMatches++; if (i === winner) p.duelWins++; else p.duelLosses++; }
    this.history.push({ players: [...ids], winner: ids[winner], score: [...score], at: now }); this.history = this.history.slice(-30);
  }
  recordChallenge(kind, id, result) {
    const p = this.get(id); if (!p || !['dodge', 'marksman'].includes(kind) || !Number.isFinite(result.score) || result.score < 0) return false;
    const s = p.challenges[kind]; s.plays++; s.bestScore = Math.max(s.bestScore, Math.floor(result.score)); s.bestSeconds = Math.max(s.bestSeconds, Number(result.seconds) || 0); s.bestCombo = Math.max(s.bestCombo, countValue(result.bestCombo)); return true;
  }
  serialize() { return { version: 3, players: this.players.map(p => ({ ...p, challenges: playerChallenges(p.challenges) })), soloId: this.soloId, duoIds: [...this.duoIds], history: this.history.map(v => ({ ...v, players: [...v.players], score: [...v.score] })) }; }
}
