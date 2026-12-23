// 遊戲流程：選單 → 大廳 → 派遣單（選地點、買東西）→ 夜班 → 下班單 → …
// 房主負責貨物、怪物、血量和錢；每個人只計算自己的走路，再回報位置。
import { COLORS, MAX_PLAYERS, NIGHTS, FINAL_CONTRACT, LOCS, MODS, MONS, ITEMS, UPGRADES, TOOLS, TOOL_KEYS, SAYS, HATS, HEAVY, SCAN_R, SCAN_V, crew, quotaFor, upPrice, money } from './data.js';
import { buildMap, inTruck, roomAt, los, canHide, frontOf } from './map.js';
import { lookDir, CART, BOX } from './sim.js';
import { View } from './view.js';
import { Input } from './input.js';
import { hostRoom, joinRoom, cleanCode } from './net.js';
import { play, unlock, setMuted, listener, ambience, Voice } from './audio.js';
import { Me, heavyFor } from './player.js';
import { $, el, hud, overlay, flash, toast, labels, startScan, float, resetHud, clockText, MiniMap, monsterCard } from './hud.js';

const TOUCH = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', TOUCH);
const store = {
  get: (k, d = null) => { try { return localStorage.getItem('nightshift-' + k) ?? d; } catch { return d; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem('nightshift-' + k) : localStorage.setItem('nightshift-' + k, v); } catch { /* 無痕模式 */ } },
};
const json = (k, d) => { try { return JSON.parse(store.get(k)) ?? d; } catch { return d; } };
const uid = (() => { const n = () => Math.random().toString(36).slice(2, 12); try { return (sessionStorage.nightshiftUid ||= n()); } catch { return n(); } })();
const pid = store.get('pid') || uid; store.set('pid', pid);   // 這台裝置的固定編號：道具記在這個名下，關掉分頁也還在
const seed32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

const view = new View($('cv')), mini = new MiniMap(), me = new Me();
const MENU_MAP = () => { view.build(buildMap('a', 20261223, { players: 2 })); view.setBoard(0, 700, '22:00'); };

// ---------- 狀態 ----------
let net = null, voice = null, isHost = false, solo = false, code = '', session = null, meId = null;
let phase = 'menu';                    // menu | lobby | base | play | res
let roster = new Map(), roomN = 0, phN = 0;
let base = null, night = null, res = null;   // 目前的派遣單、這一晚的資料、下班單
let snap = null, lastSnapAt = 0, evQ = 0, evBuf = new Map(), stash = [], deadBy = '', actT = 0;
let tool = 'med', hold = 0, target = null, paused = false, seenMon = new Set(json('mons', []));
// 只有房主會用到
let RAPIER = null, SimMod = null, sim = null, acc = 0, tick = 0, members = new Map(), nextId = 1, nightL = 0, camp = null, evOut = 0, phMsg = null;

// ---------- 畫面切換 ----------
let screen = 'menu';
function show(s) {
  screen = s; document.querySelectorAll('[data-s]').forEach((e) => { e.hidden = e.dataset.s !== s; }); document.body.dataset.screen = s || '';
  $('hud').hidden = phase !== 'play'; const was = input.enabled; input.enabled = phase === 'play' && !s; if (!input.enabled) { input.reset(); if (was) input.unlock(); }
  if (s) { $('says').hidden = true; $('screens').scrollTop = 0; }
}
const input = new Input({
  canvas: $('cv'), stick: $('stick'), knob: $('knob'), onAct: act,
  onLook: (dx, dy) => me.look(dx, dy), onWheel: (d) => { me.dist = Math.max(1, Math.min(2.4, me.dist + d)); },
});
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.enabled) openPause(); }); // 按 Esc 會解除滑鼠鎖定，順便打開選單

function myName() { const n = $('name').value.trim().slice(0, 8) || '夜班' + (10 + Math.floor(Math.random() * 90)); $('name').value = n; store.set('name', n); return n; }
const life = () => +store.get('life', 0) || 0;
const myHat = () => { const h = +store.get('hat', 0) || 0; return HATS[h] && life() >= HATS[h].need ? h : 0; };

// ---------- 房主：開房 ----------
async function loadPhysics() {
  if (RAPIER) return; const [m, s] = await Promise.all([import('../vendor/rapier.mjs'), import('./sim.js')]); const R = m.default?.World ? m.default : m;
  const w = console.warn; console.warn = () => {}; try { await R.init(); } finally { console.warn = w; } SimMod = s; RAPIER = R;
}
async function startHost(isSolo) {
  isHost = true; solo = isSolo; meId = 'p0'; nextId = 1; members = new Map([['p0', { id: 'p0', uid, pid, name: myName(), c: 0, hat: myHat(), cid: null, peer: null, seen: Infinity }]]);
  $('waitMsg').textContent = '準備中…'; $('waitSub').textContent = ''; show('wait'); const mine = (session = {});
  try { await loadPhysics(); } catch { if (session === mine) backToMenu('遊戲載入失敗，請檢查網路後重新整理。'); return; }
  if (session !== mine) return;
  if (solo) { voice = new Voice(null); syncRoom(); chooseSave(); return; }
  net = hostRoom({
    onOpen: (c) => { code = c; members.get('p0').peer = net.peer.id; closeVoice(); voice = new Voice(net.peer); phase = 'lobby'; syncRoom(); renderLobby(); show('lobby'); },
    onError: (m) => backToMenu(m), onLeave: (cid) => { const p = byCid(cid); if (p) dropMember(p); }, onMsg: hostMsg,
  });
}
const byCid = (cid) => [...members.values()].find((p) => p.cid === cid);

function hostMsg(cid, m, peerId) {
  const p = byCid(cid);
  if (m.k === 'hi') {
    if (p) return; const id = String(m.uid || '').slice(0, 16), name = String(m.name || '').trim().slice(0, 8) || '夜班';
    const old = [...members.values()].find((x) => x.uid === id && x.id !== 'p0'); if (old) dropMember(old, true); const dev = String(m.pid || '').slice(0, 16); // 同一個人重新連線
    if (members.size >= MAX_PLAYERS) { net.send(cid, { k: 'full' }); net.kick(cid); return; }
    const used = new Set([...members.values()].map((x) => x.c)), np = { id: old?.id || 'p' + nextId++, uid: id, name, c: old?.c ?? [0, 1, 2, 3].find((c) => !used.has(c)), hat: Number.isInteger(m.hat) && HATS[m.hat] ? m.hat : 0, pid: dev && ![...members.values()].some((x) => x.pid === dev) ? dev : id, cid, peer: peerId, seen: performance.now() };
    members.set(np.id, np); net.send(cid, { k: 'you', id: np.id }); syncRoom();
    if (phase === 'play' && sim) { flushEvents(); net.send(cid, { ...phMsg, q: evOut, x: sim.extras(), s: sim.snapshot(true), late: 1 }); sim.addPlayer(np.id, np.c, sim.back?.get(np.uid)); }
    else if (phase === 'base') syncBase(); else if (phase === 'res') net.send(cid, { ...phMsg, late: 1 });
    toast(name + ' 來上班了'); play('grab'); return;
  }
  if (!p) return; p.seen = performance.now();
  if (m.k === 'i') { if ([m.x, m.y, m.z, m.w, m.p].every(Number.isFinite)) sim?.setState(p.id, m); }
  else if (m.k === 'a') doAct(p.id, m); else if (m.k === 'buy') buy(p.id, m);
  else if (m.k === 'say' && Number.isInteger(m.i) && SAYS[m.i] && p.seen - (p.said || 0) > 400) { p.said = p.seen; relaySay(p.id, m.i); } else if (m.k === 'bye') dropMember(p);
}
function dropMember(p, silent) { members.delete(p.id); if (sim) (sim.back ||= new Map()).set(p.uid, sim.removePlayer(p.id)); if (p.cid) net?.kick(p.cid); if (!silent) { toast(p.name + ' 離開了'); syncRoom(); if (phase === 'base') syncBase(); } }
function syncRoom() {
  const list = [...members.values()].map(({ id, name, c, hat, peer, pid: d }) => ({ id, name, c, hat, peer, pk: camp?.pk[d] || {} })), m = { k: 'room', n: ++roomN, phase, list }; setRoster(list); net?.all(m);
}
const setPhase = (m) => { phMsg = { k: 'ph', n: ++phN, ...m }; net?.all(phMsg); onPhase(phMsg); };

