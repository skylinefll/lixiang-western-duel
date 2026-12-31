import { ONLINE_CONFIG } from './online-config.mjs?v=1.11.1';
import { DODGE_RULESET } from './dodge-director.mjs?v=1.11.1';

export const ONLINE_RULES = { dodge: DODGE_RULESET, marksman: 'marksman-v1', duel: 'duo-casual-v1' };
const onlineUUID = () => globalThis.crypto?.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ Math.random() * 16 >> c / 4).toString(16));
const onlineProfile = p => ({ local_id: p.id, name: p.name, avatar: p.avatar });
export class OnlineError extends Error {
  constructor(code, message, httpStatus = 0) { super(message); this.code = code; this.httpStatus = httpStatus; }
}
export class OnlineLeaderboard {
  constructor({ config = ONLINE_CONFIG, fetcher = globalThis.fetch, storage, now = Date.now, onChange = () => {} } = {}) {
    if (!storage) { try { storage = globalThis.localStorage; } catch {} }
    this.config = config; this.fetcher = fetcher; this.storage = storage; this.now = now; this.onChange = onChange;
    this.url = String(config.url || '').replace(/\/$/, ''); this.key = config.publishableKey || '';
    this.namespace = `western-online-v1:${this.url}`; this.pending = this.read('pending', []); this.pending = Array.isArray(this.pending) ? this.pending.slice(-20) : [];
    this.session = this.read('auth', null); this.authenticating = null; this.flushing = null;
    this.status = this.configured ? 'idle' : 'unconfigured'; this.message = this.configured ? '新对局将参与全服排名' : '全服榜暂未开放';
  }
  get configured() { return !/^sb_secret_/.test(this.key) && !!this.key && (/^https:\/\/[^/]+$/.test(this.url) || /^http:\/\/(127\.0\.0\.[1-9]|localhost)(:\d+)?$/.test(this.url)); }
  read(suffix, fallback) { try { return JSON.parse(this.storage.getItem(`${this.namespace}:${suffix}`)) || fallback; } catch { return fallback; } }
  write(suffix, data) { try { this.storage.setItem(`${this.namespace}:${suffix}`, JSON.stringify(data)); } catch {} }
  state(status, message, id = null) { this.status = status; this.message = message; this.onChange({ status, message, id, pending: this.pending.length }); }
  async request(path, body, token) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = { apikey: this.key, 'Content-Type': 'application/json' }; if (token) headers.Authorization = `Bearer ${token}`;
      const fetcher = this.fetcher;
      const response = await fetcher(this.url + path, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new OnlineError(data.code || String(response.status), data.message || '暂时连接不上排行榜', response.status);
      return data;
    } catch (error) { if (error instanceof OnlineError) throw error; throw new OnlineError('network', '网络暂时不可用'); }
    finally { clearTimeout(timer); }
  }
  async identity() {
    if (!this.configured) throw new OnlineError('unconfigured', '全服榜暂未开放');
    if (this.session?.access_token && this.session.expires_at > this.now() / 1000 + 60) return this.session;
    if (this.authenticating) return this.authenticating;
    this.authenticating = (async () => {
      const refresh = this.session?.refresh_token;
      const result = await this.request(refresh ? '/auth/v1/token?grant_type=refresh_token' : '/auth/v1/signup', refresh ? { refresh_token: refresh } : { data: {} });
      if (!result.access_token || !result.refresh_token || !result.user?.id) throw new OnlineError('auth', '游客身份暂时不可用');
      this.session = { access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at || this.now() / 1000 + result.expires_in, user: { id: result.user.id } };
      this.write('auth', this.session); return this.session;
    })().finally(() => this.authenticating = null);
    return this.authenticating;
  }
  async rpc(name, args) { const auth = await this.identity(); return this.request(`/rest/v1/rpc/western_${name}`, args, auth.access_token); }
  async syncProfiles(players) { if (!this.configured || !players.length) return; return this.rpc('profiles', { p_players: players.slice(0, 20).map(onlineProfile) }); }
  begin(mode, players, ticketId = null) {
    const run = { mode, id: ticketId, requestId: onlineUUID(), promise: null };
    if (!this.configured) { run.promise = Promise.resolve(null); return run; }
    run.promise = ticketId ? Promise.resolve(ticketId) : this.syncProfiles(players).then(() => this.rpc('start', { p_mode: mode, p_local_ids: players.map(p => p.id), p_request_id: run.requestId, p_ruleset: ONLINE_RULES[mode] })).then(result => run.id = result.id).catch(() => null);
    return run;
  }
  async finish(run, result) {
    if (!this.configured) { this.state('unconfigured', '全服榜暂未开放，本局已保存在本机'); return; }
    if (!run) { this.state('unranked', '本局未取得联网对局资格，成绩已保存在本机'); return; }
    const id = await run.promise;
    if (!id) { this.state('unranked', '本局开局时未连接后台，成绩已保存在本机'); return; }
    if (!this.pending.some(p => p.id === id)) this.pending.push({ id, result, owner: this.session?.user.id, at: this.now() });
    this.pending = this.pending.slice(-20); this.write('pending', this.pending);
    await this.flush();
    if (this.pending.some(p => p.id === id) && this.status !== 'pending') await this.flush();
    if (this.pending.some(p => p.id === id)) this.state('pending', this.status === 'pending' ? this.message : '成绩等待上传，联网后重试', id);
  }
  async flush() {
    if (!this.configured || !this.pending.length) return;
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      while (this.pending.length) {
        const entry = this.pending[0];
        this.state('sending', '成绩提交中…', entry.id);
        try {
          if (!entry.at || this.now() - entry.at > 23 * 3600_000) throw new OnlineError('expired', '成绩上传已过期');
          const auth = await this.identity();
          if (entry.owner && entry.owner !== auth.user.id) throw new OnlineError('identity', '游客身份已变化');
          const result = await this.rpc('finish', { p_session: entry.id, p_result: entry.result });
          this.pending.shift(); this.write('pending', this.pending);
          this.state('submitted', result.ranked === false ? '本局已记录，获得分数后即可上榜' : result.improved ? '刷新全服个人纪录！' : '本局成绩已提交全服榜', entry.id);
        } catch (error) {
          if (['network', '429', 'P0429', '57014', '408'].includes(error.code) || error.httpStatus >= 500) { this.state('pending', '网络异常，成绩待上传，联网后重试', entry.id); break; }
          if (error.code === 'auth' || this.session?.refresh_token && ['400','401','refresh_token_not_found','refresh_token_already_used'].includes(error.code)) { this.state('pending', '游客身份暂不可用，成绩保留在本机', entry.id); break; }
          this.pending.shift(); this.write('pending', this.pending); this.state('rejected', '本局未通过榜单校验，成绩保留在本机', entry.id);
        }
      }
    })().finally(() => this.flushing = null);
    return this.flushing;
  }
  async board(mode, page, player = null) {
    if (player) await this.syncProfiles([player]);
    return this.rpc('board', { p_mode: mode, p_page: page, p_local_id: player?.id || null, p_ruleset: ONLINE_RULES[mode] });
  }
}
