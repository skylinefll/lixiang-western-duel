import { Duel, SCENES } from './duel.mjs?v=1.11.1';
import { CinematicRenderer } from './cinematics.mjs?v=1.11.1';
import { AudioSystem, DEFAULT_MUSIC_VOLUME, musicVolumeFromSave } from './audio-system.mjs?v=1.11.1';
import { assetURL } from './resources.mjs?v=1.11.1';
import { presentation, REVEAL_DELAY } from './presentation.mjs?v=1.11.1';
import { AVATARS, FRAME_NAMES, avatarById, validAvatar, SceneShuffle, cleanName, escapeHTML, recordBest } from './catalog.mjs?v=1.11.1';
import { Analytics } from './analytics.mjs?v=1.11.1';
import { createAudioRound, roundAudioEvents } from './audio-cues.mjs?v=1.11.1';
import { PlayerRoster } from './players.mjs?v=1.11.1';
import { WILDLIFE_KEYS, makeDistractionPlan } from './distractions.mjs?v=1.11.1';
import { ArcadeController } from './arcade-controller.mjs?v=1.11.1';
import { ARCADE_MODES, recordArcadeBest } from './arcade-rules.mjs?v=1.11.1';
import { OnlineLeaderboard } from './online.mjs?v=1.11.1';
import { PLAY_URL } from './play-link.mjs?v=1.11.1';
import { SOLO_ACTIVITIES, worldEntryRoute, worldPlayersReady } from './entry-flow.mjs?v=1.11.1';
import { loadAssetQueue, needsLandscape, requestLandscape } from './loading.mjs?v=1.11.1';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const STORAGE = 'lixiang-western-duel-v1';
const defaultStats = () => ({ best: null, matches: 0, wins: 0, sceneWins: {}, sceneBest: {}, pending: null, leaderboard: [] });
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}; } catch {}
const stats = { ...defaultStats(), ...(saved.stats || {}) };
if (!stats.sceneWins || typeof stats.sceneWins !== 'object') stats.sceneWins = {};
if (!stats.sceneBest || typeof stats.sceneBest !== 'object') stats.sceneBest = {};
let scene = SCENES.some(v => v.id === saved.scene) ? saved.scene : 'town';
let mode = saved.mode === 'duo' ? 'duo' : 'solo';
let activity = ['duel', 'dodge', 'marksman'].includes(saved.activity) ? saved.activity : 'dodge';
let homePage = 'welcome';
let boardActivity = activity, arcade;
const playerMode = () => mode;
const options = { sound: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, difficulty: 'easy', avatars: ['hero', 'rival'], nickname: '牛仔同学', musicVolume: DEFAULT_MUSIC_VOLUME, sfxVolume: .82, analytics: true, ...(saved.options || {}) };
if (!['easy', 'normal'].includes(options.difficulty)) options.difficulty = 'easy';
options.avatars = [0, 1].map(p => validAvatar(options.avatars?.[p]) ? options.avatars[p] : p ? 'rival' : 'hero');
options.nickname = cleanName(options.nickname);
options.musicVolume = musicVolumeFromSave(saved.options); options.musicMixVersion = 2;
options.sfxVolume = Number.isFinite(options.sfxVolume) ? Math.max(0, Math.min(1, options.sfxVolume)) : .82;
options.swipeSensitivity = Number.isFinite(options.swipeSensitivity) ? Math.max(.65, Math.min(1.8, options.swipeSensitivity)) : 1.25;
stats.arcadeBoards = Array.isArray(stats.arcadeBoards) ? stats.arcadeBoards.filter(e => ['dodge', 'marksman'].includes(e.mode) && /^p-[a-zA-Z0-9-]{1,96}$/.test(e.playerId) && Number.isFinite(e.score) && e.score > 0) : [];
stats.leaderboard = Array.isArray(stats.leaderboard) ? stats.leaderboard.filter(e => Number.isFinite(e.time) && e.time >= 80 && e.time <= 3500).map(e => ({ ...e, name: cleanName(e.name), avatar: validAvatar(e.avatar) ? e.avatar : 'hero' })) : [];
if (!stats.leaderboard.length && Number.isFinite(stats.best) && stats.best >= 80) stats.leaderboard = recordBest([], { time: stats.best, name: options.nickname, avatar: options.avatars[0], difficulty: options.difficulty, scene, date: Date.now() });
let boardPage = 0, profilePage = 0, boardRequest = 0;
const roster = new PlayerRoster(saved.players || {});
const online = new OnlineLeaderboard({ onChange: event => {
  if (event.id && arcade?.session?.remoteRun?.id === event.id) $('#arcade-online-status').textContent = event.message;
  if (event.id && engine?.remoteRun?.id === event.id) $('#duel-online-status').textContent = event.message;
} });
window.addEventListener('online', () => { online.flush(); if (modalKind === 'records') renderBoard(); });
function submitOnline(run, result, target) {
  const node = $(target); node.textContent = online.configured ? '成绩提交中…' : '全服榜暂未开放，本局已保存在本机';
  const isCurrent = () => (target === '#arcade-online-status' ? arcade?.session?.remoteRun : engine?.remoteRun) === run;
  online.finish(run, result).then(() => { if (isCurrent() && !run?.id) node.textContent = online.message; })
    .catch(() => { if (isCurrent()) node.textContent = '成绩保留在本机，请稍后查看全服榜'; });
}
let profileDraft = null, profileSide = 0, profileEditId = null, profileFormAvatar = 'hero', profileContinuation = null;
const sceneBag = new SceneShuffle(SCENES.map(s => s.id), { last: stats.shuffle?.last || scene, remaining: stats.shuffle?.remaining || [] });
let engine = null, screen = 'home', renderer, loaded = false, bootEntered = false, portraitBlocked = false, lastPhase = '', handledResult = null, lastFake = false;
let paused = false, resumeUntil = 0, modalKind = '', raf = null, toastTimer = 0, lastPadPoll = 0, lastFrame = 0;
let resultReveal = false, audioRound = createAudioRound(), storageWarned = false;
const sound = new AudioSystem({ preload: false }); sound.setLevels(options.musicVolume, options.sfxVolume); sound.setMuted(!options.sound);
const analytics = new Analytics(); analytics.setEnabled(options.analytics);
const padPrevious = new Map();
const images = {};
const sceneData = () => SCENES.find(v => v.id === scene);
const names = () => { const ids = engine?.playerIds || roster.getIds(mode); return mode === 'duo' ? [0, 1].map(p => roster.get(ids[p])?.name || (p ? '右边玩家' : '左边玩家')) : [roster.get(ids[0])?.name || '我的牛仔', avatarById(engine?.avatars?.[1] || options.avatars[1]).name]; };

function syncPlayers() {
  const ids = roster.getIds(playerMode());
  for (const p of playerMode() === 'duo' ? [0, 1] : [0]) if (roster.get(ids[p])) options.avatars[p] = roster.get(ids[p]).avatar;
  if (roster.current) options.nickname = roster.current.name;
}
syncPlayers();