// ---------- 房主：合約、商店 ----------
const newCamp = () => ({ contract: 1, night: 1, nightNo: 1, wallet: 120, earned: 0, sum: 0, broken: 0, deaths: 0, ups: {}, pk: {}, loc: 'a', offers: null });
const save = () => { if (camp) store.set(solo ? 'save1' : 'saveN', JSON.stringify(camp)); };
function chooseSave() { // 有存檔就先問要不要接續
  const s = json(solo ? 'save1' : 'saveN', null); if (!s?.contract) { camp = newCamp(); openBase(); return; }
  $('saveInfo').textContent = `第 ${s.contract} 期合約，第 ${s.night} 晚，公款 ${money(s.wallet)}`; show('save');
}
function openBase() {
  camp.offers ||= Object.fromEntries(LOCS.map((l) => [l.id, camp.nightNo === 1 ? 'none' : ['none', 'none', 'fog', 'moon', 'quiet'][Math.floor(Math.random() * 5)]]));
  if (camp.wallet < LOCS.find((l) => l.id === camp.loc).fee) camp.loc = 'a'; sim?.free(); sim = null; save(); phase = 'base'; syncRoom(); syncBase();
}
const quotaNow = () => { const q = quotaFor(camp.contract, members.size); return camp.night === 1 ? q : Math.min(camp.quota || q, q); }; // 人變少額度會降，中途有人加入不會變難。出發時才定案
function syncBase() {
  const { contract, night: n, nightNo, wallet, earned, ups, loc, offers } = camp, quota = quotaNow(); setPhase({ ph: 'base', b: { contract, night: n, nightNo, wallet, earned, quota, ups, loc, offers } });
}
const LIMIT = { med: 2, bell: 3, pan: 1 };
function buy(id, m) {
  const p = members.get(id); if (phase !== 'base' || !p) return;
  if (Object.hasOwn(TOOLS, m.t)) { const pk = (camp.pk[p.pid] ||= {}), T = TOOLS[m.t]; if (camp.wallet < T.price || (pk[m.t] || 0) >= (T.uses || LIMIT[m.t])) return; camp.wallet -= T.price; pk[m.t] = T.uses || (pk[m.t] || 0) + 1; }
  else if (Object.hasOwn(UPGRADES, m.u)) { const lv = camp.ups[m.u] || 0, c = upPrice(m.u, lv); if (lv >= UPGRADES[m.u].max || camp.wallet < c) return; camp.wallet -= c; camp.ups[m.u] = lv + 1; } else return;
  save(); syncRoom(); syncBase(); net?.all({ k: 'cash' }); play('buy');
}
function startNight() {
  const L = LOCS.find((l) => l.id === camp.loc); if (phase !== 'base' || camp.wallet < L.fee) return; camp.quota = quotaNow(); camp.wallet -= L.fee;
  const o = { loc: L.id, seed: seed32(), mod: camp.offers[L.id], level: camp.contract, nightNo: camp.nightNo, ups: { ...camp.ups } };
  sim = new SimMod.Night(RAPIER, { ...o, players: [...members.keys()], slots: Object.fromEntries([...members.values()].map((p) => [p.id, p.c])) });
  acc = 0; tick = 0; evOut = 0; phase = 'play'; syncRoom(); setPhase({ ph: 'play', L: ++nightL, o, np: members.size, quota: camp.quota, earned: camp.earned, q: 0 });
}
function finishNight() {
  const r = sim.result, out = r.crew.filter((c) => c.state === 'lost' || c.state === 'left'), pen = r.wiped ? 0 : Math.round((r.value * 0.1 * out.length) / 5) * 5, net_ = r.value - pen;
  camp.wallet += net_; camp.earned += net_; camp.sum += net_; camp.broken += r.broken; camp.deaths += r.crew.reduce((s, c) => s + c.stats.deaths, 0);
  for (const c of out) { const p = members.get(c.id); if (p) camp.pk[p.pid] = {}; }
  const m = { ph: 'res', r, pen, net: net_, earned: camp.earned, quota: camp.quota, contract: camp.contract, night: camp.night, end: '', bonus: 0, titles: titles(r.crew) };
  if (camp.night >= NIGHTS) {
    if (camp.earned >= camp.quota) { m.end = camp.contract === FINAL_CONTRACT ? 'win' : 'pass'; m.bonus = 60 + 40 * camp.contract; camp.wallet += m.bonus; camp.contract++; camp.night = 1; camp.earned = 0; } else m.end = 'fail';
  } else camp.night++;
  camp.nightNo++; camp.offers = null; if (m.end === 'fail' || m.end === 'win') m.total = { sum: camp.sum, broken: camp.broken, deaths: camp.deaths, nights: camp.nightNo - 1 };
  if (m.end === 'fail') { camp = null; store.set(solo ? 'save1' : 'saveN', null); } else save();
  phase = 'res'; syncRoom(); setPhase(m); sim.free(); sim = null;
}
const TITLES = [['value', '最佳員工', (v) => `帶回 ${money(v)}`, 1], ['saves', '救命恩人', (v) => `救了 ${v} 次`, 1], ['broken', '人形拆除機', (v) => `弄壞 ${money(v)}`, 60], ['deaths', '紙箱體驗王', (v) => `倒下 ${v} 次`, 1], ['noise', '最吵的人', () => '整棟都聽到了', 40], ['dist', '走最多路', (v) => `走了 ${v} 公尺`, 60]];
function titles(list) { const out = {}; for (const [k, t, f, min] of TITLES) { const c = list.filter((x) => !out[x.id] && x.stats[k] >= min).sort((a, b) => b.stats[k] - a.stats[k])[0]; if (c) out[c.id] = [t, f(c.stats[k])]; } return out; }

// ---------- 房主：每一格 ----------
function doAct(id, m) {
  if (!sim || phase !== 'play') return; const p = sim.players.get(id), mem = members.get(id); if (!p || !mem) return;
  if (m.a === 'bell' || m.a === 'pan' || m.a === 'med') {
    const pk = camp.pk[mem.pid] || {}; if (p.dead || !(pk[m.a] > 0)) return; if (m.a === 'pan' && sim.t - (p.panT || -9) < 0.7) return; p.panT = sim.t;
    if (m.a === 'med' && !(m.on >= BOX) && p.hp >= sim.maxHp()) return; pk[m.a]--; sim.action(id, m); syncRoom(); return;
  }
  sim.action(id, m);
}
function flushEvents() {
  const e = sim.takeEvents(); if (!e.length) return;
  for (const q of e) if (q.type === 'drawer' && TOOLS[q.got]) { const p = members.get(q.id); if (p) { const pk = (camp.pk[p.pid] ||= {}); if ((pk[q.got] || 0) < LIMIT[q.got]) { pk[q.got] = (pk[q.got] || 0) + 1; syncRoom(); } else q.full = 1; } } // 抽屜裡的道具直接進口袋
  const m = { k: 'ev', L: nightL, q: evOut++, e }; net?.all(m); e.forEach(playEvent); }
