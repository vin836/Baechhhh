// 地圖生成、碰撞、視線與怪物尋路。所有人用同一個 seed 會得到一模一樣的地圖，
// 所以連線時只要傳 seed，不用傳整張地圖。這個檔案不碰畫面。
import { LOCS, ITEMS, MODS, rng, crew } from './data.js';

export const C = 3.4;            // 一格的邊長（公尺）
export const WALL_H = 3;
export const DOOR_W = 1.5, DOOR_H = 2.3;
const T = 0.1;                   // 牆的一半厚度
const N = 0.3;                   // 尋路格的邊長

// 卡車：停在大門前，車廂尾端朝著大門（+z）
export const TRUCK = { x0: -1.9, x1: 1.9, z0: -14, z1: -8 };
export const inTruck = (x, z, pad = 0) => x > TRUCK.x0 - pad && x < TRUCK.x1 + pad && z > TRUCK.z0 - pad && z < TRUCK.z1 + 0.5 + pad;
export const YARD = { x0: -15, x1: 15, z0: -20 };

// 家具：w 寬、h 高、d 深；top 是可以放貨的高度；under 表示能蹲著躲進去
export const PROPS = {
  cabinet: { w: 1.1, h: 1.95, d: 0.5 }, shelf: { w: 1.5, h: 1.5, d: 0.42, top: 1.5 }, low: { w: 1.4, h: 0.72, d: 0.46, top: 0.72 },
  desk: { w: 1.5, h: 0.78, d: 0.8, top: 0.78, under: 0.7 }, table: { w: 1.7, h: 0.8, d: 1.1, top: 0.8, under: 0.72 },
  bed: { w: 1.05, h: 0.62, d: 2.05, top: 0.62, under: 0.4 }, sofa: { w: 1.9, h: 0.78, d: 0.85 }, crate: { w: 0.8, h: 0.8, d: 0.8, top: 0.8 },
  locker: { w: 0.95, h: 1.9, d: 0.5 }, sink: { w: 1.5, h: 0.88, d: 0.6, top: 0.88 }, altar: { w: 1.6, h: 1.15, d: 0.6, top: 1.15 },
  plant: { w: 0.5, h: 1.1, d: 0.5 }, gurney: { w: 0.75, h: 0.85, d: 1.95, top: 0.85, under: 0.75 }, chairs: { w: 1.8, h: 0.45, d: 0.5, top: 0.45 },
};
const SETS = {
  客廳: ['sofa', 'low', 'cabinet', 'plant', 'shelf'], 臥室: ['bed', 'cabinet', 'low', 'desk'], 廚房: ['sink', 'cabinet', 'low', 'sink'],
  儲藏室: ['crate', 'shelf', 'crate', 'cabinet', 'shelf'], 神明廳: ['altar', 'cabinet', 'chairs', 'low', 'plant'],
  教室: ['locker', 'low', 'shelf', 'plant'], 音樂教室: ['shelf', 'cabinet', 'chairs', 'low'], 自然教室: ['sink', 'cabinet', 'shelf', 'low'],
  教師辦公室: ['desk', 'cabinet', 'desk', 'plant'], 圖書室: ['shelf', 'locker', 'shelf', 'low'],
  病房: ['bed', 'low', 'bed', 'cabinet'], 診間: ['desk', 'gurney', 'cabinet', 'sink'], 手術室: ['cabinet', 'sink', 'low'],
  藥局: ['shelf', 'cabinet', 'shelf', 'low'], 太平間: ['locker', 'locker', 'gurney', 'gurney'], 走廊: ['chairs', 'plant', 'locker', 'low'],
};
const CENTER = { 客廳: 'table', 神明廳: 'table', 教室: 'desk', 自然教室: 'table', 圖書室: 'table', 手術室: 'gurney', 教師辦公室: 'desk', 廚房: 'table' };