function toast(message) {
  $('#toast').textContent = message; $('#toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3600);
}
function persist() {
  stats.shuffle = sceneBag.snapshot();
  try { localStorage.setItem(STORAGE, JSON.stringify({ stats, scene, mode, activity, options, players: roster.serialize() })); }
  catch { if (!storageWarned) { storageWarned = true; toast('本机存档暂时不可用，本次仍可继续游玩'); } }
}
function savePending() {
  if (!engine || engine.phase === 'matchEnd') stats.pending = null;
  else stats.pending = { mode, scene, difficulty: options.difficulty, score: [...engine.score], avatars: [...(engine.avatars || options.avatars)], playerIds: [...engine.playerIds], afterRound: engine.phase === 'roundEnd' || !!engine.pendingAdvance, onlineTicket: engine.remoteRun?.id || null, round: Math.max(0, engine.round - (['ready', 'waiting', 'signal'].includes(engine.phase) ? 1 : 0)) };
  persist();
}
function updateSoundUI() {
  $$('.sound-toggle').forEach(b => { b.classList.toggle('is-muted', !options.sound); b.setAttribute('aria-label', options.sound ? '关闭声音' : '开启声音'); b.setAttribute('aria-pressed', String(options.sound)); });
  document.body.classList.toggle('reduced-motion', !options.motion);
  if (renderer) renderer.motion = options.motion;
  arcade?.setMotion(options.motion);
}
function updateHome() {
  const selected = sceneData();
  $('#home-art').style.backgroundImage = `url('${assetURL(selected.image)}')`;
  $('#scene-watermark').innerHTML = selected.en.split(' ').join('<br>') + '.';
  $('#welcome').hidden = homePage !== 'welcome'; $('#solo-menu').hidden = homePage !== 'solo-menu';
  $('#home').dataset.page = homePage;
  $('#hero-mascot').src = assetURL(`assets/${roster.current?.avatar || 'hero'}-idle.webp`); $('#hero-mascot').alt = avatarById(roster.current?.avatar || 'hero').name;
  $('#hero-title').textContent = avatarById(roster.current?.avatar || 'hero').title;
  $('#player-button-title').textContent = '我的角色';
  $('#player-name-display').textContent = roster.current ? `${roster.current.name} · 管理名字与形象` : '创建名字，开启你的西部冒险';
  $('#solo-player-name').textContent = roster.current?.name || '选择角色';
  $('#solo-avatar').src = assetURL(`assets/${roster.current?.avatar || 'hero'}-idle.webp`);
  $('#best-home').textContent = roster.players.length ? `${roster.players.length} 位小镇居民 · 联网新成绩参与全服榜` : '准备好你的第一场冒险';
  $$('[data-entry], [data-solo-mode]').forEach(b => b.disabled = !loaded || !bootEntered || portraitBlocked);
}
function showSoloMenu() {
  homePage = 'solo-menu'; mode = 'solo'; if (!SOLO_ACTIVITIES.includes(activity)) activity = 'dodge';
  sound.setContext('menu');
  syncPlayers(); updateHome(); persist(); window.scrollTo(0, 0); $('#solo-menu [data-solo-mode]').focus({ preventScroll: true });
}
function enterWorld(kind) {
  if (!loaded || !bootEntered || portraitBlocked) return;
  const route = worldEntryRoute(kind, roster); mode = route.mode; if (route.activity) activity = route.activity;
  syncPlayers(); sound.unlock(); sound.play('click'); persist(); updateHome();
  if (route.next === 'players') openPlayers(route.afterPlayers); else showSoloMenu();
}
function chooseSoloMode(kind) {
  if (!SOLO_ACTIVITIES.includes(kind) || !loaded) return;
  mode = 'solo'; activity = kind;
  if (!roster.current) { openPlayers('solo-menu'); return; }
  analytics.event('activity', kind); persist(); launchArcade();
}
function validPending() {
  const p = stats.pending;
  if (p?.playerIds && (!Array.isArray(p.playerIds) || p.playerIds.length !== 2 || !roster.get(p.playerIds[0]) || mode === 'duo' && (!roster.get(p.playerIds[1]) || p.playerIds[0] === p.playerIds[1]) || p.playerIds.some((id, i) => id !== roster.getIds(mode)[i]))) return null;
  return p && p.mode === mode && p.scene === scene && p.difficulty === options.difficulty && Array.isArray(p.score) && p.score.length === 2 && p.score.every(n => Number.isInteger(n) && n >= 0 && n < 2) && Number.isInteger(p.round) && p.round >= 0 && p.round < 1000 ? p : null;
}
function launchArcade() {
  if (!loaded || !SOLO_ACTIVITIES.includes(activity)) return; if (!roster.current) { openPlayers('solo-menu'); return; }
  syncPlayers(); const p = roster.current, nextScene = sceneBag.next(), challengeScene = SCENES.find(s => s.id === nextScene) || SCENES[0];
  $('#home').hidden = true; $('#game').hidden = true; screen = 'arcade'; engine = null;
  sound.unlock(); sound.play('click'); sound.setContext('arcade', challengeScene.id); sound.wind(true);
  arcade.start(activity, { playerId: p.id, name: p.name, avatar: p.avatar, previousBest: p.challenges[activity].bestScore, avatarURL: assetURL(`assets/${p.avatar}-idle.webp`), scene: challengeScene.id, sceneName: challengeScene.name });
  analytics.event('challenge-start', activity); analytics.event('scene', challengeScene.id); persist(); scheduleFrame();
}
function updateScore() {
  for (const p of [0, 1]) $(`#${p ? 'right' : 'left'}-score`).innerHTML = [0, 1].map(i => `<span class="score-dot ${engine.score[p] > i ? 'won' : ''}"><svg><use href="#i-star"/></svg></span>`).join('');
  $('#round-label').textContent = engine.round ? `第 ${engine.round} 回合` : '准备对决';
}
function showSignal(main, caption, detail, cls = '') {
  const area = $('#signal-area'); area.className = 'signal-area' + (cls ? ` ${cls}` : '');
  if ($('#signal-main').textContent !== main) $('#signal-main').textContent = main;
  $('#signal-caption').textContent = caption; $('#signal-detail').textContent = detail;
}
function setupArena() {
  const n = names(), s = sceneData();
  $('#location-name').textContent = s.name; $('#location-en').textContent = s.en;
  $('#left-name').textContent = n[0]; $('#right-name').textContent = n[1];
  $('#left-key').textContent = mode === 'duo' ? '点击 / A 键' : '点击 / 空格键';
  $('#right-key').textContent = mode === 'duo' ? '点击 / L 键' : '正在等你';
  $('#right-fire-text').textContent = mode === 'duo' ? '开火' : '警长就位';
  $('#fire-right').classList.toggle('ai', mode === 'solo'); $('#fire-right').disabled = mode === 'solo';
  $('#ready-hint').textContent = mode === 'duo' ? '两人准备好后，任意一方点击开始' : '点击开火区 / 空格键，也可以准备';
  $('#bottom-reminder').innerHTML = `${s.fake ? '别被假口令骗了' : '只等「开火！」'}<small>抢跑会输掉这一回合</small>`;
  $('#round-result').hidden = true; $('#round-setup').hidden = false;
  showSignal('准备好了吗？', 'READY, LITTLE COWBOY?', '等真正的「开火」信号，再按下扳机');
  updateScore();
}
function startMatch({ resume = true } = {}) {
  if (!loaded) return;
  if (mode !== 'duo' || activity !== 'duel') { enterWorld('solo'); return; }
  if (mode === 'duo' ? !roster.duoReady : !roster.current) { openPlayers('duel'); return; }
  syncPlayers();
  sound.unlock(); sound.play('click'); sound.wind(true);
  const p = resume ? validPending() : null;
  if (p) scene = p.scene; else scene = sceneBag.next();
  engine = new Duel({ mode, scene, difficulty: options.difficulty });
  engine.playerIds = roster.getIds(mode);
  engine.remoteRun = p?.onlineTicket ? online.begin('duel', engine.playerIds.map(id => roster.get(id)), p.onlineTicket) : null;
  engine.cloudEligible = !p || !!p.onlineTicket || p.round === 0 && p.score.every(n => n === 0) && !p.afterRound;
  $('#duel-online-status').textContent = '';
  const rivals = AVATARS.filter(a => a.id !== options.avatars[0]);
  engine.avatars = p?.avatars?.length === 2 ? p.avatars.map(a => validAvatar(a) ? a : 'hero') : [options.avatars[0], mode === 'duo' ? options.avatars[1] : rivals[Math.floor(Math.random() * rivals.length)].id];
  if (p) { engine.score = [...p.score]; engine.round = p.round; engine.pendingAdvance = !!p.afterRound; }
  sound.setContext('duel', scene); analytics.event(p ? 'match-resume' : 'match-start', `${mode}-${options.difficulty}`);
  screen = 'game'; paused = false; resumeUntil = 0;
  $('#home').hidden = true; $('#game').hidden = false;
  handledResult = null; resultReveal = false; audioRound = createAudioRound(); lastPhase = ''; lastFake = false;
  setupArena(); renderer.resize(); savePending(); scheduleFrame();
  $('#ready-round').focus({ preventScroll: true });
}
function beginRound({ preserveScene = false } = {}) {
  if (paused || resumeUntil || !engine || !['idle', 'roundEnd'].includes(engine.phase)) return;
  if (!preserveScene && (engine.phase === 'roundEnd' || engine.pendingAdvance)) { scene = sceneBag.next(); engine.scene = scene; engine.pendingAdvance = false; setupArena(); }
  if (!engine.start(performance.now())) return;
  if (!engine.remoteRun && engine.cloudEligible) {
    engine.remoteRun = online.begin('duel', engine.playerIds.map(id => roster.get(id)));
    const activeEngine = engine; engine.remoteRun.promise.then(() => { if (engine === activeEngine) savePending(); });
  }
  engine.distractions = makeDistractionPlan(engine.round);
  sound.unlock(); sound.setScene(scene); sound.wind(true); sound.play('ready');
  if (!preserveScene) { analytics.event('round-start', mode); analytics.event('scene', scene); }
  handledResult = null; resultReveal = false; audioRound = createAudioRound(); lastPhase = ''; lastFake = false;
  $('#round-setup').hidden = true; $('#round-result').hidden = true; updateScore(); savePending();
}
function fire(player) {
  if (!engine || screen !== 'game' || paused || resumeUntil || $('#modal').open) return;
  sound.unlock();
  if (engine.phase === 'idle') { beginRound(); return; }
  const accepted = engine.fire(player, performance.now());
  if (accepted) sound.play('draw');
}
function home() {
  if (engine && screen === 'game') savePending();
  arcade?.stop();
  screen = 'home'; engine = null; paused = false; resumeUntil = 0; sound.wind(false);
  sound.setContext('menu', 'home'); homePage = 'welcome';
  $('#home').hidden = false; $('#game').hidden = true;
  if ($('#modal').open) $('#modal').close(); modalKind = '';
  updateHome(); window.scrollTo(0, 0); $('#start-game').focus({ preventScroll: true });
}
function recordRound() {
  const r = engine.result;
  if (!r || handledResult === r) return;
  handledResult = r;
  roster.recordRound(mode, engine.playerIds, r);
  if (r.reason === 'shot') {
    const time = r.times[0];
    if (time !== null && Number.isFinite(time) && time >= 0 && mode === 'solo') {
      stats.best = stats.best === null ? time : Math.min(stats.best, time);
      const key = `${scene}-${options.difficulty}`;
      stats.sceneBest[key] = stats.sceneBest[key] === undefined ? time : Math.min(stats.sceneBest[key], time);
      stats.leaderboard = recordBest(stats.leaderboard, { playerId: engine.playerIds[0], name: names()[0], avatar: engine.avatars[0], time, scene, difficulty: options.difficulty, date: Date.now() });
    }
  }
  if (r.matchOver) {
    roster.recordMatch(mode, engine.playerIds, r.winner, engine.score);
    submitOnline(engine.remoteRun, { winner: r.winner, score: [...engine.score] }, '#duel-online-status');
    stats.matches++;
    if (mode === 'solo' && r.winner === 0) stats.wins++;
    stats.pending = null;
    analytics.event('match-finish', mode === 'duo' ? 'duo' : r.winner === 0 ? 'solo-win' : 'solo-lose');
  }
  if (mode === 'solo' && r.winner === 0) stats.sceneWins[scene] = (stats.sceneWins[scene] || 0) + 1;
  analytics.event('round-finish', r.reason === 'early' ? 'early' : r.winner < 0 ? 'draw' : 'shot');
  savePending();
  showSignal(r.reason === 'early' ? '哎呀，抢跑了！' : r.winner < 0 ? '不分上下！' : '砰！', r.reason === 'early' ? 'TOO SOON, COWBOY' : 'BANG!', '');
}
function showResult() {
  const r = engine.result, n = names(), won = r.winner === 0, duo = mode === 'duo';
  resultReveal = true; sound.wind(false); updateScore();
  const title = r.winner < 0 ? '这一枪，不分上下' : r.matchOver ? duo ? `${n[r.winner]}获胜！` : won ? '你就是小镇快枪手！' : '对手略胜一筹' : r.reason === 'early' ? '哎呀，抢跑啦！' : duo ? `${n[r.winner]}更快！` : won ? '漂亮的一枪！' : '再快一点点！';
  $('#result-title').textContent = title;
  const featuredPlayer = r.winner < 0 ? 0 : r.winner;
  $('#result-kicker').textContent = `${sceneData().name} · ${r.matchOver ? '全场结算' : `第 ${engine.round} 回合`}`;
  $('#result-bubble-title').textContent = r.winner < 0 ? '两位牛仔，旗鼓相当。' : r.reason === 'early' ? '耐心，也是好枪法。' : '稳稳等到信号，果断出手！';
  $('#result-avatar').src = assetURL(`assets/${engine.avatars[featuredPlayer]}-${r.winner < 0 ? 'idle' : 'win'}.webp`);
  $('#result-avatar').alt = `${n[featuredPlayer]}的结算形象`;
  $('#result-avatar-secondary').src = assetURL(`assets/${engine.avatars[1 - featuredPlayer]}-${r.winner < 0 ? 'idle' : 'lose'}.webp`);
  $('#result-avatar-secondary').alt = `${n[1 - featuredPlayer]}的结算形象`;
  $('#result-avatar').closest('figure').classList.toggle('is-draw', r.winner < 0);
  $('#result-speaker').textContent = r.winner < 0 ? `${n[0]} × ${n[1]}` : `${n[featuredPlayer]} · ${r.matchOver ? '本场胜者' : '本回合胜者'}`;
  $('#result-ribbon').textContent = r.matchOver ? 'THE DUEL IS SETTLED' : r.winner < 0 ? 'A PERFECT DRAW' : r.reason === 'early' ? 'PATIENCE IS A SUPERPOWER' : 'QUICK HANDS, BRAVE HEART';
  $('#result-description').textContent = r.reason === 'early' ? `${duo ? n[r.offender] : r.offender === 0 ? '你' : '警长'}提前出枪，本回合对方得一颗星。` : r.reason === 'timeout' ? '两位牛仔都太沉得住气啦，这回合重新比过。' : r.winner < 0 ? '出枪相差不超过 20 毫秒，本回合双方不得分。' : won && !duo ? '稳稳等到信号，再果断出手。好样的！' : '深呼吸，稳住手指，下一枪还有机会。';
  $('#result-left-name').textContent = n[0]; $('#result-right-name').textContent = n[1];
  for (const p of [0, 1]) { const t = r.times[p]; $(`#result-${p ? 'right' : 'left'}-time`).innerHTML = r.reason === 'early' && r.offender === p ? '抢跑' : t === null ? '—' : `${Math.round(t)}<small>ms</small>`; }
  $('#result-score').textContent = `${engine.score[0]}  :  ${engine.score[1]}`;
  $('#next-round').innerHTML = `${r.matchOver ? '再来一场' : '下一回合'} <svg><use href="#i-arrow"/></svg>`;
  $('#result-footnote').textContent = r.matchOver ? won && !duo ? '警长星已收入本机战绩' : '本场已结束 · 先赢两回合获胜' : '先获得两颗警长星的一方获胜';
  $('#round-result').hidden = false;
  $('#next-round').focus({ preventScroll: true });
}
function advance() {
  if (!engine?.result) return;
  const r = engine.result;
  if (!r.matchOver) { beginRound(); return; }
  stats.pending = null; persist(); startMatch({ resume: false });
}
function pauseGame(kind = 'pause') {
  if (screen !== 'game' || !engine) return;
  if (!paused) { paused = true; engine.pause(performance.now()); }
  resumeUntil = 0; sound.stop(); showModal(kind);
}
function resumeGame() {
  $('#modal').close(); modalKind = '';
  if (!engine || screen !== 'game') return;
  // Restart the unpredictable wait after interruption; never resume into an unseen cue.
  if (['ready', 'waiting', 'signal'].includes(engine.phase)) {
    engine.round--; engine.phase = 'idle'; engine.result = null; engine.pausedAt = null;
    paused = false; resumeUntil = 0; beginRound({ preserveScene: true });
  } else { engine.resume(performance.now()); paused = false; sound.unlock(); if (!engine.result) sound.wind(true); }
  scheduleFrame();
}
function closeModal() {
  sound.cancelPreview();
  profileContinuation = null;
  if (screen === 'game' && paused) resumeGame();
  else { $('#modal').close(); modalKind = ''; }
}
function pageControls(kind, page, count) {
  const pages = Math.max(1, Math.ceil(count / 2));
  return `<nav class="list-pages" aria-label="${kind === 'players' ? '玩家' : '排行榜'}翻页"><button data-page-kind="${kind}" data-page-step="-1" ${page === 0 ? 'disabled' : ''} aria-label="上一页">← 上一页</button><span aria-live="polite">${page + 1} / ${pages}</span><button data-page-kind="${kind}" data-page-step="1" ${page >= pages - 1 ? 'disabled' : ''} aria-label="下一页">下一页 →</button></nav>`;
}
function arrangePlayerPicker() {
  const content = $('#modal-content'), picker = document.createElement('div');
  picker.className = 'player-picker';
  const list = content.querySelector('.player-list');
  list.before(picker);
  if (content.querySelector('.duel-player-slots')) picker.append(content.querySelector('.duel-player-slots'));
  picker.append(content.querySelector('.player-section-heading'), list);
  const cards = [...list.querySelectorAll('.player-card')];
  profilePage = Math.min(profilePage, Math.max(0, Math.ceil(cards.length / 2) - 1));
  cards.forEach((card, i) => card.hidden = Math.floor(i / 2) !== profilePage);
  if (cards.length > 2) picker.insertAdjacentHTML('beforeend', pageControls('players', profilePage, cards.length));
}
function arrangeSettings() {
  const content = $('#modal-content');
  const groups = [
    ['声音', ['.audio-audition', '#setting-sound', '#setting-music', '#setting-sfx']],
    ['操作', ['#setting-swipe', '#setting-motion', '.gamepad-note']],
    ['统计', ['#setting-analytics', '.analytics-status']],
  ];
  content.querySelector('h2').insertAdjacentHTML('afterend', `<div class="settings-tabs board-tabs" role="group" aria-label="设置分类">${groups.map(([name], i) => `<button data-settings-page="${i}" aria-pressed="${i === 0}">${name}</button>`).join('')}</div>`);
  for (const [i, [, selectors]] of groups.entries()) {
    const page = document.createElement('div'); page.className = 'settings-page'; page.dataset.settingsPanel = String(i); page.hidden = i !== 0;
    for (const selector of selectors) { const node = content.querySelector(selector); if (node) page.append(node.closest('.settings-row') || node); }
    content.querySelector('[data-action="close"]').before(page);
  }
  content.insertAdjacentHTML('beforeend', '<p class="settings-author">作者：无聊的风铃</p>');
}
function globalBoardRow(p) {
  const duelBoard = boardActivity === 'duel';
  return `<div class="board-row"><span class="board-place ${p.rank <= 3 ? 'top' : ''}">${String(p.rank).padStart(2, '0')}</span><img class="board-avatar" src="${assetURL(`assets/${avatarById(p.avatar).id}-idle.webp`)}" alt="角色形象"><span class="board-person"><strong>${escapeHTML(p.name)}</strong><small>${duelBoard ? `${p.losses} 负 · 胜率 ${p.win_rate}%` : `${Number(p.seconds).toFixed(1)} 秒 · ${boardActivity === 'dodge' ? `连击 ${p.best_combo}` : `命中率 ${p.accuracy}%`}`}</small></span><span class="board-time">${duelBoard ? p.wins : p.score}<small>${duelBoard ? '胜' : '分'}</small></span></div>`;
}
async function renderBoard() {
  const request = ++boardRequest, selectedMode = boardActivity;
  $$('[data-board-activity]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.boardActivity === boardActivity)));
  $('#board-rows').innerHTML = '<div class="board-empty" role="status">正在连接全服榜…</div>';
  $('#board-pages').innerHTML = ''; $('#board-summary').textContent = '';
  const player = boardActivity === 'duel' ? roster.get(roster.duoIds[0]) || roster.current : roster.current;
  $('#board-self').textContent = player ? `${player.name} · 尚未上榜` : '选择角色后可查看我的排名';
  $('#board-note').textContent = '昵称、形象与成绩会公开展示；游客身份保存在本机，换设备暂不互通。';
  try {
    await online.flush();
    const data = await online.board(selectedMode, boardPage, player);
    if (request !== boardRequest || modalKind !== 'records' || !$('#board-rows')) return;
    boardPage = data.page;
    $('#board-rows').innerHTML = data.rows.length ? data.rows.map(globalBoardRow).join('') : '<div class="board-empty">全服榜等你留下第一笔！<br>联网完成新对局即可上榜。</div>';
    $('#board-pages').innerHTML = data.pages > 1 ? pageControls('board', data.page, data.pages * 2) : '';
    $('#board-summary').textContent = `${data.total} 位上榜角色 · 展示前 100 名`;
    $('#board-self').textContent = data.self ? `我的排名：第 ${data.self.rank} 名 · ${data.self.name} · ${selectedMode === 'duel' ? `${data.self.wins} 胜 ${data.self.losses} 负` : `${data.self.score} 分`}` : player ? `${player.name} · 尚未上榜` : '选择角色后可查看我的排名';
    $('#board-note').textContent = selectedMode === 'duel' ? '同屏休闲胜负榜 · 胜场优先、负场少优先；同组合每天最多计 20 场。' : `每角色保留最高分；同分按${selectedMode === 'marksman' ? '命中率、' : ''}生存时间排序。仅统计联网新对局。`;
  } catch (error) {
    if (request !== boardRequest || modalKind !== 'records' || !$('#board-rows')) return;
    $('#board-rows').innerHTML = `<div class="board-empty" role="status">${online.configured ? '全服榜暂时连接不上' : '全服榜暂未开放'}<br>本机战绩照常保存，可以继续玩。</div>`;
    $('#board-summary').textContent = online.pending.length ? `${online.pending.length} 场成绩等待上传` : '联网后可点刷新重试';
  }
}
function openPlayers(continuation = null) {
  profilePage = 0;
  profileContinuation = continuation;
  profileDraft = { soloId: roster.soloId, duoIds: [...roster.duoIds] };
  if (playerMode() === 'duo' && roster.players.length === 1 && !profileDraft.duoIds.some(Boolean)) profileDraft.duoIds[0] = roster.players[0].id;
  profileSide = profileDraft.duoIds[0] ? 1 : 0;
  profileEditId = null; profileFormAvatar = options.avatars[0];
  modalKind = 'profile'; $('#modal').dataset.kind = 'profile'; $('#modal').classList.add('players-modal');
  $('#modal-eyebrow').textContent = 'YOUR NAME, YOUR FRONTIER';
  renderPlayers(); if (!$('#modal').open) $('#modal').showModal();
  if (!roster.players.length || playerMode() === 'duo' && roster.players.length < 2) $('#player-name-input').focus();
}
function renderPlayers(draftName = '') {
  const duo = playerMode() === 'duo', selectedId = duo ? profileDraft.duoIds[profileSide] : profileDraft.soloId;
  const ready = worldPlayersReady(playerMode(), roster, profileDraft);
  const edit = roster.get(profileEditId);
  $('#modal-content').innerHTML = `<h2>${duo ? '今天，谁和谁决斗？' : '牛仔，报上你的名字'}</h2><p class="player-intro">${duo ? '左右各选一位玩家。每个人都有自己的名字、形象和战绩。' : '创建自己的玩家档案，以后点名字就能继续。'}<br><small>角色保存在本机；联网新成绩参与全服榜，昵称与形象公开。</small></p>
  ${duo ? `<div class="duel-player-slots">${[0, 1].map(side => { const p = roster.get(profileDraft.duoIds[side]); return `<button class="duel-player-slot" data-profile-side="${side}" aria-pressed="${profileSide === side}"><span>${side ? '右边 · L 键' : '左边 · A 键'}</span><strong>${escapeHTML(p?.name || '点击选择玩家')}</strong><small>${p ? avatarById(p.avatar).name : '也可以在下面创建'}</small></button>`; }).join('')}<span class="duel-slot-vs">VS</span></div>` : ''}
  <div class="player-section-heading"><strong>${duo ? `正在选择${profileSide ? '右边' : '左边'}玩家` : '选择已有玩家'}</strong><span>${roster.players.length} / 20 位</span></div>
  <div class="player-list">${roster.players.length ? roster.players.map(p => { const unavailable = duo && profileDraft.duoIds[1 - profileSide] === p.id; return `<button class="player-card" data-profile-id="${p.id}" aria-pressed="${p.id === selectedId}" ${unavailable ? 'disabled' : ''}><img src="${assetURL(`assets/${p.avatar}-idle.webp`)}" alt="${avatarById(p.avatar).name}"><span><strong>${escapeHTML(p.name)}</strong><small>${duo ? `对战 ${p.duelWins} 胜 ${p.duelLosses} 负` : `子弹时刻 ${p.challenges.dodge.bestScore} 分 · 神枪手 ${p.challenges.marksman.bestScore} 分`}</small></span><b>${unavailable ? '对方已选' : p.id === selectedId ? '已选择 ✓' : '选择'}</b></button>`; }).join('') : '<div class="players-empty">第一位小镇居民，会叫什么名字？<br>在下面创建你的玩家。</div>'}</div>
  <form id="player-form" class="player-create-form"><div class="player-section-heading"><strong>${edit ? `修改 ${escapeHTML(edit.name)}` : duo && roster.players.length === 1 ? '创建第二位玩家' : '创建新玩家'}</strong>${selectedId && !edit ? '<button type="button" data-action="rename-player" class="player-inline-action">修改所选玩家</button>' : edit ? '<button type="button" data-action="new-player" class="player-inline-action">取消修改</button>' : ''}</div><label for="player-name-input" class="player-input-label">玩家名字 · 1–12 个字</label><div class="player-create-row"><input id="player-name-input" aria-label="玩家名字" class="profile-input" maxlength="12" required value="${escapeHTML(edit?.name || draftName)}" placeholder="例如：理想爸爸、小小牛仔" autocomplete="off"><button type="submit" class="primary-button">${edit ? '保存修改' : '创建玩家'}</button></div><div class="profile-avatars" role="group" aria-label="选择角色形象"><span id="profile-avatar-label">形象：${avatarById(profileFormAvatar).name}</span>${AVATARS.map(a => `<button type="button" data-profile-avatar="${a.id}" title="${a.name}" aria-label="玩家形象${a.name}" aria-pressed="${profileFormAvatar === a.id}"><img src="${assetURL(`assets/${a.id}-idle.webp`)}" alt="${a.name}"></button>`).join('')}</div><p id="player-form-error" class="player-form-error" role="status"></p></form>
  <div class="player-confirm"><span>${ready ? duo ? '两位牛仔已就位' : `已选择：${escapeHTML(roster.get(selectedId).name)}` : duo ? '请选择两位不同的玩家' : '请先创建或选择一位玩家'}</span><button class="primary-button" data-action="confirm-players" ${ready ? '' : 'disabled'}>${profileContinuation ? profileContinuation === 'duel' ? '选好了，进入对决' : '选好了，选择玩法' : '确认选择'} <svg><use href="#i-arrow"/></svg></button></div>`;
  arrangePlayerPicker();
}
function handlePlayerAction(e) {
  if (modalKind !== 'profile') return false;
  const side = e.target.closest('[data-profile-side]')?.dataset.profileSide;
  const id = e.target.closest('[data-profile-id]')?.dataset.profileId;
  const avatar = e.target.closest('[data-profile-avatar]')?.dataset.profileAvatar;
  const action = e.target.closest('[data-action]')?.dataset.action;
  const input = $('#player-name-input')?.value || '';
  if (side !== undefined) { profileSide = Number(side); profileEditId = null; renderPlayers(input); return true; }
  if (id) {
    if (playerMode() === 'duo') { if (id === profileDraft.duoIds[1 - profileSide]) return true; profileDraft.duoIds[profileSide] = id; if (!profileDraft.duoIds[1 - profileSide]) profileSide = 1 - profileSide; }
    else profileDraft.soloId = id;
    profileEditId = null; sound.play('click'); renderPlayers(input); return true;
  }
  if (avatar) { profileFormAvatar = avatar; $('#profile-avatar-label').textContent = `形象：${avatarById(avatar).name}`; $$('.profile-avatars button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.profileAvatar === avatar))); return true; }
  if (action === 'rename-player') { profileEditId = playerMode() === 'duo' ? profileDraft.duoIds[profileSide] : profileDraft.soloId; profileFormAvatar = roster.get(profileEditId)?.avatar || 'hero'; renderPlayers(); $('#player-name-input').focus(); return true; }
  if (action === 'new-player') { profileEditId = null; renderPlayers(); return true; }
  if (action === 'confirm-players') {
    completePlayerSelection(); return true;
  }
  return false;
}
function completePlayerSelection() {
  if (!worldPlayersReady(playerMode(), roster, profileDraft)) return;
  if (playerMode() === 'duo') roster.duoIds = [...profileDraft.duoIds]; else roster.chooseSolo(profileDraft.soloId);
  if (playerMode() === 'duo' && stats.pending?.playerIds && stats.pending.playerIds.some((id, i) => id !== roster.duoIds[i])) stats.pending = null;
  const next = profileContinuation; profileContinuation = null;
  syncPlayers(); persist(); updateHome(); closeModal();
  if (next === 'duel') startMatch(); else if (next === 'solo-menu') showSoloMenu();
}
$('#modal').addEventListener('submit', e => {
  if (e.target.id !== 'player-form') return;
  e.preventDefault();
  try {
    const p = profileEditId ? roster.rename(profileEditId, $('#player-name-input').value, profileFormAvatar) : roster.add($('#player-name-input').value, profileFormAvatar);
    profilePage = Math.floor(roster.players.findIndex(player => player.id === p.id) / 2);
    if (!profileEditId) {
      if (playerMode() === 'duo') { profileDraft.duoIds[profileSide] = p.id; if (!profileDraft.duoIds[1 - profileSide]) profileSide = 1 - profileSide; }
      else profileDraft.soloId = p.id;
    }
    profileEditId = null; persist(); updateHome(); sound.play('click');
    online.syncProfiles([p]).catch(() => {});
    if (profileContinuation && worldPlayersReady(playerMode(), roster, profileDraft)) completePlayerSelection();
    else { renderPlayers(); if (profileContinuation && playerMode() === 'duo') $('#player-name-input').focus(); }
  } catch (error) { $('#player-form-error').textContent = error.message; $('#player-name-input').focus(); }
});
function showModal(kind) {
  $('#modal').dataset.kind = kind;
  if (kind === 'profile') { openPlayers(); return; }
  modalKind = kind; const content = $('#modal-content');
  $('#modal').classList.remove('players-modal');
  if (kind === 'how' && homePage === 'solo-menu' && activity !== 'duel') {
    const dodge = activity === 'dodge';
    content.innerHTML = `<h2>${ARCADE_MODES[activity].name}怎么玩？</h2><p class="modal-note">${dodge ? '按住游戏区域左右滑动，人物跟着横向移动。落指时不跳位，抬手后停在原地；也可以用A/D、方向键或手柄摇杆。' : '直接点击飞来的瓶子开枪。键盘方向键或手柄摇杆可移动准星，空格或手柄A开枪。'}</p><div class="rule-step"><span class="rule-number">1</span><div><strong>${dodge ? '看清枪口预警' : '瓶子才是目标'}</strong><p>${dodge ? '枪口亮起后子弹沿固定弹道飞来，脚下有落点提示。横向滑出弹道，帽檐和围巾不计碰撞。' : '绿色、琥珀色和蓝色瓶子都能击碎，连续命中提高倍率。打空会断掉连击。'}</p></div></div><div class="rule-step"><span class="rule-number">2</span><div><strong>${dodge ? '擦弹还能加分' : '小动物不能打'}</strong><p>${dodge ? '贴近子弹躲过会有擦弹奖励和短慢动作。中弹扣一颗勇气星，三颗星用完结束。' : '鸟、兔子和小狗都有「保护我」标记，误打立即结束。漏掉瓶子扣星，漏掉3个结束。'}</p></div></div><p class="gamepad-note">${dodge ? '8、18、32、52秒逐级升难，52秒后继续加速，90秒封顶。后期每波6–9发，最多16发同时飞行。追步点射、左右扫射、缺口弹墙和快慢双层轮流出现。' : '难度随时间分阶段增加，60秒后达到最高阶段。'}每局随机场景，成绩保存在所选玩家的独立排行榜。切后台会暂停，继续时先倒数。</p><button class="primary-button" data-action="close">明白了，开始挑战</button>`;
    if (!$('#modal').open) $('#modal').showModal(); return;
  }
  $('#modal-eyebrow').textContent = kind === 'records' ? 'YOUR FRONTIER STORY' : kind === 'settings' ? 'MAKE YOURSELF COMFORTABLE' : kind === 'pause' || kind === 'leave' ? 'TAKE A BREATH, COWBOY' : "LITTLE COWBOY'S GUIDE";
  if (kind === 'how') {
    content.innerHTML = `<h2>欢迎来到理想的西部世界</h2><div class="rule-step"><span class="rule-number">1</span><div><strong>先选单人或双人</strong><p>第一次来，先给角色起个名字、选个形象。已有角色可以直接继续，也能随时切换。</p></div></div><div class="rule-step"><span class="rule-number">2</span><div><strong>单人，挑战你的身手</strong><p>「子弹时刻」左右滑动躲弹幕，坚持越久越难；「神枪手」点击打碎飞瓶，误打鸟、兔子或小狗就失败。两个模式都有三颗勇气星。</p></div></div><div class="rule-step"><span class="rule-number">3</span><div><strong>双人，西部来对决</strong><p>选择两位不同名字的角色，直接进入西部对决。左右各点自己的开火区，或按 A / L。只等绿色「开火！」，别被动物和假口令骗到；先赢两回合获胜。</p></div></div><p class="gamepad-note">六个场景自动随机。手柄方向键移动焦点，A确认、B返回；对决时各按A，单手柄可用LB/RB。角色和战绩保存在本机。</p><button class="primary-button" data-action="close">明白了，出发！</button>`;
  } else if (kind === 'settings') {
    sound.unlock();
    content.innerHTML = `<h2>牛仔的小设置</h2><label class="settings-row"><span>游戏声音<small>背景音乐、风声与玩具枪音效</small></span><input id="setting-sound" class="toggle" type="checkbox" ${options.sound ? 'checked' : ''}></label><label class="settings-row"><span>背景音乐 <output id="music-value">${Math.round(options.musicVolume * 100)}%</output><small>菜单轻松配乐 · 双人紧张对峙 · 开火时自动压低</small></span><input id="setting-music" aria-label="背景音乐音量" class="setting-slider" type="range" min="0" max="100" value="${Math.round(options.musicVolume * 100)}"></label><label class="settings-row"><span>游戏音效 <output id="sfx-value">${Math.round(options.sfxVolume * 100)}%</output><small>准备、拔枪、开火与胜负反馈</small></span><input id="setting-sfx" aria-label="游戏音效音量" class="setting-slider" type="range" min="0" max="100" value="${Math.round(options.sfxVolume * 100)}"></label><label class="settings-row"><span>镜头与动态效果<small>关闭后减少晃动、漂浮和粒子</small></span><input id="setting-motion" class="toggle" type="checkbox" ${options.motion ? 'checked' : ''}></label><label class="settings-row"><span>匿名游玩统计<small>只统计访问和玩法，不上传名字或成绩</small></span><input id="setting-analytics" class="toggle" type="checkbox" ${options.analytics ? 'checked' : ''}></label><p class="analytics-status" id="analytics-status">${analytics.statusText}</p><p class="gamepad-note">触屏可完成所有操作。手柄建议切到标准蓝牙 / standard 模式；不同车机与手柄的识别情况需要实机确认。</p><button class="primary-button" data-action="close">设置好了</button>`;
    content.querySelector('h2').insertAdjacentHTML('afterend', `<div class="audio-audition"><span class="audio-audition-title">西部配乐 · 轻声陪伴</span><p id="audio-status">${sound.statusText}</p><div><button data-audition="sequence">听整段对峙</button><button data-audition="eyes">眼神特写</button><button data-audition="shot">开枪音效</button></div></div>`);
    content.querySelector('.audio-audition').insertAdjacentHTML('afterend', `<label class="settings-row"><span>滑动灵敏度 <output id="swipe-value">${Math.round(options.swipeSensitivity * 100)}%</output><small>子弹时刻的跟手移动距离</small></span><input id="setting-swipe" aria-label="滑动灵敏度" class="setting-slider" type="range" min="65" max="180" step="5" value="${Math.round(options.swipeSensitivity * 100)}"></label>`);
  } else if (kind === 'share') {
    $('#modal-eyebrow').textContent = 'SCAN & DRAW';
    content.innerHTML = `<h2>扫码试玩</h2><p class="share-copy">用另一台设备扫描二维码，和朋友一起加入理想的西部世界。</p><img class="share-large-qr" src="${assetURL('assets/play-qr.svg')}" width="220" height="220" alt="理想的西部世界在线试玩二维码"><a class="share-play-link" href="${PLAY_URL}" target="_blank" rel="noopener noreferrer">打开在线试玩 ↗</a><button class="primary-button" data-action="close">继续游戏</button>`;
  } else if (kind === 'records') {
    analytics.event('leaderboard-open'); boardPage = 0; boardActivity = activity;
    content.innerHTML = `<div class="board-heading"><h2>全服西部榜</h2><button class="text-button" data-action="refresh-board">刷新 ↻</button><button class="text-button" data-action="profile">选择玩家 ↗</button></div><div class="board-tabs activity-board-tabs"><button data-board-activity="duel">西部对决</button><button data-board-activity="dodge">子弹时刻</button><button data-board-activity="marksman">神枪手</button></div><div id="board-rows" class="board-table" aria-live="polite"></div><div id="board-pages"></div><div class="board-summary" id="board-summary"></div><p id="board-self" class="board-self"></p><p class="gamepad-note" id="board-note"></p><button class="primary-button" data-action="close">我也来上一榜</button>`;
    renderBoard();
  } else {
    content.innerHTML = `<h2>${kind === 'leave' ? '先回小镇歇一会？' : '牛仔，歇一口气。'}</h2><p class="modal-note">当前比分会保留。${['ready', 'waiting', 'signal'].includes(engine?.phase) ? '为保证公平，回来后这一回合会重新等待口令。' : '准备好以后，再继续决斗。'}</p><div class="setting-actions"><button class="primary-button" data-action="resume">继续对决 <svg><use href="#i-arrow"/></svg></button><button class="text-button" data-action="home">保存比分，返回小镇</button></div>`;
  }
  if (kind === 'settings') arrangeSettings();
  if (!$('#modal').open) $('#modal').showModal();
}

$$('[data-entry]').forEach(b => b.addEventListener('click', () => enterWorld(b.dataset.entry)));
$$('[data-solo-mode]').forEach(b => b.addEventListener('click', () => chooseSoloMode(b.dataset.soloMode)));
$('#solo-back').addEventListener('click', () => { homePage = 'welcome'; updateHome(); window.scrollTo(0, 0); $('#start-game').focus({ preventScroll: true }); });
$('.brand').addEventListener('click', e => { e.preventDefault(); homePage = 'welcome'; updateHome(); window.scrollTo(0, 0); $('#start-game').focus({ preventScroll: true }); });
$('#solo-profile').addEventListener('click', () => openPlayers('solo-menu'));
$('#ready-round').addEventListener('click', beginRound);
$('#next-round').addEventListener('click', advance);
$('#result-home').addEventListener('click', home);
$('#result-rank').addEventListener('click', () => showModal('records'));
$$('[data-open-play-qr]').forEach(button => button.addEventListener('click', () => showModal('share')));
$('#back-home').addEventListener('click', () => pauseGame('leave'));
$('#pause-game').addEventListener('click', () => pauseGame());
$('#how-open').addEventListener('click', () => showModal('how'));
$('#settings-open').addEventListener('click', () => showModal('settings'));
$('#leaderboard-open').addEventListener('click', () => showModal('records'));
$('#profile-open').addEventListener('click', () => { mode = 'solo'; openPlayers(); });
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('cancel', e => { e.preventDefault(); closeModal(); });
$('#modal').addEventListener('click', e => {
  const pageButton = e.target.closest('[data-page-kind]');
  if (pageButton) {
    if (pageButton.dataset.pageKind === 'players') { profilePage = Math.max(0, profilePage + Number(pageButton.dataset.pageStep)); renderPlayers($('#player-name-input')?.value || ''); }
    else { boardPage = Math.max(0, boardPage + Number(pageButton.dataset.pageStep)); renderBoard(); }
    return;
  }
  const settingsPage = e.target.closest('[data-settings-page]')?.dataset.settingsPage;
  if (settingsPage !== undefined) {
    $$('[data-settings-panel]').forEach(panel => panel.hidden = panel.dataset.settingsPanel !== settingsPage);
    $$('[data-settings-page]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.settingsPage === settingsPage)));
    return;
  }
  const audition = e.target.closest('[data-audition]')?.dataset.audition;
  if (audition) { if (!options.sound) toast('先打开游戏声音，再点试听'); else if (options.sfxVolume === 0) toast('音效音量为0，调高后可以试听'); else sound.audition(audition); return; }
  const board = e.target.closest('[data-board-activity]')?.dataset.boardActivity; if (board) { boardPage = 0; boardActivity = board; renderBoard(); return; }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'profile') { showModal('profile'); return; }
  if (action === 'refresh-board') { renderBoard(); return; }
  if (handlePlayerAction(e)) return;
  if (action === 'home') home(); else if (action === 'resume') resumeGame(); else if (action === 'close') closeModal();
});
$('#modal').addEventListener('change', e => {
  if (e.target.id === 'setting-sound') { options.sound = e.target.checked; sound.setMuted(!options.sound); sound.unlock(); sound.play('click'); }
  if (e.target.id === 'setting-motion') options.motion = e.target.checked;
  if (e.target.id === 'setting-difficulty') { options.difficulty = e.target.value; stats.pending = null; }
  if (e.target.id === 'setting-analytics') { options.analytics = e.target.checked; analytics.setEnabled(options.analytics); $('#analytics-status').textContent = analytics.statusText; }
  updateSoundUI(); persist(); updateHome();
});
$('#modal').addEventListener('input', e => {
  if (e.target.id === 'setting-music') { options.musicVolume = Number(e.target.value) / 100; $('#music-value').textContent = `${e.target.value}%`; }
  else if (e.target.id === 'setting-sfx') { options.sfxVolume = Number(e.target.value) / 100; $('#sfx-value').textContent = `${e.target.value}%`; }
  else if (e.target.id === 'setting-swipe') { options.swipeSensitivity = Number(e.target.value) / 100; $('#swipe-value').textContent = `${e.target.value}%`; persist(); return; }
  else return;
  sound.setLevels(options.musicVolume, options.sfxVolume); sound.unlock(); persist();
});
document.addEventListener('pointerdown', () => { if (bootEntered && !portraitBlocked) sound.unlock(); }, { capture: true });
$$('.sound-toggle').forEach(b => b.addEventListener('click', () => { options.sound = !options.sound; sound.setMuted(!options.sound); sound.unlock(); if (screen === 'game' && !paused) sound.wind(true); persist(); updateSoundUI(); }));
$$('.fullscreen-toggle').forEach(b => b.addEventListener('click', async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else if (document.documentElement.requestFullscreen) { await document.documentElement.requestFullscreen(); await requestLandscape(); } else toast('当前浏览器不支持全屏，请保持横屏游玩'); }
  catch { toast('暂时无法进入全屏，可以在当前窗口继续游玩'); }
}));
document.addEventListener('fullscreenchange', () => { $$('.fullscreen-toggle').forEach(b => b.setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '进入全屏')); renderer?.resize(); });
for (const p of [0, 1]) {
  const b = $(`#fire-${p ? 'right' : 'left'}`);
  b.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); fire(p); });
  b.addEventListener('click', e => { if (e.detail === 0) fire(p); });
}
document.addEventListener('keydown', e => {
  if (!bootEntered || portraitBlocked) return;
  if (e.repeat || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (screen === 'home' && !$('#modal').open && e.code === 'Escape' && homePage === 'solo-menu') { e.preventDefault(); homePage = 'welcome'; updateHome(); $('#start-game').focus(); return; }
  if (screen === 'home' && !$('#modal').open && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)) { e.preventDefault(); moveMenuFocus(['ArrowLeft','ArrowUp'].includes(e.code) ? -1 : 1); return; }
  if (e.code === 'Escape' && screen === 'game' && !$('#modal').open) { e.preventDefault(); pauseGame(); return; }
  if ($('#modal').open || screen !== 'game') return;
  if (resultReveal && e.code === 'Space' && e.target.tagName === 'BUTTON') return;
  if (['Space', 'KeyA', 'KeyL'].includes(e.code)) {
    // Keep focusable buttons from receiving a second synthetic click for the same key.
    e.preventDefault();
    if (resultReveal) { if (e.code === 'Space') advance(); return; }
    if (e.code === 'Space' && mode === 'solo' || e.code === 'KeyA') fire(0);
    if (e.code === 'KeyL' && mode === 'duo') fire(1);
  }
});
document.addEventListener('keyup', e => { if (screen === 'game' && e.code === 'Space' && !$('#modal').open) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'game' && !paused) pauseGame();
    if (screen === 'arcade') arcade.pause();
    sound.stop(); if (raf !== null) cancelAnimationFrame(raf); raf = null;
  } else { lastFrame = 0; scheduleFrame(); }
});
window.addEventListener('pagehide', () => { if (engine) savePending(); sound.stop(); });
window.addEventListener('gamepadconnected', e => { toast(e.gamepad.mapping === 'standard' ? '手柄已就位：A 键确认 / 开火，B 键返回' : '此手柄未识别为标准模式，请切换模式或使用触屏'); });
window.addEventListener('gamepaddisconnected', e => { padPrevious.delete(e.gamepad.index); if (screen === 'game') pauseGame(); if (screen === 'arcade') arcade.pause(); toast('手柄已断开，触屏操作仍然可用'); });
function moveMenuFocus(direction) {
  const root = $('#modal').open ? $('#modal') : homePage === 'solo-menu' ? $('#solo-menu') : $('#welcome');
  const controls = [...root.querySelectorAll('button:not(:disabled), input:not(:disabled), select')].filter(e => e.getClientRects().length);
  if (!controls.length) return;
  const index = controls.indexOf(document.activeElement); controls[index < 0 ? 0 : (index + direction + controls.length) % controls.length].focus();
}
function pollPads(now) {
  if (!bootEntered || portraitBlocked) return;
  if (!navigator.getGamepads || now - lastPadPoll < 15) return; lastPadPoll = now;
  let pads;
  try { pads = [...navigator.getGamepads()].filter(p => p && p.mapping === 'standard'); } catch { return; }
  if (screen === 'arcade' && !$('#modal').open) { arcade.padAxis = { x: 0, y: 0 }; if (pads[0]) arcade.pollPad(pads[0]); for (const pad of pads) padPrevious.set(pad.index, pad.buttons.map(b => b.pressed)); return; }
  pads.forEach((pad, index) => {
    const old = padPrevious.get(pad.index) || [];
    const pressed = pad.buttons.map(b => b.pressed), edge = i => pressed[i] && !old[i];
    padPrevious.set(pad.index, pressed);
    if ($('#modal').open) {
      if (screen === 'arcade') arcade.previousPads.set(pad.index, pressed);
      if (edge(1)) closeModal();
      else if (edge(12) || edge(14) || edge(13) || edge(15)) moveMenuFocus(edge(12) || edge(14) ? -1 : 1);
      else if (edge(0) || edge(9)) { const focused = document.activeElement; if (focused?.tagName === 'BUTTON') focused.click(); }
      return;
    }
    if (screen === 'home') {
      if (edge(1) && homePage === 'solo-menu') { homePage = 'welcome'; updateHome(); $('#start-game').focus(); return; }
      if (edge(12) || edge(14) || edge(13) || edge(15)) moveMenuFocus(edge(12) || edge(14) ? -1 : 1);
      if (edge(0) || edge(9)) { const focused = document.activeElement; if (focused?.tagName === 'BUTTON' && !focused.disabled) focused.click(); else enterWorld('solo'); }
      return;
    }
    if (edge(9)) { paused ? resumeGame() : pauseGame(); return; }
    if (edge(1)) { pauseGame('leave'); return; }
    if (screen !== 'game') return;
    if (resultReveal) { if (edge(0)) advance(); return; }
    if (edge(0)) fire(mode === 'solo' ? 0 : Math.min(index, 1));
    if (mode === 'duo' && pads.length === 1) { if (edge(4)) fire(0); if (edge(5)) fire(1); }
  });
}
function scheduleFrame() { if (raf === null && !document.hidden) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = null;
  if (document.hidden || !bootEntered) return;
  pollPads(now);
  sound.update(now, screen === 'arcade' ? arcade.game?.phase === 'playing' ? 'waiting' : 'home' : screen === 'game' && engine ? engine.phase : 'home');
  if (screen === 'arcade') arcade.frame(now);
  if (modalKind === 'settings') { const state = $('#audio-status'); if (state && state.textContent !== sound.statusText) state.textContent = sound.statusText; }
  if (screen === 'game' && engine && renderer) {
    if (!paused) {
      engine.update(now);
      if (engine.phase !== lastPhase) {
        lastPhase = engine.phase;
        if (engine.phase === 'ready') showSignal('帽檐压低，别眨眼', 'EYES ON YOUR RIVAL', scene === 'station' ? '蒸汽散去，决斗即将开始' : '慢慢靠近枪套，先别出枪');
        if (engine.phase === 'waiting') { showSignal('等一等…', 'WAIT FOR IT', sceneData().fake ? '听清楚，只有「开火」才算数' : '信号随时会出现，稳住'); sound.play('wind'); }
        if (engine.phase === 'signal') { showSignal('开火！', 'DRAW!', '就是现在！', 'draw'); sound.play('cue'); }
      }
      const fake = engine.phase === 'waiting' && engine.fakeDone && now < engine.fakeUntil;
      if (fake && !lastFake) { showSignal(engine.fakeWord, 'DID YOU HEAR THAT?', '只有「开火」才可以出枪', 'fake'); sound.play('fake'); }
      if (!fake && lastFake && engine.phase === 'waiting') showSignal('稳住，继续等…', 'NOT YET, COWBOY', '真正的信号还没来');
      lastFake = fake;
      const fx = presentation(engine, now, options.motion);
      for (const kind of roundAudioEvents(engine, fx, audioRound)) sound.play(kind);
      if (engine.result) {
        recordRound();
        if (!resultReveal && fx.hitAge >= REVEAL_DELAY) showResult();
      }
    }
    // Freeze visual animation during pause, while retaining the correct canvas size.
    renderer.draw(engine, paused ? engine.pausedAt : now);
  }
  lastFrame = now; scheduleFrame();
}