function hostTick(dt) {
  if (!sim || phase !== 'play' || (solo && paused)) return; sim.setState(meId, myState());
  acc = Math.min(acc + dt, 0.1); let n = 0;
  while (acc >= SimMod.DT) { acc -= SimMod.DT; sim.step(); tick++; n++; if (net?.conns.size && tick % 3 === 0) net.all({ k: 's', L: nightL, ...sim.snapshot() }, true); }
  if (n) { applySnap(sim.snapshot(true)); flushEvents(); }
  if (sim.status === 'done') { const L = nightL; if (!sim.ending) { sim.ending = 1; setTimeout(() => { if (isHost && nightL === L && phase === 'play' && sim) finishNight(); }, 1300); } }
}
let lastSweep = performance.now();
setInterval(() => { // 太久沒消息的玩家視為離線
  const now = performance.now(), slept = now - lastSweep > 5000; lastSweep = now; if (!isHost || !net) return;
  for (const p of [...members.values()]) if (p.cid) { if (slept) p.seen = now; else if (now - p.seen > 12000) dropMember(p); }
}, 2000);

// ---------- 加入別人的房間 ----------
function startJoin(c, retry = 0) {
  isHost = false; solo = false; code = c; meId = null; roomN = phN = 0; const name = myName(), mine = (session = {});
  $('waitMsg').textContent = retry ? '重新連線中…' : '尋找房間 ' + c + '…'; $('waitSub').textContent = ''; show('wait'); let hi; const hello = () => net?.send({ k: 'hi', uid, pid, name, hat: myHat() });
  net = joinRoom(c, {
    onOpen: () => { closeVoice(); voice = new Voice(net.peer); hello(); hi = setInterval(() => { if (meId) clearInterval(hi); else hello(); }, 1500); },
    onError: (m) => { clearInterval(hi); if (session !== mine) return; retry && retry < 4 ? setTimeout(() => { if (session === mine) startJoin(c, retry + 1); }, 1500) : backToMenu(m); },
    onState: (w) => { if (session === mine) $('waitSub').textContent = { signal: '還連不上配對伺服器，正在重試。', none: '找不到這個房間，正在重試。請確認房號，並請房主把遊戲開著。', quiet: '房主沒有回應，正在重試。請房主回到遊戲畫面。', blocked: '找到房主了，但網路連不通，正在重試。' }[w] || ''; },
    onClose: () => { clearInterval(hi); if (session !== mine) return; closeVoice(); net = null; phase = 'menu'; night = null; snap = null; ambience(false); startJoin(c, 1); },
    onMsg: (m) => { if (session === mine) clientMsg(m); },
  });
}
function clientMsg(m) {
  lastSnapAt = performance.now();
  switch (m.k) {
    case 'you': meId = m.id; break;
    case 'full': backToMenu('這個房間滿了，最多 4 個人。'); break;
    case 'end': backToMenu('房主關閉了房間。'); break;
    case 'room': if (m.n > roomN) { roomN = m.n; setRoster(m.list); if (m.phase === 'lobby' && phase !== 'lobby') { phase = 'lobby'; renderLobby(); show('lobby'); } } break;
    case 'ph': if (m.n > phN) { phN = m.n; onPhase(m); } break;
    case 's': case 'ev': if (night && m.L === night.L) m.k === 's' ? applySnap(m) : queueEv(m); else if (!night || m.L > night.L) { stash.push(m); if (stash.length > 200) stash.shift(); } break; // 比「開工」訊息早到的先留著
    case 'say': say(m.id, m.i); break; case 'cash': play('buy'); break;
    case 'pause': toast(m.on ? '房主切到別的畫面，等一下…' : '繼續！', m.on ? 60000 : 900); break;
  }
}
function queueEv(m) { evBuf.set(m.q, m.e); while (evBuf.has(evQ)) { const e = evBuf.get(evQ); evBuf.delete(evQ++); e.forEach(playEvent); } }
setInterval(() => { if (!isHost && net && meId) net.send(phase === 'play' && night ? { k: 'i', ...myState() } : { k: 'ping' }); }, 40);
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const myState = () => ({ x: r2(me.x), y: r2(me.y), z: r2(me.z), w: r3(me.yaw), p: r3(me.pitch), f: me.flags(), v: voice?.on ? voice.level() : 0, tp: me.tp, d: r2(me.dist) });
const send = (m) => { if (isHost) doAct(meId, m); else net?.send({ k: 'a', ...m }); };

// ---------- 共用：階段切換 ----------
function setRoster(list) {
  const gone = new Set(roster.keys()); roster = new Map(list.map((p) => [p.id, p])); voice?.sync(list.map((p) => p.peer).filter(Boolean));
  if (night) { for (const p of list) { gone.delete(p.id); view.setPlayer(p.id, p.c, p.hat, p.name); } for (const id of gone) view.dropPlayer(id); fixTool(); }
  if (phase === 'lobby') renderLobby(); if (phase === 'base' && base) renderBase();
}
function onPhase(m) { if (m.ph === 'play') return enterNight(m); night = null; snap = null; ambience(false); $('toast').className = ''; if (m.ph === 'base') { const from = phase; phase = 'base'; base = m.b; renderBase(); if (screen !== 'base' && !(from === 'base' && screen === 'notes')) { MENU_MAP(); show('base'); } } else { phase = 'res'; res = m; renderRes(); show('res'); } }
function enterNight(m) {
  const map = isHost ? sim.map : buildMap(m.o.loc, m.o.seed, { players: m.np, mod: m.o.mod, level: m.o.level });
  night = { ...m, map, get solo() { return roster.size === 1; }, ups: m.o.ups, maxHp: 100 + 20 * (m.o.ups.hp || 0), doors: map.doors.map((d) => (d.leaf ? 0 : 1)), opened: new Set(m.x?.opened), beat: 0 }; night.closed = (i) => !night.doors[i];
  phase = 'play'; snap = null; evQ = m.q || 0; evBuf = new Map(); hold = 0; target = null; paused = false; deadBy = ''; resetHud(); lastSnapAt = performance.now();
  view.build(map); mini.reset(map); mini.toggle(false); me.spawn(0, -11.5, Math.PI, 1); Object.assign(me, { st: 1, hp: night.maxHp, light: true, dist: 1.6 }); input.crouch = false;
  for (const i of night.opened) view.openDrawer(i, true);
  if (m.x) { for (const q of m.x.mons) view.addMon(q.id, q.k); for (const e of m.x.ents) view.addEnt(e.id, e.k, e.who); for (const id of m.x.gone) view.removeEnt(id); } setRoster([...roster.values()]); if (m.s) applySnap(m.s);
  const old = stash; stash = []; for (const q of old) if (q.L === m.L) q.k === 's' ? applySnap(q) : queueEv(q); micUi(); show(null); if (!TOUCH) input.lock(); perf = { n: 0, t: 0 };
  const md = MODS[m.o.mod]; toast(map.loc.n + (md?.n ? `・${md.n}` : ''), 2600, 'big'); if (md?.d) setTimeout(() => { if (night?.L === m.L) toast(md.d, 2600); }, 2700);
}
/** 套用房主傳來的狀態。封包可能亂序，所以每樣東西各自比對時間 */
function applySnap(s) {
  if (!night) return; for (const r of s.lo) { const e = view.ents.get(r[0]); if (!e || s.t < e.t) continue; e.t = s.t; e.p.set(r[1], r[2], r[3]); e.q.set(r[4], r[5], r[6], r[7]).normalize(); e.val = r[8]; e.holders = r[9]; }
  if (snap && s.t <= snap.t) return; snap = s; view.setDoors(s.dr); for (let i = 0; i < s.dr.length; i++) night.doors[i] = +s.dr[i];
  for (const r of s.pl) { const p = view.pls.get(r[0]); if (!p) continue; p.t = 1; p.p.set(r[1], r[2], r[3]); [, , , , p.yaw, p.pitch, p.f, p.hp, p.hold, p.v] = r; if (r[0] === meId) { me.hp = r[7]; hold = r[8]; if (p.f & 16 && !me.dead && r[11] >= me.tp) goDead(); } else if (!(p.f & 16)) mini.visit(r[1], r[3]); }
  for (const r of s.mo) { const q = view.mons.get(r[0]); if (!q) continue; q.t = 1; q.p.set(r[1], r[2], r[3]); [, , , , q.yaw, q.st, q.spd, q.stun, q.sus] = r; }
}

