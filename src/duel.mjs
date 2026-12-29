export const SCENES = [
  { id: 'town', name: '正午小镇', tag: '经典快枪', subtitle: '钟声响起，一决高下', en: 'HIGH NOON', image: 'assets/town.webp', accent: '#bc6937', fake: false },
  { id: 'saloon', name: '落日酒馆', tag: '真假口令', subtitle: '听清口令，别被带跑', en: 'SUNSET SALOON', image: 'assets/saloon.webp', accent: '#a84f39', fake: true },
  { id: 'station', name: '暮色车站', tag: '月台对决', subtitle: '蒸汽散去，高手登场', en: 'LAST TRAIN', image: 'assets/station.webp', accent: '#506974', fake: false },
  { id: 'canyon', name: '赤岩峡谷', tag: '峡谷来风', subtitle: '红岩回响，稳住手指', en: 'RED ROCK', image: 'assets/canyon.webp', accent: '#b3603b', fake: false },
  { id: 'ranch', name: '仙人掌牧场', tag: '草原对决', subtitle: '暖风拂过，牛仔出发', en: 'CACTUS RANCH', image: 'assets/ranch.webp', accent: '#7e8852', fake: false },
  { id: 'mine', name: '月光矿场', tag: '真假口令', subtitle: '月色藏招，听清再出枪', en: 'SILVER MOON', image: 'assets/mine.webp', accent: '#6e6a99', fake: true },
];
export const MUSIC_TRACKS = { town: 'frontier', saloon: 'mesa', station: 'moon', canyon: 'mesa', ranch: 'frontier', mine: 'moon', home: 'frontier' };

export class Duel {
  constructor({ mode = 'solo', scene = 'town', difficulty = 'easy', random = Math.random } = {}) {
    this.mode = mode;
    this.scene = scene;
    this.difficulty = difficulty;
    this.random = random;
    this.score = [0, 0];
    this.round = 0;
    this.history = [];
    this.phase = 'idle';
    this.pausedAt = null;
  }
  start(now) {
    if (!['idle', 'roundEnd'].includes(this.phase) || this.pausedAt !== null) return false;
    this.round++;
    this.phase = 'ready';
    this.readyEnd = now + (this.scene === 'station' ? 2100 : 1500);
    this.fireAt = this.readyEnd + 2900 + this.random() * 2400;
    this.aiDelay = this.difficulty === 'easy' ? 440 + this.random() * 260 : 260 + this.random() * 200;
    this.fakeAt = SCENES.find(s => s.id === this.scene)?.fake ? this.readyEnd + (this.fireAt - this.readyEnd) * 0.43 : Infinity;
    this.fakeWord = this.random() < 0.5 ? '开饭！' : '开门！';
    this.fakeDone = false;
    this.fakeUntil = 0;
    this.signalAt = null;
    this.shots = [null, null];
    this.result = null;
    return true;
  }
  update(now) {
    if (this.pausedAt !== null) return;
    if (this.phase === 'ready' && now >= this.readyEnd) this.phase = 'waiting';
    if (this.phase === 'waiting' && now >= this.fireAt) {
      // Anchor timing to the frame that actually presents the cue, never the planned deadline.
      this.phase = 'signal';
      this.signalAt = now;
      this.aiAt = now + this.aiDelay;
    } else if (this.phase === 'waiting' && !this.fakeDone && now >= this.fakeAt) {
      this.fakeDone = true;
      this.fakeUntil = Math.min(now + 650, this.fireAt - 200);
    }
    if (this.phase !== 'signal') return;
    if (this.mode === 'solo' && this.shots[1] === null && now >= this.aiAt) this.shots[1] = this.aiAt - this.signalAt;
    const recorded = this.shots.filter(v => v !== null);
    if (this.shots.every(v => v !== null)) {
      const diff = this.shots[0] - this.shots[1];
      this.finish(Math.abs(diff) <= 20 ? -1 : diff < 0 ? 0 : 1, 'shot', now);
    } else if (recorded.length && now >= this.signalAt + Math.min(...recorded) + 20) {
      this.finish(this.shots[0] !== null ? 0 : 1, 'shot', now);
    } else if (!recorded.length && now - this.signalAt >= 3500) this.finish(-1, 'timeout', now);
  }
  fire(player, now) {
    if (this.pausedAt !== null || (player === 1 && this.mode === 'solo')) return false;
    // Before the cue has been rendered, even a late input is still an early shot.
    if (this.phase === 'ready' || this.phase === 'waiting') {
      this.finish(1 - player, 'early', now, player);
      return true;
    }
    if (this.phase !== 'signal' || this.shots[player] !== null) return false;
    this.update(now);
    if (this.phase !== 'signal') return false;
    this.shots[player] = Math.max(0, now - this.signalAt);
    this.update(now);
    return true;
  }
  finish(winner, reason, now, offender = null) {
    if (this.result) return;
    if (winner >= 0) this.score[winner]++;
    const matchOver = this.score.some(v => v >= 2);
    this.result = { winner, reason, offender, times: [...this.shots], round: this.round, at: now, matchOver };
    this.history.push(this.result);
    this.phase = matchOver ? 'matchEnd' : 'roundEnd';
  }
  pause(now) {
    if (this.pausedAt === null) this.pausedAt = now;
  }
  resume(now) {
    if (this.pausedAt === null) return;
    const dt = now - this.pausedAt;
    for (const key of ['readyEnd', 'fireAt', 'fakeAt', 'fakeUntil', 'signalAt', 'aiAt']) {
      if (Number.isFinite(this[key])) this[key] += dt;
    }
    if (this.result) this.result.at += dt;
    this.pausedAt = null;
  }
}