export function buildMap(locId, seed, { players = 2, mod = 'none', level = 1 } = {}) {
  const loc = LOCS.find((l) => l.id === locId) || LOCS[0], r = rng(seed);
  const W = loc.w, H = loc.h, ox = -Math.floor(W / 2) * C - C / 2 + (W % 2 ? 0 : C / 2 - C / 2); // 讓大門落在 x=0 附近的格子中央
  const X = (i) => ox + i * C, Z = (j) => j * C;
  const rooms = [], grid = Array.from({ length: H }, () => Array(W).fill(-1));

  // 1. 切房間：大塊區域從中間切開並留一條走廊，小塊直接切成兩間
  const add = (x, y, w, h, hall) => { const id = rooms.length; rooms.push({ id, x, y, w, h, hall, name: hall ? '走廊' : '' }); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid[j][i] = id; };
  const split = (x, y, w, h) => {
    if (w <= 3 && h <= 3 && (w * h <= 6 || r() < 0.5)) return add(x, y, w, h);
    if (w <= 1 || h <= 1) return add(x, y, w, h);
    const v = w === h ? r() < 0.5 : w > h, L = v ? w : h;
    if (L >= 6) {
      const c = 2 + r.int(L - 4);
      if (v) { split(x, y, c, h); add(x + c, y, 1, h, true); split(x + c + 1, y, w - c - 1, h); }
      else { split(x, y, w, c); add(x, y + c, w, 1, true); split(x, y + c + 1, w, h - c - 1); }
    } else {
      const c = L <= 3 ? 1 + r.int(L - 1) : 2 + r.int(L - 3);
      if (v) { split(x, y, c, h); split(x + c, y, w - c, h); } else { split(x, y, w, c); split(x, y + c, w, h - c); }
    }
  };
  // 大門一定接著一間玄關
  const ei = Math.floor(W / 2);
  split(0, 0, W, H);
  const names = [];
  for (const m of rooms) if (!m.hall) { if (!names.length) names.push(...r.shuffle(loc.rooms.slice())); m.name = names.pop(); }

  // 2. 找出相鄰的房間，連成一棵樹，再多開幾個門形成迴圈（被追時才有路繞）
  const adj = new Map();
  const link = (a, b, i, j, dir) => { if (a === b) return; const k = a < b ? a + ',' + b : b + ',' + a; if (!adj.has(k)) adj.set(k, []); adj.get(k).push({ i, j, dir }); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (i + 1 < W) link(grid[j][i], grid[j][i + 1], i + 1, j, 'x');   // 牆面垂直於 x 軸
    if (j + 1 < H) link(grid[j][i], grid[j + 1][i], i, j + 1, 'z');
  }
  const par = rooms.map((_, i) => i), find = (a) => (par[a] === a ? a : (par[a] = find(par[a])));
  const pairs = r.shuffle([...adj.keys()]).map((k) => { const [a, b] = k.split(',').map(Number); return { a, b, k, w: (rooms[a].hall || rooms[b].hall ? 0 : 1) + r() * 0.8 }; }).sort((p, q) => p.w - q.w);
  const gaps = new Map(), doors = [];
  const open = (e, p, door) => {
    gaps.set(e.dir + e.i + ',' + e.j, true);
    const d = { id: doors.length, dir: e.dir, x: e.dir === 'x' ? X(e.i) : X(e.i) + C / 2, z: e.dir === 'x' ? Z(e.j) + C / 2 : Z(e.j), leaf: door, a: p.a, b: p.b };
    doors.push(d);
    for (const k of [p.a, p.b]) if (k >= 0) (rooms[k].doors ||= []).push(d);
  };
  for (const p of pairs) {
    const tree = find(p.a) !== find(p.b); if (tree) par[find(p.a)] = find(p.b);
    if (tree || r() < 0.3) open(r.pick(adj.get(p.k)), p, r() < 0.6);
  }
  gaps.set('z' + ei + ',0', true);
  const entry = { id: doors.length, dir: 'z', x: X(ei) + C / 2, z: 0, leaf: false, a: grid[0][ei], b: -1, main: true };
  doors.push(entry); (rooms[grid[0][ei]].doors ||= []).push(entry);

  // 3. 牆：把連續的牆段合併，中間挖門洞
  const boxes = [];                       // {x0,x1,y0,y1,z0,z1,k} 所有固定碰撞體
  const box = (k, x0, x1, y0, y1, z0, z1, extra) => { const b = { k, x0, x1, y0, y1, z0, z1, ...extra }; boxes.push(b); return b; };
  const wallRun = (dir, line, from, to) => {
    if (to - from < 0.01) return;
    if (dir === 'x') box('wall', line - T, line + T, 0, WALL_H, from, to); else box('wall', from, to, 0, WALL_H, line - T, line + T);
  };
  const lintel = (dir, line, mid) => {
    const a = mid - DOOR_W / 2, b = mid + DOOR_W / 2;
    if (dir === 'x') box('wall', line - T, line + T, DOOR_H, WALL_H, a, b, { lintel: 1 }); else box('wall', a, b, DOOR_H, WALL_H, line - T, line + T, { lintel: 1 });
  };
  const line = (dir, n, len, at, pos, isWall) => {
    let s = null;
    for (let q = 0; q <= len; q++) {
      const w = q < len && isWall(q), gap = q < len && gaps.has(dir + (dir === 'x' ? n + ',' + q : q + ',' + n));
      if (!w) { if (s !== null) { wallRun(dir, at, s, pos(q) + T); s = null; } continue; }
      if (s === null) s = pos(q) - T;
      if (gap) { const mid = pos(q) + C / 2; wallRun(dir, at, s, mid - DOOR_W / 2); lintel(dir, at, mid); s = mid + DOOR_W / 2; }
    }
  };
  const cell = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? -1 : grid[j][i]);
  for (let i = 0; i <= W; i++) line('x', i, H, X(i), Z, (j) => cell(i - 1, j) !== cell(i, j));
  for (let j = 0; j <= H; j++) line('z', j, W, Z(j), X, (i) => cell(i, j - 1) !== cell(i, j));

  // 4. 卡車車廂（三面牆＋車頂；尾端敞開）
  const K = TRUCK;
  box('truck', K.x0 - 0.12, K.x0, 0, 2.7, K.z0, K.z1); box('truck', K.x1, K.x1 + 0.12, 0, 2.7, K.z0, K.z1);
  box('truck', K.x0 - 0.12, K.x1 + 0.12, 0, 2.7, K.z0 - 0.12, K.z0); box('truck', K.x0 - 0.12, K.x1 + 0.12, 2.6, 2.7, K.z0, K.z1);
  box('truck', -1.6, 1.6, 0, 2.5, K.z0 - 2.4, K.z0 - 0.12);
  // 庭院圍牆
  box('fence', YARD.x0 - 0.2, YARD.x0, 0, 2.4, YARD.z0, 0); box('fence', YARD.x1, YARD.x1 + 0.2, 0, 2.4, YARD.z0, 0); box('fence', YARD.x0, YARD.x1, 0, 2.4, YARD.z0 - 0.2, YARD.z0);
  const bx0 = X(0), bx1 = X(W);
  if (bx0 > YARD.x0) box('fence', YARD.x0, bx0, 0, 2.4, 0, 0.2); if (bx1 < YARD.x1) box('fence', bx1, YARD.x1, 0, 2.4, 0, 0.2);

  // 5. 家具
  const props = [], spots = [];
  const nearDoor = (x, z, pad) => doors.some((d) => Math.hypot(d.x - x, d.z - z) < pad);
  const place = (k, x, z, rot, room) => {
    const P = PROPS[k], turn = rot % 2 === 1, w = turn ? P.d : P.w, d = turn ? P.w : P.d;
    const b = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
    if (nearDoor(x, z, 1.15 + Math.max(w, d) / 2)) return null;
    if (props.some((q) => b.x0 < q.bx1 + 0.05 && b.x1 > q.bx0 - 0.05 && b.z0 < q.bz1 + 0.05 && b.z1 > q.bz0 - 0.05)) return null;
    const p = { id: props.length, k, x, z, rot, room: room.id, bx0: b.x0, bx1: b.x1, bz0: b.z0, bz1: b.z1 };
    props.push(p); return p;
  };
  for (const m of rooms) {
    const set = SETS[m.name] || SETS.走廊, x0 = X(m.x), z0 = Z(m.y), x1 = X(m.x + m.w), z1 = Z(m.y + m.h);
    const slots = [];
    for (let i = 0; i < m.w; i++) for (const o of [-0.85, 0.85]) { const x = X(m.x + i) + C / 2 + o; slots.push([x, z0, 0], [x, z1, 2]); }
    for (let j = 0; j < m.h; j++) for (const o of [-0.85, 0.85]) { const z = Z(m.y + j) + C / 2 + o; slots.push([x0, z, 1], [x1, z, 3]); }
    r.shuffle(slots);
    let want = m.hall ? Math.ceil(Math.max(m.w, m.h) / 3) : Math.min(9, 2 + Math.round(m.w * m.h * 0.9)), q = 0;
    for (const [sx, sz, rot] of slots) {
      if (want <= 0) break;
      const k = set[q % set.length], off = PROPS[k].d / 2 + T + 0.03;
      const x = sx + (rot === 1 ? off : rot === 3 ? -off : 0), z = sz + (rot === 0 ? off : rot === 2 ? -off : 0);
      if (m.hall && PROPS[k].d > 0.55) { q++; continue; }
      if (place(k, x, z, rot, m)) { want--; q++; }
    }
    const ck = CENTER[m.name];
    if (ck && m.w >= 2 && m.h >= 2) {
      if (m.name === '教室') { for (let a = 0; a < m.w; a++) for (let b = 0; b < m.h; b++) if (r() < 0.8) place('desk', X(m.x + a) + C / 2, Z(m.y + b) + C / 2, 0, m); }
      else place(ck, (x0 + x1) / 2, (z0 + z1) / 2, r.int(2), m);
    }
  }
  const map = { loc, mod, seed, W, H, rooms, grid, doors, boxes, props, X, Z, bx0, bx1, bz1: Z(H), entry };
  for (const p of props) {
    const P = PROPS[p.k];
    p.box = box('prop', p.bx0, p.bx1, P.under || 0, P.h, p.bz0, p.bz1, { prop: p });
  }

  // 6. 尋路格。家具若把房間堵死，就拆掉那間房的家具
  buildNav(map);
  for (let tries = 0; tries < 4; tries++) {
    const bad = rooms.filter((m) => !roomOpen(map, m));
    if (!bad.length) break;
    const ids = new Set(bad.map((m) => m.id));
    for (const p of props) if (ids.has(p.room)) p.gone = true;
    map.props = map.props.filter((p) => !p.gone); map.boxes = map.boxes.filter((b) => !b.prop?.gone);
    buildNav(map);
  }

  // 家具圍出來的小死角一律當成不能走，免得怪物或貨物卡在裡面
  { const f = flood(map, entry.x, 1), g = map.nav.g; for (let k = 0; k < g.length; k++) if (f[k] < 0) g[k] = 1; map._f = null; }

  // 7. 離大門多遠（越深越值錢、怪物從深處出現）
  const far = flood(map, entry.x, 1); map.depth = rooms.map((m) => { const p = roomPoint(map, m); const v = p ? far[idx(map, p.x, p.z)] : -1; return v < 0 ? 0 : v * N; });
  const maxD = Math.max(...map.depth, 1);

  // 8. 放貨
  for (const p of map.props) { const P = PROPS[p.k]; const nf = P.top ? nearestFree(map, p.x, p.z) : -1, c = nf >= 0 && at(map, nf); if (c && Math.hypot(c.x - p.x, c.z - p.z) < 1.7) spots.push({ x: p.x, y: P.top, z: p.z, room: p.room, top: true, w: p.bx1 - p.bx0, d: p.bz1 - p.bz0 }); }
  for (const m of rooms) for (let n = 0; n < (m.hall ? 1 : 2); n++) { const p = roomPoint(map, m, r, true); if (p) spots.push({ x: p.x, y: 0, z: p.z, room: m.id }); }
  r.shuffle(spots); spots.sort((a, b) => (map.depth[b.room] / maxD + r() * 1.4) - (map.depth[a.room] / maxD + r() * 1.4));
  const pool = Object.keys(ITEMS).filter((k) => ITEMS[k].t.includes(loc.id));
  const target = loc.value * crew(players) * (mod === 'moon' ? 1.3 : 1) * (1 + 0.08 * (level - 1));
  let sum = 0, heavy = 0; const loot = [], heavyMax = loc.id === 'a' ? 1 : 2, count = {};
  while (sum < target && spots.length) {
    const s = spots.shift(); if (rooms[s.room].hall && r() < 0.5) continue;
    let k = null;
    for (let t = 0; t < 14 && !k; t++) {
      const c = r.pick(pool), it = ITEMS[c], big = it.m > 10;
      if ((count[c] || 0) >= 3) continue;
      if (big && (s.top || heavy >= heavyMax || (level === 1 && it.m > 30 && players < 2))) continue;
      if (s.top && (it.s[0] > s.w + 0.1 && it.s[0] > s.d + 0.1)) continue;
      if (s.top && s.y + it.s[1] > 2.6) continue;
      k = c;
    }
    if (!k) continue;
    const it = ITEMS[k];
    if (it.m > 10) { // 大件要找四周有空間的位置
      let p = null;
      for (let t = 0; t < 30 && !p; t++) { const c = roomPoint(map, rooms[s.room], r, true); if (c && [-0.55, 0, 0.55].every((a) => [-0.55, 0, 0.55].every((b) => walkable(map, c.x + a, c.z + b)))) p = c; }
      if (!p) continue;
      s.x = p.x; s.z = p.z; heavy++;
    }
    count[k] = (count[k] || 0) + 1;
    const v = Math.round(r.range(...it.v) * 0.7 * (mod === 'moon' ? 1.3 : 1) * (1 + 0.08 * (level - 1)) / 5) * 5;
    loot.push({ id: loot.length + 1, k, v, x: s.x, y: s.y + it.s[1] / 2 + 0.02, z: s.z, yaw: s.top ? (s.w >= s.d ? 0 : Math.PI / 2) : it.m > 10 ? r.int(4) * Math.PI / 2 : r() * 6.28, room: s.room }); sum += v;
  }
  map.loot = loot; map.lootValue = sum; map.freeSpots = spots.filter((s) => !s.top);

  // 9. 還亮著的燈
  map.lamps = [];
  for (const m of rooms) if (r() < (m.hall ? 0.55 : 0.3)) map.lamps.push({ x: X(m.x) + (m.w * C) / 2, z: Z(m.y) + (m.h * C) / 2, bad: r() < 0.5, ph: r() * 9 });
  return map;
}
/** 家具正面朝哪邊 */
export const frontOf = (p) => { const a = (p.rot * Math.PI) / 2; return { x: Math.round(Math.sin(a)), z: Math.round(Math.cos(a)), yaw: a + Math.PI }; };
export const canHide = (p) => p.k === 'cabinet' || p.k === 'locker';
/** 從櫃子出來時站的位置；前面被擋住就回傳 null（不能躲） */
export function hideExit(map, p) {
  const f = frontOf(p); for (const d of [0.75, 0.9, 1.1]) for (const s of [0, 0.3, -0.3]) { const x = p.x + f.x * d + f.z * s, z = p.z + f.z * d + f.x * s; if (walkable(map, x, z)) return { x, z }; } return null;
}
export const modOf = (map) => MODS[map.mod] || MODS.none;