// ---------- 事件：聲音、震動、提示 ----------
const posOf = (id) => { if (id === meId) return null; const p = view.pls.get(id); return p ? [p.o.position.x, 1.2, p.o.position.z] : null; };
const nameOf = (id) => roster.get(id)?.name || '有人';
function meet(k) { if (seenMon.has(k)) return; seenMon.add(k); store.set('mons', JSON.stringify([...seenMon])); toast(`${MONS[k].n}：${MONS[k].tip}`, 4500); }
function goDead() { me.hide = null; me.dead = true; me.pitch = -0.25; input.crouch = false; mini.toggle(false); flash(1); }
function playEvent(e) {
  if (!night) return; const mine = e.id === meId, near = (p, r) => p && Math.hypot(p[0] - me.x, p[2] - me.z) < r;
  switch (e.type) {
    case 'spawn': if (mine) me.spawn(e.x, e.z, e.yaw, 1); break;
    case 'revive': if (mine) { me.spawn(e.x, e.z, me.yaw, e.tp); me.st = 0.6; toast('你復活了！'); } else toast(nameOf(e.id) + ' 復活了'); play('revive', mine ? null : [e.x, 1, e.z]); break;
    case 'mon': view.addMon(e.id, e.k); break; case 'ent': view.addEnt(e.id, e.k, e.who); break; case 'rm': view.removeEnt(e.id); break;
    case 'grab': case 'drop': case 'throw': play(e.type, posOf(e.id)); break;
    case 'slip': play('slip', posOf(e.id)); if (mine) toast('卡住，手滑了', 1100); break;
    case 'door': night.doors[e.i] = e.o; play('door', e.p, e.o); break; case 'stuck': if (mine) { play('stuck'); toast('門口有東西擋著', 1300); } break;
    case 'hide': play('hide', mine ? null : e.p); if (mine) { const p = night.map.props.find((q) => q.id === e.i); if (p) { me.enter(p); input.crouch = false; } } break;
    case 'out': play('hide', mine ? null : [e.x, 1.2, e.z]); if (mine) { const y = me.yaw; me.spawn(e.x, e.z, y, e.tp); me.light = true; } break;
    case 'full': if (mine) { play('stuck'); toast('裡面已經有人了', 1400); } break;
    case 'drawer': night.opened.add(e.i); view.openDrawer(e.i); play('drawer', e.p); if (e.got === 'bug') play('bug', e.p); if (mine) { toast(e.got === 'none' ? '空的' : e.got === 'bug' ? '蟑螂！好大聲…' : TOOLS[e.got] ? (e.full ? `有${TOOLS[e.got].n}，但口袋滿了` : `找到${TOOLS[e.got].n}，收進口袋`) : `翻到${ITEMS[e.got].n}！`, 1700, e.got === 'bug' ? 'red' : ''); if (e.got === 'bug') view.shake = 0.7; else if (e.got !== 'none') play('ping', 0.3, 3); } break;
    case 'leaving': play('leaving'); toast(e.late ? '天快亮了，卡車要走了！' : `${mine ? '你' : nameOf(e.id)}拉了拉桿，快上車！`, 3000, 'red'); break; case 'stay': play('ui'); toast('先不走', 1300); break;
    case 'hit': play('hit', e.p); view.burst(e.p, 8, '#e8dfc8', 2.6); float(e.p, '-' + money(e.v), 'red'); break;
    case 'smash': play('smash', e.p); view.burst(e.p, 26, ITEMS[e.k]?.f > 1.9 ? '#cfe6ee' : '#c79a62', 4); float(e.p, `${e.n}碎了`, 'red', 2); break;
    case 'thud': if (e.s > 1.5) play('thud', e.p); break; case 'cry': case 'beep': case 'ring': case 'squeak': case 'hop': case 'swing': case 'bonk': play(e.type, e.p); if (e.type === 'bonk') { { const w = e.id === meId ? me.yaw : view.pls.get(e.id)?.yaw || 0; view.burst([e.p[0] - Math.sin(w) * 1.5, 1.5, e.p[2] - Math.cos(w) * 1.5], 8, '#ffb52e', 2); } if (near(e.p, 0.6)) toast('敲暈了，快走！', 1400); } break;
    case 'steal': play('steal', e.p); meet('rat'); if (near(e.p, 12)) toast(`黑手鼠偷了${e.n}`, 2000); break;
    case 'fake': play('fake', e.p); if (near(e.p, 7)) meet('fake'); break;
    case 'bite': play('bite', e.p); if (near(e.p, 8)) { meet(e.k); if (e.id === meId) deadBy = e.k; } break;
    case 'hurt': if (mine) { play('hurt'); flash(0.8); view.shake = 1; me.kx = e.kx; me.kz = e.kz; me.st = Math.max(me.st, 0.35); me.tired = false; navigator.vibrate?.(90); if (e.by === 'fall') deadBy = ''; } break; // 被打到會補一點體力，才逃得掉
    case 'dead': play('dead', posOf(e.id)); if (mine) goDead(); else toast(`${nameOf(e.id)} 變成紙箱了，把箱子搬回卡車！`, 3600, 'red'); break;
    case 'heal': if (mine) { play('heal'); toast('回血了', 1000); } break;
    case 'alert': play(e.k + 'Alert', e.p); if (near(e.p, 14)) meet(e.k); break; case 'wave': play('wave'); toast('大樓深處有東西醒了…', 2600); break;
    case 'done': play('leaving'); toast(snap?.pl.every((p) => p[6] & 16) ? '全員變成紙箱…' : '下班！', 2500, 'big'); break;
  }
}

