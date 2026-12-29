export const AVATARS = [
  { id: 'hero', name: '牛仔同学', title: '小小牛仔', color: '#b77a40', frames: 'hero', eyes: null },
  { id: 'rival', name: '翡翠警长', title: '翡翠警长', color: '#427a70', frames: 'rival', eyes: null },
  { id: 'scarlet', name: '赤焰镖客', title: '赤焰镖客', color: '#a3433b', frames: 'scarlet', eyes: 'assets/scarlet-eyes.webp' },
  { id: 'violet', name: '星月游侠', title: '星月游侠', color: '#8266a2', frames: 'violet', eyes: 'assets/violet-eyes.webp' },
  { id: 'sheep', name: '卷角羊', title: '卷角小警长', color: '#6d9c95', frames: 'sheep', eyes: 'assets/sheep-eyes.webp', eyesY: .73 },
  { id: 'panda', name: '竹叶熊猫', title: '竹叶镖客', color: '#82854d', frames: 'panda', eyes: 'assets/panda-eyes.webp', eyesY: .74 },
  { id: 'tiger', name: '橙纹虎', title: '橙纹快枪手', color: '#d78d33', frames: 'tiger', eyes: 'assets/tiger-eyes.webp', eyesY: .74 },
  { id: 'fox', name: '赤狐', title: '赤狐游侠', color: '#b86843', frames: 'fox', eyes: 'assets/fox-eyes.webp', eyesY: .75 },
  { id: 'cactus', name: '仙人掌', title: '沙漠花守卫', color: '#8c9951', frames: 'cactus', eyes: 'assets/cactus-eyes.webp', eyesY: .73 },
];
export const FRAME_NAMES = ['idle', 'ready', 'draw', 'shot', 'win', 'lose', 'hat'];
export const avatarById = id => AVATARS.find(a => a.id === id) || AVATARS[0];
export const validAvatar = id => AVATARS.some(a => a.id === id);

export class SceneShuffle {
  constructor(ids, { random = Math.random, last = null, remaining = [] } = {}) {
    this.ids = [...ids]; this.random = random; this.last = last;
    this.remaining = Array.isArray(remaining) ? remaining.filter((id, i) => ids.includes(id) && remaining.indexOf(id) === i) : [];
  }
  next() {
    if (!this.remaining.length) {
      this.remaining = [...this.ids];
      for (let i = this.remaining.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(this.random() * (i + 1))); [this.remaining[i], this.remaining[j]] = [this.remaining[j], this.remaining[i]]; }
    }
    const end = this.remaining.length - 1;
    if (this.remaining.length > 1 && this.remaining[end] === this.last) [this.remaining[0], this.remaining[end]] = [this.remaining[end], this.remaining[0]];
    this.last = this.remaining.pop(); return this.last;
  }
  snapshot() { return { last: this.last, remaining: [...this.remaining] }; }
}

export const cleanName = value => String(value || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 12) || '牛仔同学';
export const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function recordBest(board, entry) {
  if (!Number.isFinite(entry.time) || entry.time < 80 || entry.time > 3500) return board;
  const name = cleanName(entry.name), difficulty = entry.difficulty === 'normal' ? 'normal' : 'easy';
  const playerId = typeof entry.playerId === 'string' && /^p-[a-zA-Z0-9-]{1,96}$/.test(entry.playerId) ? entry.playerId : null;
  const safe = { name, ...(playerId ? { playerId } : {}), difficulty, time: Math.round(entry.time), avatar: validAvatar(entry.avatar) ? entry.avatar : 'hero', scene: String(entry.scene).slice(0, 20), date: Number.isFinite(entry.date) ? entry.date : Date.now() };
  const samePlayer = v => playerId ? v.playerId === playerId : !v.playerId && v.name === name;
  const previous = board.find(v => samePlayer(v) && v.difficulty === difficulty);
  if (previous && previous.time <= safe.time) return board;
  return [...board.filter(v => !samePlayer(v) || v.difficulty !== difficulty), safe].sort((a, b) => a.time - b.time || a.date - b.date).slice(0, 100);
}