const completedResources = new Set();
let loadingResources = false, gameAssetManifest;
function syncOrientation() {
  const portrait = needsLandscape(innerWidth, innerHeight), changed = portrait !== portraitBlocked;
  portraitBlocked = portrait; document.body.classList.toggle('portrait-blocked', portrait);
  for (const node of $$('#home,#game,#arcade,#modal')) node.inert = !bootEntered || portrait;
  $('#loading-enter').disabled = !loaded || portrait;
  $('#loading-enter').textContent = !loaded ? '准备好再出发' : portrait ? '请横屏后进入游戏' : '进入西部世界';
  $('#loading-landscape').hidden = !portrait;
  $('#loading-direction').textContent = portrait ? '请将设备转为横屏。资源会继续加载。' : '横屏已就位，准备好就出发。';
  const guard = $('#orientation-hint');
  if (portrait && bootEntered) {
    if (changed) { if (screen === 'game' && !paused) pauseGame(); if (screen === 'arcade') arcade?.pause(); arcade?.clearInput(); sound.stop(); }
    if (!guard.open) guard.showModal();
  } else if (guard.open) guard.close();
  if (loaded) updateHome();
  if (changed && !portrait && bootEntered) { renderer?.resize(); arcade?.renderer.resize(); scheduleFrame(); }
}
async function tryLandscape() {
  await requestLandscape({ fullscreen: true }); syncOrientation();
}
$('#orientation-hint').addEventListener('cancel', e => e.preventDefault());
$('#orientation-fullscreen').addEventListener('click', tryLandscape);
$('#loading-landscape').addEventListener('click', tryLandscape);
window.addEventListener('resize', syncOrientation);
window.visualViewport?.addEventListener('resize', syncOrientation);
document.addEventListener('keydown', e => {
  if ((!bootEntered || portraitBlocked) && !e.target.closest?.('#loading-screen,#orientation-hint')) { e.preventDefault(); e.stopImmediatePropagation(); }
}, { capture: true });
$('#loading-enter').addEventListener('click', () => {
  if (!loaded || portraitBlocked) return;
  bootEntered = true; $('#loading-screen').hidden = true; document.body.classList.remove('booting');
  syncOrientation(); sound.unlock(); requestLandscape({ fullscreen: matchMedia('(pointer:coarse)').matches });
  updateHome(); scheduleFrame(); $('#start-game').focus({ preventScroll: true });
});
$('#loading-retry').addEventListener('click', loadAssets);