// ---------- 玩家按下按鍵 ----------
const nowTool = () => (roster.get(meId)?.pk?.[tool] || 0);
function fixTool() { if (!nowTool()) tool = TOOL_KEYS.find((k) => roster.get(meId)?.pk?.[k] > 0) || tool; view.setTool(nowTool() && !me.dead ? tool : null); }
function act(a, i) {
  if (phase !== 'play' || !night) return; if (a === 'menu') return openPause(); if (a === 'say') return shout(i); if (a === 'map') return mini.toggle(); if (a === 'mic') return $('micBtn').click(); if (screen) return;
  if (me.dead) { if (a === 'jump' || a === 'use') { send({ a: 'hop', w: r2(me.yaw) }); } return; }
  if (me.hide) { if (a === 'use' || a === 'jump') send({ a: 'out' }); else if (a === 'tool' && tool === 'med' && nowTool() && me.hp < night.maxHp) send({ a: 'med', on: 0 }); return; }
  switch (a) {
    case 'use': { const t = target; if (t?.type === 'door') send({ a: 'door', id: t.id }); else if (t?.type === 'lever') send({ a: 'lever' }); else if (t?.type === 'hide' || t?.type === 'drawer') send({ a: t.type, id: t.id }); else if (hold) send({ a: 'drop' }); else if (t) send({ a: 'grab', id: t.id }); break; }
    case 'throw': if (hold) send({ a: 'throw' }); break;
    case 'jump': if (me.jump()) play('jump'); else if (input.crouch) input.crouch = false; break;
    case 'crouch': input.crouch = !input.crouch; break;
    case 'light': me.light = !me.light; play('light'); break;
    case 'scan': {
      const now = performance.now(); if (now - (night.scan || -9e9) < 1300) break; Object.assign(night, { scan: now, sx: me.x, sz: me.z }); play('scan'); view.pulse(me.x, me.z, SCAN_R); startScan();
      const f = scanList(true).filter((q) => q.v).sort((p, q) => p.d - q.d); f.slice(0, 8).forEach((q, i) => play('ping', q.d / SCAN_V, i)); if (!f.length) play('nothing'); for (const q of f) if (q.e) q.e.known = true;
      setTimeout(() => { if (night?.scan === now) toast(f.length ? `${SCAN_R} 公尺內有 ${f.length} 件貨` : `${SCAN_R} 公尺內沒有貨`, 1500); }, 600); break;
    }
    case 'swap': { const has = TOOL_KEYS.filter((k) => roster.get(meId)?.pk?.[k] > 0); if (has.length) { tool = has[(has.indexOf(tool) + 1) % has.length]; fixTool(); play('ui'); } break; }
    case 'tool': if (!nowTool() || performance.now() - actT < 700) break; actT = performance.now(); if (tool === 'med' && target?.type !== 'box' && me.hp >= night.maxHp) { toast('血是滿的。對著隊友的紙箱用可以復活', 2000); break; } view.swing(); send(tool === 'med' ? { a: 'med', on: target?.type === 'box' ? target.id : 0 } : { a: tool }); break;
  }
}
/** 掃描範圍內的東西。all 為 false 時，只列出光圈已經掃到的。假貨也會混在裡面 */
function scanList(all) {
  const out = [], R = all ? SCAN_R : Math.min(SCAN_R, 0.3 + ((performance.now() - night.scan) / 1000) * SCAN_V), eye = { x: night.sx, y: 1.5, z: night.sz }, rm = roomAt(night.map, night.sx, night.sz);
  const add = (o, x, y, z, n, v) => { const d = Math.hypot(x - night.sx, z - night.sz); if (d > R) return; const seen = los(night.map, night.closed, eye, { x, y: Math.max(y, 1.2), z }) || roomAt(night.map, x, z) === rm; out.push({ ...o, x, y, z, d, n: seen ? n : n + '（牆後）', v, cls: seen ? '' : 'far' }); };
  for (const e of view.ents.values()) { const it = ITEMS[e.k], p = e.o.position; if (it && !e.fresh && !inTruck(p.x, p.z)) add({ e }, p.x, p.y + it.s[1] / 2 + 0.12, p.z, it.n, money(e.val) + (it.m > HEAVY ? ` ${it.m}kg` : '')); }
  for (const q of view.mons.values()) if (q.k === 'fake' && !q.st && !q.fresh) add({}, q.o.position.x, 0.65, q.o.position.z, '花瓶', '$444');
  if (rm) for (const p of night.map.props) { const low = p.k === 'low' && !night.opened.has(p.id); if (p.room !== rm.id || (!low && (!canHide(p) || p.out === false))) continue; const f = frontOf(p), x = p.x + f.x * 0.3, z = p.z + f.z * 0.3, d = Math.hypot(x - night.sx, z - night.sz); if (d < R) out.push({ x, y: low ? 0.55 : 1.5, z, d, n: low ? '抽屜' : '可以躲', v: '', cls: 'use' }); }
  return out;
}
function shout(i) { if (!SAYS[i] || !meId || phase !== 'play') return; $('says').hidden = true; if (isHost) relaySay(meId, i); else net?.send({ k: 'say', i }); }
function relaySay(id, i) { net?.all({ k: 'say', id, i }); say(id, i); }
function say(id, i) {
  if (!night || !SAYS[i]) return; play('say', posOf(id)); if (id === meId) { toast(SAYS[i], 1200); return; }
  float([0, 0, 0], SAYS[i], 'say', 2.4, () => { const p = view.pls.get(id); if (!p) return null; const b = p.f & 16 && view.ents.get(BOX + p.slot); return b ? [b.o.position.x, b.o.position.y + 0.6, b.o.position.z] : [p.o.position.x, 2.3, p.o.position.z]; });
}