export function roomAt(map, x, z) {
  const i = Math.floor((x - map.bx0) / C), j = Math.floor(z / C);
  return i < 0 || j < 0 || i >= map.W || j >= map.H ? null : map.rooms[map.grid[j][i]];
}

// ---------- 尋路 ----------
function buildNav(map) {
  const x0 = Math.min(map.bx0, YARD.x0) - 0.6, z0 = YARD.z0 - 0.6, w = Math.ceil((Math.max(map.bx1, YARD.x1) + 0.6 - x0) / N), h = Math.ceil((map.bz1 + 0.6 - z0) / N);
  const g = new Uint8Array(w * h).fill(1);
  map.nav = { x0, z0, w, h, g };
  const fill = (ax, bx, az, bz, v) => {
    const i0 = Math.max(0, Math.ceil((ax - x0) / N - 0.5)), i1 = Math.min(w - 1, Math.floor((bx - x0) / N - 0.5)), j0 = Math.max(0, Math.ceil((az - z0) / N - 0.5)), j1 = Math.min(h - 1, Math.floor((bz - z0) / N - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * w + i] = v;
  };
  fill(map.bx0, map.bx1, 0, map.bz1, 0); fill(YARD.x0, YARD.x1, YARD.z0, 0.3, 0);
  const pad = 0.34;
  for (const b of map.boxes) if (!b.lintel && b.y0 < 1.5) fill(b.x0 - pad, b.x1 + pad, b.z0 - pad, b.z1 + pad, 1);
  fill(TRUCK.x0 - 0.8, TRUCK.x1 + 0.8, TRUCK.z0 - 3, TRUCK.z1 + 1.6, 1);  // 怪物不進卡車
}
const idx = (map, x, z) => { const n = map.nav, i = Math.floor((x - n.x0) / N), j = Math.floor((z - n.z0) / N); return i < 0 || j < 0 || i >= n.w || j >= n.h ? -1 : j * n.w + i; };
const at = (map, k) => ({ x: map.nav.x0 + ((k % map.nav.w) + 0.5) * N, z: map.nav.z0 + (Math.floor(k / map.nav.w) + 0.5) * N });
export const walkable = (map, x, z) => { const k = idx(map, x, z); return k >= 0 && !map.nav.g[k]; };

function nearestFree(map, x, z, max = 8) {
  const n = map.nav, k = idx(map, x, z); if (k >= 0 && !n.g[k]) return k;
  const ci = Math.floor((x - n.x0) / N), cj = Math.floor((z - n.z0) / N); let best = -1, bd = 1e9;
  for (let j = -max; j <= max; j++) for (let i = -max; i <= max; i++) {
    const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= n.w || b >= n.h || n.g[b * n.w + a]) continue;
    const d = i * i + j * j; if (d < bd) { bd = d; best = b * n.w + a; }
  }
  return best;
}
function flood(map, x, z) {
  const n = map.nav, dist = new Int32Array(n.w * n.h).fill(-1), s = nearestFree(map, x, z); if (s < 0) return dist;
  const q = [s]; dist[s] = 0;
  for (let h = 0; h < q.length; h++) { const k = q[h]; for (const o of [1, -1, n.w, -n.w]) { const t = k + o; if (!n.g[t] && dist[t] < 0) { dist[t] = dist[k] + 1; q.push(t); } } }
  return dist;
}
function roomOpen(map, m) {
  map._f && map._fn === map.nav || (map._f = flood(map, map.entry.x, 1), map._fn = map.nav);
  let free = 0, ok = 0; const n = map.nav;
  for (let x = map.X(m.x) + 0.3; x < map.X(m.x + m.w); x += N) for (let z = map.Z(m.y) + 0.3; z < map.Z(m.y + m.h); z += N) { const k = idx(map, x, z); if (k >= 0 && !n.g[k]) { free++; if (map._f[k] >= 0) ok++; } }
  return ok > 12 && ok / free > 0.8;
}
export function roomPoint(map, m, r = null, edge = false) {
  const x0 = map.X(m.x), z0 = map.Z(m.y), w = m.w * C, h = m.h * C;
  map._f && map._fn === map.nav || (map._f = flood(map, map.entry.x, 1), map._fn = map.nav);
  for (let t = 0; t < 40; t++) {
    let fx = r ? r() : 0.5 + (t ? Math.sin(t * 2.4) * t * 0.012 : 0), fz = r ? r() : 0.5 + (t ? Math.cos(t * 2.4) * t * 0.012 : 0);
    if (edge && t < 25) { if (r() < 0.5) fx = fx < 0.5 ? fx * 0.3 : 1 - (1 - fx) * 0.3; else fz = fz < 0.5 ? fz * 0.3 : 1 - (1 - fz) * 0.3; }
    const x = x0 + fx * w, z = z0 + fz * h, k = idx(map, x, z);
    if (k >= 0 && !map.nav.g[k] && map._f[k] >= 0 && !(edge && map.doors.some((d) => Math.hypot(d.x - x, d.z - z) < 1.3))) return { x, z };
  }
  return null;
}
const clearLine = (map, a, b) => { // 兩點之間能不能直走
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.15);
  for (let i = 1; i < n; i++) if (!walkable(map, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
  return true;
};
/** A*，回傳平滑過的路徑點（不含起點）；走不到回傳 null */
export function findPath(map, x0, z0, x1, z1) {
  const n = map.nav, s = nearestFree(map, x0, z0), e = nearestFree(map, x1, z1); if (s < 0 || e < 0) return null;
  if (s === e) return [{ x: x1, z: z1 }];
  const size = n.w * n.h;
  if (!n.gs || n.gs.length !== size) { n.gs = new Float32Array(size); n.from = new Int32Array(size); n.mark = new Int32Array(size); n.tick = 0; }
  const tick = ++n.tick, { gs, from, mark, w } = n, ex = e % w, ez = Math.floor(e / w);
  const hk = [], hv = [];
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => { const top = hk[0], k = hk.pop(), v = hv.pop(), len = hk.length; if (len) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= len) break; if (c + 1 < len && hv[c + 1] < hv[c]) c++; if (hv[c] >= v) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; } return top; };
  const est = (k) => { const dx = Math.abs((k % w) - ex), dz = Math.abs(Math.floor(k / w) - ez); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  gs[s] = 0; mark[s] = tick; from[s] = -1; push(s, est(s));
  let found = false, it = 0; const closed = new Uint8Array(size);
  while (hk.length && it++ < 30000) {
    const k = pop(); if (closed[k]) continue; closed[k] = 1;
    if (k === e) { found = true; break; }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue; const t = k + dz * w + dx; if (n.g[t] || closed[t]) continue;
      if (dx && dz && (n.g[k + dx] || n.g[k + dz * w])) continue;
      const c = gs[k] + (dx && dz ? 1.414 : 1);
      if (mark[t] !== tick || c < gs[t]) { gs[t] = c; mark[t] = tick; from[t] = k; push(t, c + est(t)); }
    }
  }
  if (!found) return null;
  const raw = []; for (let k = e; k >= 0; k = from[k]) raw.push(at(map, k)); raw.reverse();
  const out = []; let a = { x: x0, z: z0 }, i = 0;
  while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 28); while (j > i + 1 && !clearLine(map, a, raw[j])) j--; out.push(raw[j]); a = raw[j]; i = j; }
  if (!out.length) out.push(raw[raw.length - 1]);
  return out;
}