function loadGameImage(path) {
  return new Promise((resolve, reject) => {
    const img = new Image(), timer = setTimeout(() => reject(new Error(`Image timeout: ${path}`)), 30000);
    img.onload = async () => { try { if (img.decode) await img.decode(); images[path.split('/').pop().replace(/\.[^.]+$/, '')] = img; resolve(); } catch (error) { reject(error); } finally { clearTimeout(timer); } };
    img.onerror = () => { clearTimeout(timer); reject(new Error(`Image failed: ${path}`)); }; img.src = assetURL(path);
  });
}
async function loadAssets() {
  if (loadingResources) return; loadingResources = true;
  $('#loading-retry').hidden = true; $('#loading-screen').setAttribute('aria-busy', 'true');
  $('#loading-status').textContent = '正在准备你的冒险…';
  try {
    if (!gameAssetManifest) {
      if (globalThis.WESTERN_ASSET_MANIFEST) gameAssetManifest = globalThis.WESTERN_ASSET_MANIFEST;
      else {
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
        try { const response = await fetch('assets/manifest.json', { signal: controller.signal }); if (!response.ok) throw new Error('Resource list unavailable'); gameAssetManifest = await response.json(); }
        finally { clearTimeout(timer); }
      }
    }
    const assets = [...gameAssetManifest.assets, { file: 'assets/badge.svg' }];
    const tasks = assets.map(({ file }) => ({ id: file, label: /sfx\//.test(file) ? '正在准备拔枪与开火音效' : /music\//.test(file) ? '正在准备西部配乐' : /woff2$/.test(file) ? '正在准备西部招牌' : '正在准备场景与毛绒牛仔', load: () => {
      if (/\.(webp|png|svg)$/.test(file)) return loadGameImage(file);
      if (/sfx\/.*\.wav$/.test(file)) return sound.prepareSample(file.split('/').pop().replace('.wav', ''));
      if (/\.(mp3|wav)$/.test(file)) return sound.preloadMedia(file);
      if (/\.woff2$/.test(file)) return document.fonts.load('16px Western').then(fonts => { if (!fonts.length) throw new Error('Font unavailable'); });
      throw new Error(`Unsupported resource: ${file}`);
    } }));
    await loadAssetQueue(tasks, { completed: completedResources, concurrency: 6, onProgress: state => {
      const percent = state.total ? Math.floor(state.completed / state.total * 100) : 0;
      $('#loading-progress').value = percent; $('#loading-percent').textContent = `${percent}%`;
      $('#loading-status').textContent = state.label; $('#loading-count').textContent = `已就绪 ${state.completed} / ${state.total}`;
    } });
    renderer = new CinematicRenderer($('#arena'), images);
    arcade = new ArcadeController({ images, sound, sensitivity: () => options.swipeSensitivity, onRecords: () => showModal('records'), onBegin: (kind, session) => { session.remoteRun = online.begin(kind, [roster.get(session.playerId)]); $('#arcade-online-status').textContent = ''; }, onHome: retry => retry ? launchArcade() : home(), onEnd: (kind, result, session) => { roster.recordChallenge(kind, session.playerId, result); session.personalBest = roster.get(session.playerId)?.challenges[kind].bestScore || result.score; stats.arcadeBoards = recordArcadeBest(stats.arcadeBoards, { ...result, playerId: session.playerId, name: session.name, avatar: session.avatar, scene: session.scene, mode: kind, date: Date.now() }); analytics.event('challenge-finish', kind); persist(); submitOnline(session.remoteRun, result, '#arcade-online-status'); } });
    loaded = true; $('#loading-title').textContent = '小镇就绪，牛仔出发！'; $('#loading-status').textContent = '场景、形象、配乐和音效已全部准备好';
    $('#loading-screen').setAttribute('aria-busy', 'false'); updateSoundUI(); syncOrientation(); updateHome();
  } catch (e) {
    $('#loading-status').textContent = '还有资源没有准备好，请检查网络后重试'; $('#loading-retry').hidden = false;
    $('#loading-screen').setAttribute('aria-busy', 'false'); console.error('Asset loading failed:', e);
  } finally {
    loadingResources = false;
  }
}
syncOrientation(); updateSoundUI(); updateHome(); loadAssets();