// ---------- 每一格 ----------
function promptFor(t) {
  const key = TOUCH ? '' : '左鍵　'; if (!t) return hold ? ['', '', 0] : ['', '', 0]; if (t.type === 'door') return [key + (t.open ? '關門' : '開門')]; if (t.type === 'lever') return [snap?.go >= 0 ? (snap.left <= 10 ? '天亮了，不能再等' : key + '先不走') : key + '出發下班'];
  if (t.type === 'hide') return [key + '躲進去', target.k === 'locker' && night.map.loc.look === 'hosp' ? '冰櫃，有點冷' : '']; if (t.type === 'drawer') return [key + '翻抽屜'];
  if (t.type === 'cart') return [key + '推推車', '貨放進去比較不會壞']; if (t.type === 'box') return [key + `搬${t.who === meId ? '自己' : nameOf(t.who)}的紙箱`, '搬回卡車就能復活']; const it = ITEMS[t.k]; if (!it) return [''];
  const n = (t.holders || 0) + 1, bad = heavyFor(it.m, n, night.ups, night.solo); return [`${key}${it.n}　${money(t.val)}`, bad ? `${it.m} 公斤，要多一個人` : it.m > HEAVY ? `${it.m} 公斤，很重` : '', bad];
}
function hintFor() {
  if (me.dead && snap.ov) return `全員倒下！${snap.ov} 秒內${TOUCH ? '按「蹦」' : '按空白鍵'}蹦回卡車，就能翻盤`;
  if (me.dead) return [`${TOUCH ? '按「蹦」' : '按空白鍵'}蹦回卡車，或等隊友來搬。`, deadBy ? MONS[deadBy]?.tip : ''].filter(Boolean).join(''); if (night.o.nightNo > 2) return '';
  if (danger > 0.55 && !me.hide) return '被盯上了就甩開牠，躲進櫃子'; if (me.hide) return '';
  if (hold === CART) return ''; const it = hold && ITEMS[view.ents.get(hold)?.k]; const t = snap.t;
  if (it) { if (inTruck(me.x, me.z)) return '放在車廂裡，就算到手'; const n = view.ents.get(hold).holders; if (heavyFor(it.m, n, night.ups, night.solo)) return '抬不動，叫隊友抓另一邊'; return night.carried ? '' : '搬回外面的卡車，別撞到牆'; }
  if (snap.tot > 0 && me.z < -4) night.carried = true; if (snap.tot + night.earned >= night.quota * (camp?.night ?? base?.night ?? 1) / NIGHTS && snap.tot > 0 && inTruck(me.x, me.z)) return '進度不錯。想提早下班，就拉車廂底的紅色拉桿';
  if (me.z < -1 && !snap.tot) return t < 40 ? (TOUCH ? '左邊拖曳走路，推到底是跑步。走進大樓找貨' : 'WASD 走路，Shift 跑步。走進大樓找貨') : ''; if (!night.scan && me.z > 0) return TOUCH ? '按「掃描」看看有什麼值錢' : '按 R 掃描，看看有什麼值錢'; return '';
}
let lastT = performance.now(), waiting = false, danger = 0, perf = { n: 0, t: 0 };
function playFrame(dt) {
  const inp = input.read(); inp.crouch = input.crouch; const he = hold && view.ents.get(hold), holdInfo = he ? { id: hold, m: ITEMS[he.k]?.m || 3, n: Math.max(1, he.holders) } : null, ctx = { map: night.map, closed: night.closed, ups: night.ups, maxHp: night.maxHp, hold: holdInfo, opened: night.opened };
  if (me.hide && !me.dead) { me.limits(night.maxHp, null); me.st = Math.min(me.cap, me.st + 0.24 * dt); me.tired = false; target = null; }
  else if (!me.dead && !(solo && paused)) { const o = me.step(dt, inp, ctx); if (o.steps) play('step', null, me.run); if (o.land > 4) { play('land', null); if (o.land > 5) send({ a: 'land', s: r2(o.land) }); } if (!me.crouch) input.crouch = false; mini.visit(me.x, me.z); target = me.aim(ctx, view.ents, view.mons, TOUCH); } else { me.limits(night.maxHp, null); target = null; me.spd = 0; }
  if (!snap) return; const mp = view.pls.get(meId), my = me.dead ? view.ents.get(BOX + (mp?.slot ?? 0))?.o.position || me : me; listener(my.x, my.z, me.yaw); ambience(true, my.z > 0);
  // 其他人與怪物的聲音
  for (const p of view.pls.values()) { if (p.id === meId || p.f & 49 || !(p.f & 8)) continue; p.step += p.spd * dt; if (p.step > 1.6) { p.step = 0; play('step', [p.o.position.x, 0, p.o.position.z], !!(p.f & 2)); } }
  let near = 99; for (const q of view.mons.values()) { if (q.fresh) continue; const p = q.o.position, d = Math.hypot(p.x - my.x, p.z - my.z); if (q.k !== 'rat' && !(q.k === 'fake' && !q.st)) near = Math.min(near, d - (q.st === 1 ? 3 : 0)); q.snd -= dt; if (q.snd <= 0 && !q.stun) { const idle = { guard: q.spd > 3 ? 0.3 : q.spd ? 0.62 : 2.6, ear: q.st ? 0.7 : 1.9, dummy: q.st ? 0.16 : 0.3, rat: 0.7, ghost: 2.1, fake: 3 }[q.k]; q.snd = idle; if (q.k !== 'dummy' || q.st) play(q.k + 'Idle', [p.x, 1, p.z], q.spd); } }
  danger += ((me.dead ? 0 : Math.max(0, 1 - near / 8)) - danger) * Math.min(1, dt * 3); night.beat -= dt; if (danger > 0.15 && night.beat <= 0) { night.beat = 1.15 - danger * 0.6; play('heart', danger * 0.6); }
  if (voice) for (const p of view.pls.values()) { const r = roster.get(p.id); if (r?.peer && p.id !== meId) { const q = p.f & 16 ? view.ents.get(BOX + p.slot)?.o.position || p.o.position : p.o.position; voice.setDistance(r.peer, Math.hypot(q.x - my.x, q.z - my.z)); } }
  if (he) he.known = true; const useText = target?.type === 'door' ? (target.open ? '關' : '開') : target?.type === 'lever' ? '拉' : me.hide ? '出來' : target?.type === 'hide' ? '躲' : target?.type === 'drawer' ? '翻' : hold ? '放' : target?.type === 'cart' ? '推' : me.dead ? '蹦' : '拿';
  let pr = me.dead ? ['你變成紙箱了'] : me.hide ? [TOUCH ? '躲好了' : '左鍵　出來', '別出聲，等牠走遠'] : promptFor(target); if (!TOUCH && !document.pointerLockElement && input.enabled && navigator.webdriver !== true && document.hasFocus()) pr = ['點一下畫面，用滑鼠轉視角'];
  hud({ me, left: snap.left, tot: snap.tot, earned: night.earned, quota: night.quota, go: snap.go, maxHp: night.maxHp, prompt: pr, useText, useOn: !!target || !!hold || me.dead || !!me.hide, scanning: performance.now() - (night.scan || -9e9) < 1300, hold, hint: hintFor(), tool, pk: roster.get(meId)?.pk || {}, mic: voice?.on ? Math.round(voice.lv || 0) : 0, tick: () => play('tick') });
  view.setBoard(snap.tot, Math.max(0, night.quota - night.earned - snap.tot), clockText(snap.left), snap.go >= 0 ? '準備出發' : '');
}
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - lastT) / 1000, dt = Math.min(0.1, raw); lastT = now; const t0 = performance.now();
  if (isHost) hostTick(dt); const on = phase === 'play' && night; if (on) playFrame(dt);
  view.frame(dt, on ? { id: meId, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, eye: me.eye, light: me.light, crouch: me.crouch, spd: me.ground ? me.spd : 0, ground: me.ground, dead: me.dead, hide: me.hide, boxId: BOX + (roster.get(meId)?.c ?? 0), hold, go: snap?.go >= 0 } : null);
  if (on) { labels(dt, view, scanList); overlay(dt, danger); mini.draw(dt, { id: meId, x: me.x, z: me.z, yaw: me.yaw }, view.pls, view.ents); }
  if (!isHost && net && on) { const w = now - lastSnapAt > 2500; if (w !== waiting) { waiting = w; toast(w ? '等待房主回應…' : '連上了！', w ? 60000 : 700); } }
  if (on && !document.hidden && raw < 0.5 && !store.get('q') && view.q > 0) { perf.n++; perf.t += raw; if (perf.n === 150) { if (perf.t / perf.n > 0.03) { view.quality(view.q - 1); qUi(); } perf = { n: 0, t: 0 }; } } // 跑不動就自動降畫質
  frameMs += (performance.now() - t0 - frameMs) * 0.05;
}
let frameMs = 0;

