import { ARCADE_MODES, DodgeGame, MarksmanGame, arcadeStageName, arcadeClamp } from './arcade-rules.mjs?v=1.11.1';
import { ArcadeRenderer } from './arcade-renderer.mjs?v=1.11.1';
import { RelativeSlide, arcadeStick } from './arcade-input.mjs?v=1.11.1';
import { dodgeDifficulty, DODGE_PATTERNS } from './dodge-director.mjs?v=1.11.1';
import { assetURL } from './resources.mjs?v=1.11.1';
import { avatarById } from './catalog.mjs?v=1.11.1';
export function arcadeLifeMarkup(life) {
  const outline = 'M24 4 29.8 16 43 17.9 33.5 27.2 35.7 41 24 34.6 12.3 41 14.5 27.2 5 17.9 18.2 16Z';
  return [0, 1, 2].map(i => `<svg class="life-star${i < life ? '' : ' is-empty'}" viewBox="0 0 48 50" aria-hidden="true"><defs><linearGradient id="courage-gold-${i}" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#fff9d1"/><stop offset=".36" stop-color="#ffe58a"/><stop offset=".65" stop-color="#edb741"/><stop offset="1" stop-color="#bd7626"/></linearGradient></defs><path class="life-star-depth" d="${outline}" transform="translate(0 3)"/><path class="life-star-face" d="${outline}" fill="url(#courage-gold-${i})"/><path class="life-star-light" d="M24 4 24 24 18.2 16ZM5 17.9 24 24 14.5 27.2ZM24 24 24 34.6 12.3 41Z"/><path class="life-star-shade" d="M24 24 43 17.9 33.5 27.2ZM24 24 35.7 41 24 34.6Z"/><path class="life-star-rim" d="${outline}"/><path class="life-star-glint" d="m23 9-4.2 8.8-8.7 1.3"/></svg>`).join('');
}
export class ArcadeController {
  constructor({ images, sound, onHome, onEnd, onBegin = () => {}, onRecords = () => {}, sensitivity = () => 1.25 }) {
    this.root = document.querySelector('#arcade'); this.canvas = this.root.querySelector('canvas'); this.renderer = new ArcadeRenderer(this.canvas, images); this.sound = sound; this.onHome = onHome; this.onEnd = onEnd; this.onBegin = onBegin; this.sensitivity = sensitivity;
    this.get = id => this.root.querySelector(`#${id}`); this.active = false; this.keys = new Set(); this.slide = new RelativeSlide(); this.padAxis = { x: 0, y: 0 }; this.previousPads = new Map(); this.lastNow = 0; this.noticeUntil = 0; this.endedAt = null;
    this.get('arcade-ready').addEventListener('click', () => this.begin());
    this.get('arcade-retry').addEventListener('click', () => { this.onHome(true); });
    this.get('arcade-result-home').addEventListener('click', () => this.leave());
    this.get('arcade-result-rank').addEventListener('click', onRecords);
    this.get('arcade-home').addEventListener('click', () => this.pause('leave'));
    this.get('arcade-pause').addEventListener('click', () => this.pause());
    this.get('arcade-resume').addEventListener('click', () => this.resume());
    this.get('arcade-dialog-close').addEventListener('click', () => this.resume());
    this.get('arcade-exit').addEventListener('click', () => this.leave());
    this.get('arcade-dialog').addEventListener('cancel', e => { e.preventDefault(); this.resume(); });
    this.bindInput();
  }
  start(kind, session) {
    this.stop(); this.active = true; this.kind = kind; this.session = session; this.game = kind === 'dodge' ? new DodgeGame({ motion: this.renderer.motion }) : new MarksmanGame();
    this.endedAt = null; this.reported = false; this.hudLife = null; this.lastPatternNotice = ''; this.patternNoticeAt = -5000; this.renderer.effects = []; this.root.hidden = false; this.root.dataset.activity = kind;
    document.body.classList.add('arcade-active');
    this.canvas.setAttribute('aria-label', kind === 'dodge' ? '子弹时刻战场，按住左右滑动躲避' : '神枪手战场，点击瓶子射击，动物不能打');
    this.get('arcade-mode-name').textContent = ARCADE_MODES[kind].name; this.get('arcade-location').textContent = session.sceneName;
    this.get('arcade-player').textContent = session.name; this.get('arcade-player-image').src = session.avatarURL;
    this.get('arcade-intro-title').textContent = kind === 'dodge' ? '这一次，用走位说话。' : '瓶子能打，朋友要保护。';
    this.get('arcade-intro-en').textContent = ARCADE_MODES[kind].en;
    this.get('arcade-intro-copy').textContent = ARCADE_MODES[kind].intro;
    this.get('arcade-intro-rules').textContent = ARCADE_MODES[kind].rule + ' · 联网新成绩上榜，昵称与形象公开';
    this.get('arcade-control-guide').textContent = kind === 'dodge' ? '按住画面左右滑动 · 手停就停 · 抬手换位置继续滑' : '直接点击瓶子开枪 · 动物身上有「保护我」标记';
    this.get('arcade-desktop-guide').textContent = kind === 'dodge' ? '点射、扫射、缺口弹墙、快慢双层 · 键盘 A/D 或 ← → · 手柄左摇杆' : '鼠标点击 · 方向键 / 摇杆移动准星，空格 / 手柄A开枪';
    this.get('arcade-bottom-title').textContent = kind === 'dodge' ? '←  按住左右滑动，躲开子弹  →' : '瞄准瓶子 · 保护鸟、兔子和小狗';
    this.get('arcade-bottom-detail').textContent = kind === 'dodge' ? '看清地面预警 · 橙边快弹、金边慢弹 · 缺口会换位置' : '漏掉3个瓶子结束，误打动物立即结束';
    this.get('arcade-intro').hidden = false; this.get('arcade-result').hidden = true; this.get('arcade-countdown').hidden = true;
    this.get('arcade-notice').textContent = ''; this.lastNow = performance.now(); this.renderer.resize(); this.game.setViewport(this.renderer.width, this.renderer.height); this.updateHUD();
    this.get('arcade-ready').focus({ preventScroll: true });
  }
  stop() { this.active = false; this.clearInput(); if (this.get('arcade-dialog').open) this.get('arcade-dialog').close(); this.root.hidden = true; document.body.classList.remove('arcade-active'); }
  setMotion(value) { this.renderer.motion = value; if (this.game?.kind === 'dodge') this.game.motion = value; }
  begin() { if (!this.active || !this.game.start()) return; this.onBegin(this.kind, this.session); this.get('arcade-intro').hidden = true; this.sound.unlock(); this.sound.wind(true); this.canvas.focus({ preventScroll: true }); this.lastNow = performance.now(); }
  clearInput() { this.keys.clear(); this.slide.clear(); this.padAxis = { x: 0, y: 0 }; if (this.game?.kind === 'dodge') this.game.axis = 0; }
  pause(kind = 'pause') {
    if (!this.active) return;
    if (this.game.phase === 'idle' || this.game.phase === 'ended') { if (kind === 'leave') this.leave(); return; }
    if (!this.game.pause() && this.game.phase !== 'paused') return;
    this.clearInput(); this.sound.stop(); this.get('arcade-pause-title').textContent = kind === 'leave' ? '要结束本次挑战吗？' : '牛仔，歇一口气。';
    this.get('arcade-pause-copy').textContent = '挑战已暂停。继续时会先倒数，子弹与目标保持暂停前的位置；返回小镇会结束本次挑战。';
    if (!this.get('arcade-dialog').open) this.get('arcade-dialog').showModal();
  }
  resume() { if (!this.active) return; this.get('arcade-dialog').close(); this.clearInput(); this.game.resume(); this.lastNow = performance.now(); this.sound.unlock(); this.sound.wind(true); this.canvas.focus({ preventScroll: true }); }
  leave() { if (this.game && !this.game.result && this.game.phase !== 'idle') { this.game.finish('quit'); this.report(); } this.stop(); this.onHome(false); }
  report() { if (!this.reported && this.game.result) { this.reported = true; this.onEnd(this.kind, this.game.result, this.session); } }
  position(e) { const r = this.canvas.getBoundingClientRect(); return { x: arcadeClamp((e.clientX - r.left) / r.width, 0, 1), y: arcadeClamp((e.clientY - r.top) / r.height, 0, 1), width: r.width }; }
  bindInput() {
    this.canvas.addEventListener('pointerdown', e => {
      if (!this.active || e.button !== 0 || this.game.phase !== 'playing' || this.game.resumeLeft > 0) return;
      this.sound.unlock(); e.preventDefault(); this.canvas.focus({ preventScroll: true });
      if (this.kind === 'dodge') { if (this.slide.down(e.pointerId, e.clientX, performance.now())) this.canvas.setPointerCapture(e.pointerId); }
      else if (e.isPrimary) { const p = this.position(e); this.game.shoot(p.x, p.y); }
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!this.active) return;
      const p = this.position(e);
      if (this.kind === 'dodge') { const move = this.slide.move(e.pointerId, e.clientX, performance.now(), p.width, this.sensitivity()); if (move) this.game.movePointer(move.delta, move.dt); }
      else if (e.isPrimary && this.game.phase === 'playing') this.game.aim = { x: p.x, y: p.y };
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.canvas.addEventListener(type, e => this.slide.up(e.pointerId));
    document.addEventListener('keydown', e => {
      if (!this.active || document.querySelector('#modal')?.open || document.body.classList.contains('portrait-blocked') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (this.game.phase === 'ended' && e.code === 'Space' && e.target.tagName === 'BUTTON') return;
      if (e.code === 'Escape') { e.preventDefault(); if (this.game.phase === 'paused') this.resume(); else this.pause(); return; }
      if (this.get('arcade-dialog').open) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(e.code)) { e.preventDefault(); this.keys.add(e.code); }
      if (e.code === 'Space') { e.preventDefault(); if (e.repeat) return; if (this.game.phase === 'idle') this.begin(); else if (this.kind === 'marksman') this.game.shoot(this.game.aim.x, this.game.aim.y); }
    });
    document.addEventListener('keyup', e => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { if (this.active) this.pause(); });
  }
  pollPad(pad) {
    if (!this.active) return;
    const previous = this.previousPads.get(pad.index) || [], pressed = pad.buttons.map(b => b.pressed), edge = i => pressed[i] && !previous[i]; this.previousPads.set(pad.index, pressed);
    this.padAxis = arcadeStick(pad.axes[0], pad.axes[1]);
    if (pressed[14]) this.padAxis.x = -1; if (pressed[15]) this.padAxis.x = 1; if (pressed[12]) this.padAxis.y = -1; if (pressed[13]) this.padAxis.y = 1;
    if (edge(9)) { this.game.phase === 'paused' ? this.resume() : this.pause(); return; }
    if (edge(1)) { this.game.phase === 'paused' ? this.resume() : this.pause('leave'); return; }
    if (edge(0)) { if (this.game.phase === 'idle') this.begin(); else if (this.game.phase === 'paused') this.resume(); else if (this.game.phase === 'ended') this.onHome(true); else if (this.kind === 'marksman') this.game.shoot(this.game.aim.x, this.game.aim.y); }
  }
  frame(now) {
    if (!this.active) return;
    const dt = Math.min(.20, Math.max(0, (now - this.lastNow) / 1000)); this.lastNow = now; const g = this.game;
    if (g.phase === 'playing' && g.resumeLeft <= 0) {
      const x = (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0) || this.padAxis.x;
      if (this.kind === 'dodge') g.axis = x;
      else { const y = (this.keys.has('ArrowDown') || this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('ArrowUp') || this.keys.has('KeyW') ? 1 : 0) || this.padAxis.y; g.aim.x = arcadeClamp(g.aim.x + x * dt * .62, .02, .98); g.aim.y = arcadeClamp(g.aim.y + y * dt * .62, .22, .94); }
    }
    g.step(dt); const events = g.drainEvents(); this.renderer.feedback(events, g);
    for (const e of events) this.feedback(e, now);
    this.renderer.drawArcade(g, this.session, now); this.updateHUD();
    const count = g.resumeLeft > 0 ? g.resumeLeft : g.phase === 'countdown' ? g.countdown : 0;
    this.get('arcade-countdown').hidden = count <= 0; if (count > 0) this.get('arcade-countdown-number').textContent = String(Math.max(1, Math.ceil(count)));
    if (now > this.noticeUntil) this.get('arcade-notice').textContent = '';
    if (g.result) { this.report(); if (this.endedAt === null) this.endedAt = now; if (now - this.endedAt > 850 && this.get('arcade-result').hidden) this.showResult(); }
  }
  feedback(e, now) {
    const sfx = { ready: 'ready', go: 'cue', launch: 'shot', near: 'whoosh', hurt: 'impact', toss: 'bottle-toss', shot: 'shot', break: 'glass', empty: 'dry', protected: 'fake', 'missed-bottle': 'dry', end: 'lose' }[e.kind]; if (sfx) this.sound.play(sfx);
    let notice = e.kind === 'go' ? this.kind === 'dodge' ? '子弹来了，准备闪避！' : '瞄准瓶子，开始！' : e.kind === 'animal' ? '小动物来了，保护它！' : e.kind === 'warning' && this.game.elapsed < 8 ? '枪口亮起，左右滑开！' : '';
    if (e.kind === 'warning' && e.pattern && this.game.elapsed >= 8 && this.lastPatternNotice !== e.pattern && now - this.patternNoticeAt > 2400) { notice = { tap: '追步点射 · 连续移动！', sweep: '左右扫射 · 注意换向！', wall: '缺口弹墙 · 找准空隙！', layers: '快慢双层 · 看清先后！' }[e.pattern]; this.lastPatternNotice = e.pattern; this.patternNoticeAt = now; }
    if (notice) { this.get('arcade-notice').textContent = notice; this.noticeUntil = now + 1300; }
  }
  updateHUD() {
    const g = this.game; this.get('arcade-score').textContent = String(g.score); this.get('arcade-time').textContent = `${g.elapsed.toFixed(1)} s`;
    if (this.hudLife !== g.life) { this.hudLife = g.life; this.get('arcade-lives').innerHTML = arcadeLifeMarkup(g.life); this.get('arcade-lives').setAttribute('aria-label', `剩余${g.life}颗勇气星`); }
    this.get('arcade-stage').textContent = this.kind === 'dodge' ? `${dodgeDifficulty(g.elapsed).title} · ${DODGE_PATTERNS[g.wave?.pattern] || '准备'}` : arcadeStageName(g.elapsed); this.get('arcade-secondary').textContent = this.kind === 'dodge' ? `躲过 ${g.dodged} 发 · 第 ${g.waveCount} 波` : `击碎 ${g.broken} 瓶 · ${g.combo} 连击`;
  }
  showResult() {
    const r = this.game.result; this.sound.wind(false); this.clearInput();
    const dodge = this.kind === 'dodge', newBest = r.score > (this.session.previousBest || 0), protectedAnimal = r.reason === 'animal';
    this.get('arcade-result-title').textContent = protectedAnimal ? '保护小伙伴！' : !r.score ? '热身完成，再来！' : dodge ? r.score >= 300 ? '闪避高手！' : '这身走位，够牛仔！' : r.score >= 300 ? '小镇神枪手！' : '神枪手，初露锋芒！';
    this.get('arcade-result-bubble-title').textContent = protectedAnimal ? '看准瓶子，再扣扳机。' : newBest ? '漂亮！刷新个人最高分！' : '好戏未完，下一局见！';
    this.get('arcade-result-copy').textContent = protectedAnimal ? '鸟、兔子和小狗都是朋友，要好好保护。' : dodge ? '脚步再轻一点，子弹就追不上你。' : '稳住准星，下一只飞瓶等你来挑战。';
    this.get('arcade-result-en').textContent = ARCADE_MODES[this.kind].en + ' · CHALLENGE COMPLETE';
    this.get('arcade-result-avatar').src = assetURL(`assets/${this.session.avatar}-${protectedAnimal || !r.score ? 'lose' : 'win'}.webp`);
    this.get('arcade-result-avatar').alt = `${this.session.name}的结算形象`;
    this.get('arcade-result-speaker').textContent = `${this.session.name} · ${avatarById(this.session.avatar).title}`;
    this.get('arcade-result-score').textContent = String(r.score); this.get('arcade-result-player').textContent = `${this.session.name} · ${ARCADE_MODES[this.kind].name}`;
    this.get('arcade-result-stat-label').textContent = dodge ? '生存时间' : '命中率';
    this.get('arcade-result-stat').innerHTML = `${dodge ? r.seconds.toFixed(1) : r.accuracy}<small>${dodge ? '秒' : '%'}</small>`;
    this.get('arcade-personal-best').textContent = String(this.session.personalBest ?? Math.max(r.score, this.session.previousBest || 0));
    this.get('arcade-result-metric1').textContent = this.kind === 'dodge' ? `躲过 ${r.dodged} 发` : `击碎 ${r.broken} 瓶`;
    this.get('arcade-result-metric2').textContent = this.kind === 'dodge' ? `擦弹 ${r.nearMisses} 次` : `开枪 ${r.shots} 次`;
    this.get('arcade-result-metric3').textContent = `最高连击 ${r.bestCombo}${dodge ? '' : ` · ${r.seconds.toFixed(1)} 秒`}`;
    this.get('arcade-result').hidden = false; this.get('arcade-retry').focus({ preventScroll: true });
  }
}
