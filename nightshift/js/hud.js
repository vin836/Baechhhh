// 遊戲中的介面：體力條、時鐘、看板、掃描標籤、冒字、小地圖。
import { ITEMS, MONS, TOOLS, TOOL_KEYS, COLORS, NIGHT_SECONDS, money } from './data.js';
import { C, TRUCK, roomAt } from './map.js';
export const $ = (id) => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

let cache = {};
const set = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };
export const resetHud = () => { cache = {}; floats.forEach((f) => f.e.remove()); floats.length = 0; tags.forEach((t) => { t.e.hidden = true; }); scanT = 0; flashV = 0; };

let toastT;
export function toast(t, ms = 1900, cls = '') { const e = $('toast'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, ms); }
export const clockText = (left) => { const m = Math.floor((480 * (1 - Math.max(0, left) / NIGHT_SECONDS)) / 5) * 5, h = (22 + Math.floor(m / 60)) % 24; return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

let flashV = 0; export const flash = (v) => { flashV = Math.max(flashV, v); };

export function hud(s) { // s: 目前要顯示的所有數字
  set('clk', clockText(s.left), (v) => { $('clock').textContent = v; }); set('clkc', s.left < 60, (v) => $('clock').classList.toggle('hot', v));
  set('tot', s.tot, (v) => { $('tot').textContent = money(v); }); const have = s.earned + s.tot, need = Math.max(0, s.quota - have);
  set('need', need, (v) => { $('need').textContent = v ? `還差 ${money(v)}` : '額度達標'; $('need').classList.toggle('ok', !v); }); set('qb', Math.round(Math.min(1, have / s.quota) * 200), (v) => { $('qbar').style.width = v / 2 + '%'; });
  set('go', s.go >= 0 ? Math.ceil(s.go) : -1, (v) => { $('go').hidden = v < 0; $('go').textContent = v < 0 ? '' : `卡車 ${v} 秒後出發`; if (v >= 0 && v <= 5) s.tick(); });
  const m = s.me; set('dead', m.dead, (v) => { $('vit').hidden = v; $('cross').hidden = v; $('hud').classList.toggle('dead', v); });
  set('hp', `${Math.ceil(m.hp)}/${s.maxHp}`, () => { $('hpn').textContent = Math.ceil(m.hp); $('hpb').style.width = (m.hp / s.maxHp) * 100 + '%'; $('hpb').className = m.hp < s.maxHp * 0.35 ? 'low' : ''; });
  set('st', Math.round(m.st * 250), (v) => { $('stb').style.width = v / 2.5 + '%'; }); set('tired', m.tired, (v) => $('stam').classList.toggle('tired', v));
  set('hc', Math.round(m.hurtCut * 100), (v) => { $('cutHurt').style.width = v + '%'; }); set('lc', Math.round(m.loadCut * 100), (v) => { $('cutLoad').style.width = v + '%'; });
  set('pr', s.prompt.join('|'), () => { const [t, sub, bad] = s.prompt; $('prompt').hidden = !t; $('ptxt').textContent = t || ''; $('psub').textContent = sub || ''; $('psub').hidden = !sub; $('prompt').classList.toggle('bad', !!bad); });
  set('use', s.useText, (v) => { $('useBtn').textContent = v; }); set('usec', s.useOn, (v) => $('useBtn').classList.toggle('on', v)); set('thr', !!s.hold, (v) => { $('throwBtn').hidden = !v; });
  set('hide', !!m.hide, (v) => { $('slats').hidden = !v; $('hud').classList.toggle('hid', v); });
  set('scanb', s.scanning, (v) => $('scanBtn').classList.toggle('on', v));
  set('hint', s.hint, (v) => { $('hint').textContent = v; $('hint').hidden = !v; });
  set('tool', s.tool + JSON.stringify(s.pk), () => { const n = s.pk[s.tool] || 0, has = TOOL_KEYS.some((k) => s.pk[k] > 0); $('toolBox').hidden = !has; $('swapBtn').hidden = TOOL_KEYS.filter((k) => s.pk[k] > 0).length < 2; $('toolName').textContent = n ? TOOLS[s.tool].n : ''; $('toolN').textContent = n ? '×' + n : ''; });
  set('li', m.light, (v) => $('lightBtn').classList.toggle('on', v)); set('cr', m.crouch, (v) => $('crouchBtn').classList.toggle('on', v)); set('mic', s.mic, (v) => { $('micLv').style.transform = `scaleX(${v / 9})`; });
}
export function overlay(dt, danger) { flashV = Math.max(0, flashV - dt * 1.6); const v = Math.min(1, flashV + danger * 0.45); set('vig', Math.round(v * 40), (q) => { $('blood').style.opacity = q / 40; }); }

// ---------- 掃描標籤與冒字 ----------
const tags = [], floats = []; let scanT = 0;
export const startScan = () => { scanT = 4.2; };
export function labels(dt, view, list) { // list: [{x,y,z,n,v,cls}]，只在掃描後幾秒內顯示
  scanT = Math.max(0, scanT - dt); let i = 0;
  if (scanT > 0) for (const q of list()) { const p = view.project(q.x, q.y, q.z); if (!p || p.x < -40 || p.x > innerWidth + 40 || i > 31) continue; let t = tags[i]; if (!t) { const e = el('div', 'tagl'); t = { e, a: e.appendChild(el('span')), b: e.appendChild(el('b')) }; $('labels').append(e); tags.push(t); } i++; t.e.hidden = false; if (t.c !== q.cls) t.e.className = 'tagl ' + (t.c = q.cls || ''); t.e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; t.e.style.opacity = Math.min(1, scanT * 2); if (t.a.textContent !== q.n) t.a.textContent = q.n; if (t.b.textContent !== q.v) t.b.textContent = q.v; }
  for (; i < tags.length; i++) tags[i].e.hidden = true;
  for (let k = floats.length - 1; k >= 0; k--) { const f = floats[k]; f.t += dt; if (f.t > f.life) { f.e.remove(); floats.splice(k, 1); continue; } if (f.follow) { const q = f.follow(); if (!q) { f.e.hidden = true; continue; } [f.x, f.y, f.z] = q; } const p = view.project(f.x, f.y + (f.follow ? 0 : f.t * 0.5), f.z); f.e.hidden = !p; if (p) { f.e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; f.e.style.opacity = Math.min(1, (f.life - f.t) * 3); } }
}
export function float(p, text, cls = '', life = 1.3, follow = null) { const e = el('div', 'fl ' + cls); e.append(el('span', '', text)); $('labels').append(e); floats.push({ x: p[0], y: p[1], z: p[2], e, t: 0, life, follow }); if (floats.length > 16) floats.shift().e.remove(); }

// ---------- 小地圖：只畫走過的房間 ----------
export class MiniMap {
  constructor() { this.on = false; this.seen = new Set(); this.t = 0; }
  reset(map) { this.map = map; this.seen.clear(); }
  toggle(v = !this.on) { this.on = v; $('mapBox').hidden = !v; this.t = 0; }
  visit(x, z) { const r = this.map && z > 0 && roomAt(this.map, x, z); if (r) this.seen.add(r.id); }
  draw(dt, me, pls, ents) {
    if (!this.on || (this.t -= dt) > 0) return; this.t = 0.1; const m = this.map, cv = $('mapCv'), W = 300, H = 330, g = cv.getContext('2d'); if (cv.width !== W * 2) { cv.width = W * 2; cv.height = H * 2; } g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
    const k = Math.min((W - 20) / (m.bx1 - m.bx0), (H - 20) / (m.bz1 + 14)), ox = W / 2 - ((m.bx0 + m.bx1) / 2) * k, X = (x) => ox + x * k, Y = (z) => H - 10 - (z + 14) * k; // 大門在下方，越往上越深
    const flip = (x) => X(m.bx0 + m.bx1 - x); // 從卡車看進去，左右才會一致
    g.fillStyle = '#d8432e'; g.fillRect(flip(TRUCK.x1), Y(TRUCK.z1), (TRUCK.x1 - TRUCK.x0) * k, (TRUCK.z1 - TRUCK.z0) * k); g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of m.rooms) { const x = flip(m.X(r.x + r.w)), y = Y(m.Z(r.y + r.h)), w = r.w * C * k, h = r.h * C * k, s = this.seen.has(r.id); g.fillStyle = s ? (r.hall ? '#cfc6ab' : '#f4ecd6') : 'rgba(33,40,42,.18)'; g.fillRect(x, y, w, h); if (s) { g.strokeStyle = '#21282a'; g.lineWidth = 1.5; g.strokeRect(x, y, w, h); if (!r.hall) { g.fillStyle = '#5c6467'; g.fillText(r.name.slice(0, Math.max(2, Math.floor(w / 10))), x + w / 2, y + h / 2); } } }
    g.fillStyle = '#d8432e'; for (const d of m.doors) if (this.seen.has(d.a) || this.seen.has(d.b)) { const v = d.dir === 'x'; g.fillRect(flip(d.x) - (v ? 1.5 : 4), Y(d.z) - (v ? 4 : 1.5), v ? 3 : 8, v ? 8 : 3); }
    for (const e of ents.values()) { const it = ITEMS[e.k]; if (!it || !e.known || e.o.position.z < 0) continue; g.fillStyle = '#b07a10'; g.fillRect(flip(e.o.position.x) - 2, Y(e.o.position.z) - 2, 4, 4); }
    for (const p of pls.values()) { const mine = p.id === me.id, x = flip(mine ? me.x : p.o.position.x), y = Y(mine ? me.z : p.o.position.z), a = mine ? me.yaw : p.yaw; g.save(); g.translate(x, y); g.rotate(-a - Math.PI); g.fillStyle = COLORS[p.slot]; g.strokeStyle = '#21282a'; g.lineWidth = 1.5; g.beginPath(); if (p.f & 16) g.rect(-4, -4, 8, 8); else { g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(-5.5, 6); g.closePath(); } g.fill(); g.stroke(); g.restore(); }
  }
}
export function monsterCard(k, known) { const d = el('div', 'mon' + (known ? '' : ' unk')); d.append(el('b', '', known ? MONS[k].n : '？？？'), el('p', '', known ? MONS[k].rule : '還沒遇到過。')); return d; }