// ---------- 射線與視線 ----------
export function rayBox(b, ox, oy, oz, dx, dy, dz, max) {
  let t0 = 0, t1 = max;
  for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.y1], [oz, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return -1; continue; }
    let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return -1;
  }
  return t0;
}
export const doorBox = (d) => (d.dir === 'x' ? { x0: d.x - 0.05, x1: d.x + 0.05, y0: 0, y1: DOOR_H, z0: d.z - DOOR_W / 2, z1: d.z + DOOR_W / 2 } : { x0: d.x - DOOR_W / 2, x1: d.x + DOOR_W / 2, y0: 0, y1: DOOR_H, z0: d.z - 0.05, z1: d.z + 0.05 });
/** closed(id) 回傳門是否關著 */
export function castMap(map, closed, ox, oy, oz, dx, dy, dz, max, skipProps = false) {
  let best = max, hit = null;
  for (const b of map.boxes) { if (skipProps && b.k === 'prop' && b.y1 < 1.6) continue; const t = rayBox(b, ox, oy, oz, dx, dy, dz, best); if (t >= 0 && t < best) { best = t; hit = b; } }
  for (const d of map.doors) if (d.leaf && closed(d.id)) { const t = rayBox(d.bb ||= doorBox(d), ox, oy, oz, dx, dy, dz, best); if (t >= 0 && t < best) { best = t; hit = { k: 'door', door: d }; } }
  return { t: best, hit };
}
export function los(map, closed, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < 0.01) return true;
  return !castMap(map, closed, a.x, a.y, a.z, dx / d, dy / d, dz / d, d).hit;
}

