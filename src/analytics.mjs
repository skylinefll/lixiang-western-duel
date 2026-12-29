export const ANALYTICS_ENDPOINT = 'https://skylinef.goatcounter.com/count';
export function isPublicHost(loc) {
  const host = loc.hostname.toLowerCase();
  return /^https?:$/.test(loc.protocol) && !(!host || host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '[::1]' || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host));
}
export const analyticEvent = (kind, value = '') => ({ path: `western-duel-${kind}${value ? '-' + value : ''}`.replace(/[^a-z0-9-]/g, '').slice(0, 100), title: `西部快枪手 · ${kind}${value ? ' · ' + value : ''}`, event: true, no_session: true, referrer: '' });
export function countingURL(entry, random = Math.random) {
  const u = new URL(ANALYTICS_ENDPOINT); u.searchParams.set('p', entry.path); u.searchParams.set('t', entry.title);
  if (entry.event) u.searchParams.set('e', '1'); if (entry.no_session) u.searchParams.set('ns', '1');
  u.searchParams.set('rnd', random().toString(36).slice(2, 10)); return u.href;
}

export class Analytics {
  constructor({ location = globalThis.location, navigator = globalThis.navigator, fetcher = globalThis.fetch } = {}) {
    this.location = location; this.navigator = navigator; this.fetcher = fetcher; this.preference = true; this.status = 'idle'; this.version = 0; this.visited = false;
  }
  get enabled() { return this.preference && isPublicHost(this.location) && !['1', 'yes'].includes(this.navigator?.doNotTrack) && this.navigator?.globalPrivacyControl !== true; }
  get statusText() { return !this.preference ? '匿名统计已关闭' : !isPublicHost(this.location) ? '本地试玩不计入后台，正式在线版自动上报' : !this.enabled ? '已按浏览器隐私设置暂停统计' : ({ idle: '等待本次访问', pending: '正在连接统计服务', accepted: '计数接口已响应，入账以后台为准', ignored: '后台忽略了本次计数，请检查 IP 排除设置', failed: '当前网络未连接统计服务，游戏仍可正常玩' }[this.status]); }
  setEnabled(value) { this.preference = !!value; this.version++; if (value) this.start(); }
  start() {
    if (!this.enabled || this.visited) return; this.visited = true;
    this.send({ path: '/western-duel/', title: '理想同学 · 西部快枪手', event: false });
  }
  event(kind, value = '') { if (this.enabled) { this.start(); this.send(analyticEvent(kind, value)); } }
  async send(entry) {
    const version = this.version; if (!this.enabled) return;
    this.status = 'pending'; const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 6500);
    try {
      await Promise.resolve(); if (!this.enabled || version !== this.version) return;
      const r = await this.fetcher(countingURL(entry), { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', keepalive: true, referrerPolicy: 'no-referrer', signal: controller.signal });
      if (version !== this.version) return;
      this.status = r.status === 202 ? 'ignored' : r.status === 200 && r.headers?.get('content-type')?.includes('image/gif') ? 'accepted' : 'failed';
    } catch { if (version === this.version) this.status = 'failed'; } finally { clearTimeout(timer); }
  }
}