// ---------- 大廳 ----------
let qrFor = ''; const link = () => location.origin + location.pathname + '?room=' + code;
async function renderLobby() {
  $('roomCode').textContent = code; $('crew').replaceChildren(...crewList(true)); $('startBtn').hidden = !isHost; $('startBtn').textContent = roster.size > 1 ? `${roster.size} 個人，開始上班` : '先自己上班';
  $('lobbyNote').textContent = isHost ? '傳完連結請回到這個畫面，切走的話朋友會進不來。朋友中途也能加入。' : '等房主按開始…';
  if (qrFor !== code) {
    qrFor = code; const { qrcode } = await import('../vendor/qrcode.mjs'), q = qrcode(0, 'M'); q.addData(link()); q.make(); const n = q.getModuleCount(), s = Math.max(3, Math.floor(300 / (n + 8))), c = $('qr'); c.width = c.height = s * (n + 8);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#21282a'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
  }
}
function crewList(fill) { const li = [...roster.values()].map((p) => { const e = el('li'); e.style.setProperty('--c', COLORS[p.c]); e.append(el('span', '', p.name + (p.id === meId ? '（你）' : ''))); const n = TOOL_KEYS.filter((k) => p.pk?.[k] > 0).map((k) => TOOLS[k].n + (p.pk[k] > 1 ? '×' + p.pk[k] : '')).join('、'); if (n) e.append(el('small', '', n)); return e; }); while (fill && li.length < MAX_PLAYERS) li.push(el('li', 'empty', '等待加入')); return li; }

// ---------- 派遣單 ----------
function renderBase() {
  const b = base, k = Math.min(1, b.earned / b.quota); $('bTitle').textContent = `第 ${b.contract} 期合約`; $('bNight').textContent = `第 ${b.night} 晚，共 ${NIGHTS} 晚`; $('bWallet').textContent = money(b.wallet); $('bBar').style.width = k * 100 + '%';
  $('bQuota').textContent = b.earned >= b.quota ? `已達標：${money(b.earned)} / ${money(b.quota)}` : `已交 ${money(b.earned)}，額度 ${money(b.quota)}`; const code_ = $('bCode'); code_.hidden = solo; code_.textContent = '房號 ' + code; $('bCrew').replaceChildren(...crewList(false)); $('bCrewBox').hidden = solo;
  $('locs').replaceChildren(...LOCS.map((l) => {
    const e = el('button', 'loc r' + l.risk); e.type = 'button'; const m = b.offers[l.id], M = MODS[m], top = el('span', 'lh'); top.append(el('b', '', l.n), el('em', '', '風險' + l.risk)); e.append(top, el('span', 'li', `貨物約 ${money(l.value * crew(roster.size) * (m === 'moon' ? 1.3 : 1))}　${l.fee ? '車資 ' + money(l.fee) : '免車資'}`)); if (M.n) e.append(el('span', 'lm', `${M.n}：${M.d}`));
    e.setAttribute('aria-pressed', b.loc === l.id); e.disabled = !isHost || b.wallet < l.fee; e.onclick = () => { camp.loc = l.id; save(); syncBase(); }; return e;
  }));
  const pk = roster.get(meId)?.pk || {}, item = (n, d, own, price, ok, msg) => { const r = el('div', 'item'), t = el('div'), q = el('b', '', n); if (own) q.append(el('i', '', own)); t.append(q, el('small', '', d)); const u = el('button', 'btn', price); u.type = 'button'; u.disabled = !ok; u.onclick = () => (isHost ? buy(meId, msg) : net?.send({ k: 'buy', ...msg })); r.append(t, u); return r; };
  $('tools').replaceChildren(...TOOL_KEYS.map((t) => { const T = TOOLS[t], full = (pk[t] || 0) >= (T.uses || LIMIT[t]); return item(T.n, T.d, pk[t] ? (T.uses ? `剩 ${pk[t]} 次` : `有 ${pk[t]} 個`) : '', full ? '滿了' : money(T.price), !full && b.wallet >= T.price, { t }); }));
  $('upg').replaceChildren(...Object.keys(UPGRADES).map((u) => { const U = UPGRADES[u], lv = b.ups[u] || 0, max = lv >= U.max, p = max ? 0 : upPrice(u, lv); return item(U.n, U.d, lv ? `${lv} 級` : '', max ? '最高級' : money(p), !max && b.wallet >= p, { u }); }));
  $('goBtn').hidden = !isHost; $('goBtn').textContent = `出發去${LOCS.find((l) => l.id === b.loc).n}`; $('bNote').textContent = isHost ? '' : '房主選好地點就出發。你可以先買東西。';
}

// ---------- 下班單 ----------
const STATE = { ok: ['平安下班', ''], box: ['裝箱帶回', 'mid'], left: ['被丟在現場', 'bad'], lost: ['下落不明', 'bad'] };
function renderRes() {
  const m = res, r = m.r, row = (a, b, c) => { const t = el('tr', c); t.append(el('td', '', a), el('td', '', b)); return t; };
  $('rTitle').textContent = r.wiped ? '全員變成紙箱' : `第 ${m.night} 晚下班單`; $('rStamp').textContent = { pass: '合約達成', win: '正式退休', fail: '開除', '': r.wiped ? '白做工' : '收工' }[m.end]; $('rStamp').className = 'stamp ' + (m.end === 'fail' || (r.wiped && !m.end) ? 'bad' : 'good');
  const rows = [row(`帶回 ${r.count} 件貨`, money(r.value))]; if (m.pen) rows.push(row('有人沒回來，扣 10%／人', '-' + money(m.pen), 'minus')); rows.push(row('今晚入帳', money(m.net), 'sum')); if (r.broken) rows.push(row('弄壞的東西（不另外扣）', money(r.broken), 'dim')); if (m.bonus) rows.push(row('合約獎金', '+' + money(m.bonus))); $('rBill').replaceChildren(...rows);
  $('rBar').style.width = Math.min(1, m.earned / m.quota) * 100 + '%'; $('rQuota').textContent = `本期進度 ${money(m.earned)} / ${money(m.quota)}` + (m.end ? '' : `，還剩 ${NIGHTS - m.night} 晚`);
  $('rCrew').replaceChildren(...r.crew.map((c) => { const p = roster.get(c.id), e = el('li'), [t, k] = STATE[r.wiped ? 'lost' : c.state], w = m.titles[c.id]; e.style.setProperty('--c', COLORS[p?.c ?? 0]); e.append(el('span', '', p?.name || '離開的人'), el('em', k, t)); if (w) e.append(el('small', '', `${w[0]}：${w[1]}`)); return e; }));
  $('rTotal').hidden = !m.total; if (m.total) $('rTotal').textContent = `${m.end === 'win' ? '四期合約全部完成！' : ''}總共上了 ${m.total.nights} 晚，賺了 ${money(m.total.sum)}，弄壞 ${money(m.total.broken)}，倒下 ${m.total.deaths} 次。`;
  $('nextBtn').hidden = !isHost; $('nextBtn').textContent = m.end === 'fail' ? '重新應徵' : m.end === 'win' ? '繼續無盡加班' : m.end === 'pass' ? '簽下一期合約' : '準備下一晚'; $('rNote').textContent = isHost ? '' : '等房主繼續…';
  const a = life(), pay = m.late ? 0 : m.net; store.set('life', a + pay); const un = HATS.find((h) => h.need > a && h.need <= a + pay); $('rHat').hidden = !un; if (un) $('rHat').textContent = `解鎖新帽子：${un.n}（在主選單更換）`; play(m.end === 'fail' || r.wiped ? 'bad' : 'good');
}
$('nextBtn').onclick = () => { if (!isHost || phase !== 'res') return; camp ||= newCamp(); openBase(); };