// ---------- 角色移動碰撞（每個人在自己的裝置上算，所以完全沒有延遲） ----------
export const BODY_R = 0.28;
export const headroom = (map, x, y, z, h) => { let c = WALL_H; if (z < 0) c = 50; for (const b of map.boxes) if (b.y0 >= y + 0.3 && b.y0 < y + h && x > b.x0 - BODY_R && x < b.x1 + BODY_R && z > b.z0 - BODY_R && z < b.z1 + BODY_R) c = Math.min(c, b.y0); return c - y; };
export function moveBody(map, closed, p, dt, h) {
  const R = BODY_R, solids = [];
  const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
  const scan = (b) => { if (b.x0 < nx + R + 0.2 && b.x1 > nx - R - 0.2 && b.z0 < nz + R + 0.2 && b.z1 > nz - R - 0.2) solids.push(b); };
  for (const b of map.boxes) scan(b);
  for (const d of map.doors) if (d.leaf && closed(d.id)) scan(d.bb ||= doorBox(d));
  p.x = nx; p.z = nz;
  for (let it = 0; it < 3; it++) for (const b of solids) {
    if (b.y1 <= p.y + 0.3 || b.y0 >= p.y + h) continue;
    const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; }
    else { const s = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0]; p.x += s[1] * (s[0] + R); p.z += s[2] * (s[0] + R); }
  }
  let floor = 0;
  for (const b of solids) if (b.y1 <= p.y + 0.31 && b.y1 > floor && p.x > b.x0 - R * 0.6 && p.x < b.x1 + R * 0.6 && p.z > b.z0 - R * 0.6 && p.z < b.z1 + R * 0.6) floor = b.y1;
  p.vy -= 16 * dt; p.y += p.vy * dt;
  const fell = p.vy; p.ground = false; p.land = 0;
  if (p.y <= floor || (p.wasGround && p.vy <= 0 && p.y - floor < 0.3 && p.y - floor >= 0)) { if (!p.wasGround && fell < -2) p.land = -fell; p.y = floor; p.vy = 0; p.ground = true; }
  const top = headroom(map, p.x, p.y, p.z, h + 0.02); if (top < h && p.vy > 0) p.vy = 0;
  p.wasGround = p.ground;
}