// ---------- 其他畫面 ----------
let backTo = 'menu';
function openNotes(from) { backTo = from; $('notes').replaceChildren(...Object.keys(MONS).map((k) => monsterCard(k, seenMon.has(k)))); show('notes'); }
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => show(backTo); }); document.querySelectorAll('[data-notes]').forEach((b) => { b.onclick = () => openNotes(screen); });
$('howBtn').onclick = () => { backTo = 'menu'; show('how'); }; $('setBtn').onclick = () => { backTo = 'menu'; openPause(true); };
function openPause(fromMenu) { if (fromMenu !== true && (phase !== 'play' || screen)) return; paused = fromMenu !== true; const inGame = paused; $('pTitle').textContent = inGame ? (solo ? '暫停' : '選單') : '設定'; $('pCode').textContent = inGame && !solo ? `房號 ${code}（遊戲沒有暫停）` : ''; $('resumeBtn').textContent = inGame ? '回去工作' : '完成'; $('quitBtn').hidden = !inGame; show('pause'); }
$('resumeBtn').onclick = () => { if (phase === 'play') { paused = false; show(null); if (!TOUCH) input.lock(); } else show('menu'); }; $('quitBtn').onclick = () => backToMenu();
function closeVoice() { voice?.close(); voice = null; micUi(); }
function micUi() { const on = !!voice?.on; $('micBtn').setAttribute('aria-pressed', on); $('micTxt').textContent = on ? '關麥' : '開麥'; }
$('micBtn').onclick = async () => {
  if (!voice) return; if (voice.on) voice.stop(); else { if (!navigator.mediaDevices?.getUserMedia) { toast('語音需要用 https 網址開啟'); return; } const v = voice; try { await v.start(); if (v !== voice) { v.stop(); return; } v.sync([...roster.values()].map((p) => p.peer).filter(Boolean)); toast('麥克風開了。怪物也聽得到你', 2600); } catch { toast('沒有麥克風權限'); } } micUi();
};
// 手機上另一隻手指按著搖桿時不會產生 click，所以遊戲中的按鈕改聽 pointerdown；鍵盤觸發的 click 則 detail 為 0
function onTap(e, fn) { e.addEventListener('pointerdown', (q) => { q.preventDefault(); fn(q); }); e.addEventListener('click', (q) => { if (q.detail === 0) fn(q); }); }
for (const [id, a] of [['useBtn', 'use'], ['jumpBtn', 'jump'], ['crouchBtn', 'crouch'], ['lightBtn', 'light'], ['throwBtn', 'throw'], ['scanBtn', 'scan'], ['toolBtn', 'tool'], ['swapBtn', 'swap'], ['mapBtn', 'map'], ['menuBtn', 'menu']]) onTap($(id), () => act(a));
SAYS.forEach((t, i) => { const b = el('button', '', t); b.type = 'button'; onTap(b, () => shout(i)); $('says').append(b); }); onTap($('sayBtn'), () => { $('says').hidden = !$('says').hidden; });

function backToMenu(msg) {
  session = null; if (isHost) net?.all({ k: 'end' }); else net?.send({ k: 'bye' }); const n = net; net = null; setTimeout(() => n?.close(), 250); closeVoice(); ambience(false); sim?.free(); sim = null;
  isHost = solo = paused = waiting = false; night = snap = base = res = camp = null; meId = null; roomN = phN = 0; members = new Map(); roster = new Map(); stash = []; phase = 'menu'; mini.toggle(false); $('toast').className = ''; MENU_MAP(); menuUi(); show('menu'); if (msg) toast(msg, 5000);
}
let wake = null; async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* 不支援就算了 */ } }
const goFull = () => { if (TOUCH && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => window.screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); };
$('hostBtn').onclick = () => { keepAwake(); startHost(false); }; $('soloBtn').onclick = () => { keepAwake(); goFull(); startHost(true); };
$('joinBtn').onclick = () => { const c = cleanCode($('code').value); if (c.length !== 5) { toast('房號是 5 個字'); $('code').focus(); return; } keepAwake(); goFull(); startJoin(c); };
$('code').onkeydown = (e) => { if (e.key === 'Enter') $('joinBtn').click(); }; $('cancelBtn').onclick = $('leaveBtn').onclick = $('bLeave').onclick = $('rLeave').onclick = () => backToMenu();
$('startBtn').onclick = () => { goFull(); chooseSave(); }; $('contBtn').onclick = () => { camp = { ...newCamp(), ...json(solo ? 'save1' : 'saveN', {}) }; openBase(); }; $('freshBtn').onclick = () => { camp = newCamp(); openBase(); }; $('goBtn').onclick = startNight;
$('shareBtn').onclick = $('bCode').onclick = async () => { const d = { title: '噓，夜班中', text: `來上夜班！房號 ${code}`, url: link() }; if (navigator.share && TOUCH) { try { await navigator.share(d); } catch { /* 使用者取消 */ } return; } try { await navigator.clipboard.writeText(link()); toast('連結已複製'); } catch { toast('請直接告訴朋友房號'); } };

// 設定
let muted = store.get('mute') === '1'; const muteUi = () => { setMuted(muted); $('muteBtn').textContent = muted ? '聲音：關' : '聲音：開'; }; $('muteBtn').onclick = () => { muted = !muted; store.set('mute', muted ? '1' : '0'); muteUi(); };
const qUi = () => { $('qBtn').textContent = '畫質：' + ['低', '中', '高'][view.q]; }; $('qBtn').onclick = () => { view.quality((view.q + 1) % 3); store.set('q', view.q); qUi(); };
$('sens').oninput = () => { input.sens = +$('sens').value; store.set('sens', input.sens); }; $('sens').value = input.sens = +store.get('sens', 1) || 1; if (store.get('q')) view.quality(+store.get('q')); qUi(); muteUi();
function menuUi() { const L = life(); $('hats').replaceChildren(...HATS.map((h, i) => { const b = el('button', 'hat', L >= h.need ? h.n : `${money(h.need)}`); b.type = 'button'; b.disabled = L < h.need; b.setAttribute('aria-pressed', myHat() === i); b.onclick = () => { store.set('hat', i); menuUi(); }; return b; })); $('lifeTxt').textContent = L ? `生涯收入 ${money(L)}` : '賺越多錢，解鎖越多帽子'; }

addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true); document.addEventListener('click', (e) => { if (e.target.closest('.btn,.links button,.loc,.hat')) play('ui'); });
document.addEventListener('visibilitychange', () => { if (isHost && phase === 'play') net?.all({ k: 'pause', on: document.hidden }); if (!document.hidden && wake !== null && phase !== 'menu') keepAwake(); });
addEventListener('pagehide', () => { if (isHost) net?.all({ k: 'end' }); else net?.send({ k: 'bye' }); });
$('name').value = store.get('name', ''); menuUi(); const invited = cleanCode(new URLSearchParams(location.search).get('room')); if (invited) { $('code').value = invited; $('joinBtn').classList.add('main'); $('hostBtn').classList.remove('main'); }
MENU_MAP(); show('menu'); requestAnimationFrame(loop);

// 自動化測試用
window.__ns = { view, input, me, mini, act, get sim() { return sim; }, get phase() { return phase; }, get screen() { return screen; }, get code() { return code; }, get roster() { return roster; }, get night() { return night; }, get snap() { return snap; }, get target() { return target; }, get camp() { return camp; }, get voice() { return voice; }, get res() { return res; }, get ms() { return frameMs; }, lookDir };
