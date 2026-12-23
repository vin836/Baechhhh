// 一個晚上的規則：貨物物理、怪物、受傷與復活。只在房主的裝置上執行。
// 玩家的移動由各自的裝置計算後回報（合作遊戲不需要防作弊，換來的是零延遲手感）。
// 這個檔案不碰畫面，所以能在 Node 裡直接跑測試。
import { ITEMS, MONS, LIFT, DRAWER, NIGHT_SECONDS, rng } from './data.js';
import { buildMap, inTruck, TRUCK, findPath, roomPoint, roomAt, los, walkable, doorBox, WALL_H, canHide, hideExit, frontOf } from './map.js';

export const DT = 1 / 60;
const G = 12, REACH = 3;
export const LAST_HOP = 20;                           // 全員倒下後，有幾秒可以自己蹦回卡車
const CART = 90, BOX = 100, BELL = 120, FIND = 60;                // 實體編號區段
const GRP = { fixed: 1, loot: 2, player: 4, cart: 8 };
const groups = (me, hit) => (me << 16) | hit;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const wrap = (a) => { while (a > Math.PI) a -= 6.28318531; while (a < -Math.PI) a += 6.28318531; return a; };
const rot = ({ x, y, z, w }, v) => { const a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };
const conj = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const lookDir = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
export const eyeH = (crouch) => (crouch ? 0.72 : 1.5);

export class Night {
  /** o: { loc, seed, mod, level(第幾期), nightNo(累計第幾晚), ups, players:[id] } */
  constructor(RAPIER, o) {
    this.R = RAPIER; this.o = o; this.ups = o.ups || {};
    this.map = buildMap(o.loc, o.seed, { players: o.players.length, mod: o.mod, level: o.level });
    this.r = rng(o.seed ^ 0x5bd1e995);
    this.t = 0; this.left = NIGHT_SECONDS; this.status = 'play'; this.leaving = -1; this.wiped = false;
    this.events = []; this.players = new Map(); this.ents = new Map(); this.mons = []; this.noises = []; this.nextBell = BELL; this.opened = new Set(); this.nextFind = FIND;
    this.solo = o.players.length === 1; this.broken = 0; this.startValue = this.map.lootValue; this.waves = [0.42, 0.7];
    this.open = this.map.doors.map((d) => !d.leaf || this.r() < 0.35);
    this.closed = (id) => !this.open[id];

    const w = (this.world = new RAPIER.World({ x: 0, y: -G, z: 0 })); w.timestep = DT;
    const fixed = (b, k = 0.6) => { const body = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)); return w.createCollider(RAPIER.ColliderDesc.cuboid((b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, (b.z1 - b.z0) / 2).setFriction(k).setCollisionGroups(groups(GRP.fixed, GRP.loot | GRP.cart)), body); };
    const m = this.map;
    fixed({ x0: -80, x1: 80, y0: -1, y1: 0, z0: -80, z1: 80 }, 0.7);
    fixed({ x0: m.bx0, x1: m.bx1, y0: WALL_H, y1: WALL_H + 1, z0: 0, z1: m.bz1 });
    for (const b of m.boxes) fixed(b.k === 'prop' && b.y0 > 0 ? { ...b, y0: b.y1 - 0.08 } : b);
    this.doorCols = m.doors.map((d) => { if (!d.leaf) return null; const c = fixed(doorBox(d)); c.setEnabled(!this.open[d.id]); return c; });

    for (const l of m.loot) this.addLoot(l);
    this.addCart();
    for (const id of o.players) this.addPlayer(id);
    this.spawnMonsters();
  }
  free() { this.world.free(); }
  emit(type, d = {}) { this.events.push({ type, ...d }); }
  takeEvents() { const e = this.events; this.events = []; return e; }

  // ---------- 實體 ----------
  body(e, desc, colliders, mass) {
    e.body = this.world.createRigidBody(desc);
    e.cols = colliders.map((c) => this.world.createCollider(c, e.body));
    e.m = mass; e.pv = { x: 0, y: 0, z: 0 }; this.ents.set(e.id, e); return e;
  }
  addLoot(l) {
    const it = ITEMS[l.k], [a, b, c] = it.s, rr = Math.min(0.03, a / 8, c / 8);
    this.body({ id: l.id, k: l.k, val: l.v, v0: l.v, fresh: true, grace: 1, holders: 0, half: [a / 2, b / 2, c / 2], heavy: it.m > 10 },
      this.R.RigidBodyDesc.dynamic().setTranslation(l.x, l.y, l.z).setRotation({ x: 0, y: Math.sin(l.yaw / 2), z: 0, w: Math.cos(l.yaw / 2) }).setCcdEnabled(true).setAngularDamping(1.2).setLinearDamping(0.1),
      [this.R.ColliderDesc.roundCuboid(a / 2 - rr, b / 2 - rr, c / 2 - rr, rr).setMass(it.m).setFriction(0.75).setRestitution(0.05).setCollisionGroups(groups(GRP.loot, 15))], it.m);
  }
  addCart() {
    const F = this.R.ColliderDesc, g = groups(GRP.cart, GRP.fixed | GRP.loot | GRP.cart), part = (x, y, z, a, b, c, m) => F.cuboid(a / 2, b / 2, c / 2).setTranslation(x, y, z).setMass(m).setFriction(0.9).setCollisionGroups(g);
    const skid = part(0, 0.09, 0, 0.7, 0.16, 1.15, 10).setFriction(0).setFrictionCombineRule(this.R.CoefficientCombineRule.Min);
    this.body({ id: CART, k: 'cart', val: 0, holders: 0, half: [0.4, 0.4, 0.65] },
      this.R.RigidBodyDesc.dynamic().setTranslation(0.9, 0.05, TRUCK.z1 - 1.2).enabledRotations(false, true, false).setLinearDamping(1.5).setAngularDamping(4).setCcdEnabled(true),
      [skid, part(0, 0.22, 0, 0.78, 0.06, 1.25, 4), part(-0.38, 0.48, 0, 0.04, 0.5, 1.25, 2), part(0.38, 0.48, 0, 0.04, 0.5, 1.25, 2), part(0, 0.48, -0.61, 0.78, 0.5, 0.04, 2), part(0, 0.48, 0.61, 0.78, 0.5, 0.04, 2)], 22);
  }
  remove(e) { for (const p of this.players.values()) if (p.hold?.id === e.id) p.hold = null; this.world.removeRigidBody(e.body); this.ents.delete(e.id); this.emit('rm', { id: e.id }); }

  // ---------- 玩家 ----------
  maxHp() { return 100 + 20 * (this.ups.hp || 0); }
  /** back：同一個人這晚離開前的狀態，免得重新整理就能免費復活 */
  addPlayer(id, want = this.o.slots?.[id], back = null) {
    if (this.players.has(id)) return;
    const used = new Set([...this.players.values()].map((p) => p.slot)), slot = want ?? [0, 1, 2, 3].find((s) => !used.has(s)) ?? 0;
    const p = { id, slot, x: -1.1 + (slot % 2) * 1.1, y: 0, z: TRUCK.z0 + 2.2 + (slot >> 1) * 1.3, yaw: Math.PI, pitch: 0, crouch: false, run: false, light: true, moving: false, hp: this.maxHp(), dead: false, hide: -1, hold: null, v: 0, safe: 1, stepT: 0, tp: 1, stats: { value: 0, broken: 0, noise: 0, deaths: 0, dist: 0, saves: 0 } };
    p.body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, 0.85, p.z));
    p.col = this.world.createCollider(this.R.ColliderDesc.capsule(0.5, 0.26).setFriction(0.2).setCollisionGroups(groups(GRP.player, GRP.loot)), p.body);
    this.players.set(id, p); this.solo = this.players.size === 1;
    this.emit('spawn', { id, x: p.x, y: 0, z: p.z, yaw: p.yaw });
    if (back) { p.stats = back.stats; p.hp = Math.max(1, back.hp); if (back.dead) { [p.x, , p.z] = back.pos; p.stats.deaths--; this.kill(p, ''); } }
  }
  removePlayer(id) {
    const p = this.players.get(id); if (!p) return null; if (p.hold) this.drop(p);
    const b = this.ents.get(BOX + p.slot), back = { hp: p.hp, dead: p.dead, stats: p.stats, pos: b ? this.pos(b) : [p.x, 0, p.z] }; if (b) this.remove(b);
    this.world.removeRigidBody(p.body); this.players.delete(id); this.solo = this.players.size === 1; return back;
  }

  /** 玩家回報自己的位置與視角 */
  setState(id, m) {
    const p = this.players.get(id); if (!p) return;
    p.v = clamp(m.v | 0, 0, 9);
    if (p.dead || m.tp !== p.tp) return;                 // tp：剛被傳送，忽略舊位置
    if (p.hide >= 0) { p.yaw = m.w; p.pitch = clamp(m.p, -1.5, 1.5); return; }
    p.stats.dist += Math.min(1, Math.hypot(m.x - p.x, m.z - p.z));
    p.x = m.x; p.y = clamp(m.y, 0, 6); p.z = m.z; p.yaw = m.w; p.pitch = clamp(m.p, -1.5, 1.5);
    p.crouch = !!(m.f & 1); p.run = !!(m.f & 2); p.light = !!(m.f & 4); p.moving = !!(m.f & 8);
    if (Number.isFinite(m.d)) p.dist = clamp(m.d, 1, 2.6);
  }
  eye(p) { return { x: p.x, y: p.y + eyeH(p.crouch), z: p.z }; }

  action(id, m) {
    const p = this.players.get(id); if (!p || this.status !== 'play') return;
    if (p.dead) {
      const b = this.ents.get(BOX + p.slot);             // 變成紙箱後還能跳
      if (m.a === 'hop' && b && !b.holders && Number.isFinite(m.w) && this.t - (p.hopT || -9) > 0.7) { p.hopT = this.t; const [dx, , dz] = lookDir(m.w, 0); b.body.applyImpulse({ x: dx * 2.6 * b.m, y: 4 * b.m, z: dz * 2.6 * b.m }, true); this.emit('hop', { p: this.pos(b) }); }
      return;
    }
    if (p.hide >= 0) { if (m.a === 'out') this.unhide(p); else if (m.a === 'med') this.useMed(p, 0); return; }
    switch (m.a) {
      case 'hide': this.hideIn(p, m.id); break;
      case 'drawer': this.openDrawer(p, m.id); break;
      case 'grab': this.grab(p, m.id); break;
      case 'drop': this.drop(p); break;
      case 'throw': this.drop(p, true); break;
      case 'door': this.toggleDoor(p, m.id); break;
      case 'lever': this.lever(p); break;
      case 'land': if (Number.isFinite(m.s)) this.noise(p.x, p.z, clamp((m.s || 0) * 1.1, 3, 11) * this.hush(), p.id); if (m.s > 9) this.hurt(p, Math.round((m.s - 9) * 8), 'fall'); break;
      case 'bell': this.throwBell(p); break;
      case 'pan': this.swingPan(p); break;
      case 'med': this.useMed(p, m.on); break;
    }
  }
  pos(e) { const t = e.body.translation(); return [r2(t.x), r2(t.y), r2(t.z)]; }
  hush() { return 0.8 ** (this.ups.hush || 0) * (this.o.mod === 'quiet' ? 1.5 : 1); }

  grab(p, id) {
    if (p.hold) return;
    const fake = this.mons.find((q) => q.id === id && q.k === 'fake');
    if (fake) { if (Math.hypot(fake.x - p.x, fake.z - p.z) < REACH + 0.5 && fake.st === 0) { fake.st = 1; fake.tm = 0.7; fake.victim = p.id; this.emit('fake', { id: p.id, p: [fake.x, fake.y, fake.z] }); } return; }
    const e = this.ents.get(id); if (!e || e.k === 'bell') return;
    const c = e.body.translation(), eye = this.eye(p); if (Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) > REACH + Math.max(...e.half) + 0.4) return;
    for (const q of this.mons) if (q.k === 'rat' && q.loot === e.id) { q.loot = 0; this.scareRat(q); }
    let a = [0, 0, 0];
    if (e.heavy) { // 重物記住抓的位置，兩個人各抓一邊才平衡
      const l = rot(conj(e.body.rotation()), [eye.x - c.x, 0, eye.z - c.z]); a = [clamp(l[0], -e.half[0], e.half[0]) * 0.85, 0, clamp(l[2], -e.half[2], e.half[2]) * 0.85];
    }
    const q = e.body.rotation();
    p.hold = { id, a, dyaw: wrap(2 * Math.atan2(q.y, q.w) - p.yaw) }; e.holders++;
    if (e.k !== 'cart') for (const k of e.cols) k.setCollisionGroups(groups(GRP.loot, 15 & ~GRP.player));
    if (e.fresh) { e.fresh = false; e.grace = 1.2; }
    e.last = p.id; e.body.wakeUp(); this.emit('grab', { id: p.id, e: id });
  }
  drop(p, toss) {
    const h = p.hold; if (!h) return; p.hold = null;
    const e = this.ents.get(h.id); if (!e) return; e.holders = Math.max(0, e.holders - 1);
    if (!e.holders && e.k !== 'cart') e.free = 0.35;       // 稍等一下再和玩家碰撞，才不會彈飛
    if (toss && e.k !== 'cart' && !e.holders) {
      const d = lookDir(p.yaw, p.pitch + 0.15), s = Math.min(7, 60 / e.m + 1.5); e.body.setLinvel({ x: d[0] * s, y: d[1] * s + 1, z: d[2] * s }, true); e.grace = 0; this.emit('throw', { id: p.id });
    } else { if (e.grace < 0.3) e.grace = 0.3; this.emit('drop', { id: p.id }); }
  }
  toggleDoor(p, id) {
    const d = this.map.doors[id]; if (!d?.leaf || Math.hypot(d.x - p.x, d.z - p.z) > REACH) return;
    if (this.open[id]) { // 門口有東西就關不起來
      const near = (x, z, r) => Math.abs(x - d.x) < (d.dir === 'x' ? r : 0.8) && Math.abs(z - d.z) < (d.dir === 'x' ? 0.8 : r);
      if ([...this.players.values()].some((q) => !q.dead && near(q.x, q.z, 0.33)) || this.mons.some((q) => q.k !== 'ghost' && near(q.x, q.z, 0.4)) || [...this.ents.values()].some((e) => { const c = e.body.translation(); return c.y < 2 && near(c.x, c.z, 0.1 + Math.max(e.half[0], e.half[2])); })) { this.emit('stuck', { id: p.id }); return; }
    }
    this.setDoor(id, !this.open[id]); this.noise(d.x, d.z, 5 * this.hush(), p.id);
  }
  setDoor(id, open) { this.open[id] = open; this.doorCols[id].setEnabled(!open); const d = this.map.doors[id]; this.emit('door', { i: id, o: open ? 1 : 0, p: [d.x, 1.2, d.z] }); }
  lever(p) {
    if (!inTruck(p.x, p.z, 0.3)) return;
    if (this.leaving < 0) { this.leaving = 10; this.emit('leaving', { id: p.id }); } else if (this.left > 10) { this.leaving = -1; this.emit('stay', { id: p.id }); }
  }

  // ---------- 櫃子與抽屜 ----------
  hideIn(p, id) {
    const c = this.map.props.find((q) => q.id === id); if (!c || !canHide(c) || Math.hypot(c.x - p.x, c.z - p.z) > REACH) return; const out = hideExit(this.map, c); if (!out) return;
    if ([...this.players.values()].some((q) => q.hide === id)) { this.emit('full', { id: p.id }); return; }
    if (p.hold) this.drop(p);
    // 眼睜睜看著你躲進去的怪，會過來把你拖出來
    for (const q of this.mons) if (!q.stun || q.stun <= 0) { const d = Math.hypot(q.x - p.x, q.z - p.z); if ((q.k === 'guard' && q.st === 1 && q.tar === p.id && q.lost < 0.6) || (q.k === 'fake' && q.st === 2 && d < 5) || (q.k === 'dummy' && q.st === 1 && d < 4)) { q.knows = p.id; q.kt = 8; q.path = null; } }
    Object.assign(p, { hide: id, out, x: c.x, y: 0, z: c.z, crouch: false, run: false, moving: false, light: false }); this.noise(c.x, c.z, 3 * this.hush(), p.id); this.emit('hide', { id: p.id, i: id, p: [c.x, 1.2, c.z] });
  }
  unhide(p) { if (p.hide < 0) return; const o = p.out; Object.assign(p, { hide: -1, x: o.x, y: 0, z: o.z, tp: p.tp + 1 }); this.noise(o.x, o.z, 3 * this.hush(), p.id); this.emit('out', { id: p.id, x: r2(o.x), z: r2(o.z), tp: p.tp }); }
  /** 怪物知道你躲在哪：走過去、拖出來。回傳 true 表示這一步已經處理 */
  dragOut(q) {
    const p = this.players.get(q.knows); if (!p || p.dead || p.hide < 0 || (q.kt -= DT) <= 0) { q.knows = null; return false; }
    if (Math.hypot(p.out.x - q.x, p.out.z - q.z) < 0.7) { q.knows = null; this.unhide(p); this.strike(q, p, 25, 2.4); return true; }
    this.go(q, p.out.x, p.out.z, 4, 0.8); return true;
  }
  openDrawer(p, id) {
    const c = this.map.props.find((q) => q.id === id); if (!c || c.k !== 'low' || this.opened.has(id) || Math.hypot(c.x - p.x, c.z - p.z) > REACH) return; this.opened.add(id);
    let k = this.r(), got = 'none'; for (const [n, w] of DRAWER) { if (k < w) { got = n; break; } k -= w; } const f = frontOf(c), x = c.x + f.x * 0.55, z = c.z + f.z * 0.55; this.noise(x, z, (got === 'bug' ? 11 : 3.5) * this.hush(), p.id);
    if (ITEMS[got]) { const it = ITEMS[got], v = Math.round(((it.v[0] + this.r() * (it.v[1] - it.v[0])) * 0.7 * (this.o.mod === 'moon' ? 1.3 : 1)) / 5) * 5, e = this.nextFind++; if (e < CART) { this.addLoot({ id: e, k: got, v, x, y: 0.85, z, yaw: f.yaw }); this.ents.get(e).fresh = false; this.startValue += v; this.emit('ent', { id: e, k: got }); } else got = 'none'; }
    this.emit('drawer', { id: p.id, i: id, got, p: [r2(x), 0.6, r2(z)] });
  }

  // ---------- 道具 ----------
  throwBell(p) {
    const d = lookDir(p.yaw, p.pitch + 0.2), e = this.eye(p), id = this.nextBell++;
    this.body({ id, k: 'bell', val: 0, half: [0.12, 0.12, 0.12], life: 9, holders: 0 }, this.R.RigidBodyDesc.dynamic().setTranslation(e.x + d[0] * 0.5, e.y, e.z + d[2] * 0.5).setLinvel(d[0] * 9, d[1] * 9 + 1, d[2] * 9).setCcdEnabled(true).setAngularDamping(2),
      [this.R.ColliderDesc.ball(0.13).setMass(0.5).setFriction(0.9).setRestitution(0.3).setCollisionGroups(groups(GRP.loot, GRP.fixed | GRP.loot))], 0.5);
    this.emit('ent', { id, k: 'bell' }); this.emit('throw', { id: p.id });
  }
  swingPan(p) {
    const d = lookDir(p.yaw, 0); let hit = false;
    for (const q of this.mons) {
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz); if (l > 2.4 || (l > 0.5 && (dx * d[0] + dz * d[2]) / l < 0.5) || q.k === 'ghost') continue;
      q.stun = 5; hit = true; if (q.k === 'rat') this.dropRat(q); if (q.k === 'guard') { q.st = 0; q.sus = 0; }
    }
    this.emit(hit ? 'bonk' : 'swing', { id: p.id, p: [p.x, 1.4, p.z] }); if (hit) this.noise(p.x, p.z, 9, p.id);
  }
  useMed(p, on) {
    const slot = on - BOX, o = slot >= 0 && slot < 4 && [...this.players.values()].find((q) => q.slot === slot && q.dead);
    if (o) { const b = this.ents.get(on), c = b?.body.translation(); if (c && Math.hypot(c.x - p.x, c.z - p.z) < REACH + 1) { this.revive(o, 50); p.stats.saves++; return; } }
    p.hp = Math.min(this.maxHp(), p.hp + 50); this.emit('heal', { id: p.id });
  }

  // ---------- 受傷、變成紙箱、復活 ----------
  hurt(p, dmg, by, kx = 0, kz = 0) {
    if (p.dead || p.safe > 0 || this.status !== 'play') return;
    if (this.solo && by !== 'fall') dmg *= 0.75;
    dmg = Math.max(1, Math.round(dmg)); p.hp -= dmg; p.safe = 0.5;
    this.emit('hurt', { id: p.id, d: dmg, by, kx: r2(kx), kz: r2(kz) });
    if (by !== 'fall' && p.hold && this.ents.get(p.hold.id)?.k !== 'cart') this.drop(p);
    if (p.hp <= 0) this.kill(p, by);
  }
  kill(p, by) {
    if (p.dead) return; if (p.hold) this.drop(p);
    p.hp = 0; p.dead = true; p.hide = -1; p.stats.deaths++; p.v = 0; p.light = false; p.col.setEnabled(false);
    const id = BOX + p.slot;
    this.body({ id, k: 'box', who: p.id, val: 0, holders: 0, half: [0.22, 0.2, 0.22], home: 0 }, this.R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 1.2, p.z).setLinvel((this.r() - 0.5) * 3, 3, (this.r() - 0.5) * 3).setAngvel({ x: 4, y: 3, z: 2 }).setCcdEnabled(true).setAngularDamping(1.5),
      [this.R.ColliderDesc.cuboid(0.22, 0.2, 0.22).setMass(3).setFriction(0.8).setCollisionGroups(groups(GRP.loot, 15))], 3);
    this.emit('ent', { id, k: 'box', who: p.id }); this.emit('dead', { id: p.id, by });
  }
  revive(p, hp) {
    const b = this.ents.get(BOX + p.slot), c = b ? b.body.translation() : { x: 0, z: -10 }; if (b) this.remove(b);
    let x = c.x, z = c.z; if (!inTruck(x, z) && !walkable(this.map, x, z)) { const f = findPath(this.map, x, z, x, z); if (f) { x = f[0].x; z = f[0].z; } }
    Object.assign(p, { dead: false, hp, x, y: 0, z, safe: 2, tp: p.tp + 1, crouch: false }); p.col.setEnabled(true);
    this.emit('revive', { id: p.id, x: r2(x), y: 0, z: r2(z), tp: p.tp });
  }

  /** 發出聲音。r 是平地上能被聽到的距離 */
  noise(x, z, r, who, kind) {
    if (r <= 0.5) return; this.noises.push({ x, z, r, kind }); const p = this.players.get(who); if (p) p.stats.noise += r / 10;
  }

  // ---------- 每一步 ----------
  step() {
    if (this.status !== 'play') return;
    this.t += DT; this.left -= DT;
    for (const p of this.players.values()) this.stepPlayer(p);
    for (const e of this.ents.values()) this.stepEnt(e);
    this.world.step();
    this.afterPhysics();
    this.tick = (this.tick || 0) + 1;
    for (const q of this.mons) this.stepMon(q);
    this.noises.length = 0;
    this.stepClock();
  }

  stepPlayer(p) {
    p.safe -= DT;
    if (p.dead) return;
    if (p.hp < this.maxHp() && inTruck(p.x, p.z) && this.tick % 12 === 0) p.hp = Math.min(this.maxHp(), p.hp + 1); // 在卡車裡休息會慢慢回血
    const at = { x: p.x, y: p.y + (p.crouch ? 0.5 : 0.8), z: p.z }, b = p.body.translation(); // 復活等瞬間移動要直接放過去，否則會被當成高速撞擊，把車上的貨撞飛
    if (Math.hypot(at.x - b.x, at.z - b.z) > 0.6) p.body.setTranslation(at, true); p.body.setNextKinematicTranslation(at);
    p.stepT -= DT;
    if (p.moving && !p.crouch && p.y < 3 && p.stepT <= 0) { p.stepT = p.run ? 0.3 : 0.5; this.noise(p.x, p.z, (p.run ? 13 : 5.5) * this.hush(), p.id, 'step'); }
    if (p.v > 2 && this.tick % 12 === p.slot) this.noise(p.x, p.z, (3 + p.v * 1.4) * (this.o.mod === 'quiet' ? 1.4 : 1), p.id, 'voice');
    if (p.hold) this.stepHold(p);
  }
  stepHold(p) {
    const h = p.hold, e = this.ents.get(h.id); if (!e) { p.hold = null; return; }
    const b = e.body, c = b.translation(), v = b.linvel(), n = Math.max(1, e.holders);
    if (e.k === 'cart') {
      const d = lookDir(p.yaw, 0), tx = p.x + d[0] * 1.35, tz = p.z + d[2] * 1.35, ex = tx - c.x, ez = tz - c.z, l = Math.hypot(ex, ez);
      if (l > 1.9 || Math.abs(c.y - p.y) > 1) { this.drop(p); this.emit('slip', { id: p.id }); return; }
      const s = Math.min(6, l * 11) / (l || 1); b.setLinvel({ x: ex * s, y: Math.min(v.y, 0.5), z: ez * s }, true);
      b.setAngvel({ x: 0, y: clamp(wrap(p.yaw - 2 * Math.atan2(b.rotation().y, b.rotation().w)) * 9, -5, 5), z: 0 }, true); return;
    }
    const eye = this.eye(p), dir = lookDir(p.yaw, p.pitch), q = b.rotation(), r = rot(q, h.a), av = b.angvel();
    const A = [c.x + r[0], c.y + r[1], c.z + r[2]], vA = [v.x + av.y * r[2] - av.z * r[1], v.y + av.z * r[0] - av.x * r[2], v.z + av.x * r[1] - av.y * r[0]];
    const D = clamp(p.dist || 1.6, 1, 2.4) + (e.heavy ? 0.1 : 0), T = [eye.x + dir[0] * D, Math.max(p.y + e.half[1] + 0.12, eye.y + dir[1] * D - 0.15), eye.z + dir[2] * D];
    if (Math.hypot(T[0] - A[0], T[1] - A[1], T[2] - A[2]) > ((h.t = (h.t || 0) + DT) < 1 ? 4 : e.heavy ? 2.6 : 2)) { this.drop(p); this.emit('slip', { id: p.id }); return; }
    const lift = LIFT * (1 + 0.3 * (this.ups.lift || 0)) * (this.solo ? 1.7 : 1), k = e.heavy ? 70 : 140, cc = e.heavy ? 13 : 20, share = e.m / n;
    let fx = share * clamp(k * (T[0] - A[0]) - cc * vA[0], -55, 55), fz = share * clamp(k * (T[2] - A[2]) - cc * vA[2], -55, 55);
    const fl = Math.hypot(fx, fz), max = lift * 1.4; if (fl > max) { fx *= max / fl; fz *= max / fl; }
    const fy = clamp(share * (G + clamp(k * (T[1] - A[1]) - cc * vA[1], -30, 55)), 0, lift);
    const I = { x: fx * DT, y: fy * DT, z: fz * DT };
    if (e.heavy) { b.applyImpulseAtPoint(I, { x: A[0], y: A[1], z: A[2] }, true); b.setAngvel({ x: av.x * 0.9, y: av.y * 0.93, z: av.z * 0.9 }, true); if (n === 1) this.upright(b, 7); } else {
      b.applyImpulse(I, true); this.upright(b, 14, wrap(p.yaw + h.dyaw - 2 * Math.atan2(q.y, q.w)));
    }
  }
  // 把物品慢慢扶正；yaw 有值時也跟著玩家轉向
  upright(b, k, yaw = null) {
    const u = rot(b.rotation(), [0, 1, 0]), av = b.angvel(), s = u[1] < 0 ? -1 : 1;
    b.setAngvel({ x: av.x * 0.75 - u[2] * s * k * 0.3, y: yaw === null ? av.y * 0.9 : clamp(yaw * 8, -6, 6), z: av.z * 0.75 + u[0] * s * k * 0.3 }, true);
  }
  stepEnt(e) {
    if (e.grace > 0) e.grace -= DT;
    if (e.free > 0 && (e.free -= DT) <= 0 && !e.holders) for (const k of e.cols) k.setCollisionGroups(groups(GRP.loot, 15));
    if (e.k === 'bell') {
      e.life -= DT; const c = e.body.translation(), n = Math.floor(e.life / 0.6); if (n !== e.beat) { e.beat = n; this.noise(c.x, c.z, 24, null, 'bell'); this.emit('ring', { p: this.pos(e) }); }
      if (e.life <= 0) this.remove(e);
    }
    const tr = ITEMS[e.k]?.trait;
    if (tr && e.holders) { e.tr = (e.tr ?? 4) - DT; if (e.tr <= 0) { e.tr = tr === 'cry' ? 6 + this.r() * 7 : 4 + this.r() * 3; const c = e.body.translation(); this.noise(c.x, c.z, tr === 'cry' ? 13 : 9, e.last); this.emit(tr, { p: this.pos(e) }); } }
  }

  afterPhysics() {
    const cart = this.ents.get(CART), cc = cart.body.translation(), cq = conj(cart.body.rotation()); let total = 0;
    for (const e of this.ents.values()) {
      const c = e.body.translation(), v = e.body.linvel();
      if (c.y < -3 || !Number.isFinite(c.x)) { e.body.setTranslation({ x: 0, y: 1, z: -6 }, true); e.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      const it = ITEMS[e.k];
      if (it) {
        const l = rot(cq, [c.x - cc.x, c.y - cc.y, c.z - cc.z]); e.inCart = Math.abs(l[0]) < 0.42 && Math.abs(l[2]) < 0.66 && l[1] > 0.1 && l[1] < 1.6;
        e.home = inTruck(c.x, c.z);
        const dv = Math.hypot(v.x - e.pv.x, v.y - e.pv.y + (e.holders ? 0 : G * DT), v.z - e.pv.z);
        if (dv > 2.7 && e.grace <= 0) { this.impact(e, dv, c); if (e.gone) continue; }
        if (e.home) total += e.val;
      } else if (e.k === 'box') {
        const dvb = Math.hypot(v.x - e.pv.x, v.y - e.pv.y, v.z - e.pv.z); if (dvb > 2.5 && this.t - (e.ht || -1) > 0.3) { e.ht = this.t; this.emit('thud', { p: this.pos(e), s: r2(dvb) }); this.noise(c.x, c.z, 5, null); }
        e.home = inTruck(c.x, c.z) ? e.home + DT : 0;
        if (e.home > 2.5) { const p = this.players.get(e.who); if (p) { const by = this.players.get(e.last); if (by) by.stats.saves++; this.revive(p, 40); } }
      }
      e.pv.x = v.x; e.pv.y = v.y; e.pv.z = v.z;
    }
    this.total = total;
  }
  impact(e, dv, c) {
    if (this.t - (e.ht || -1) < 0.22) return; e.ht = this.t;
    const it = ITEMS[e.k]; this.noise(c.x, c.z, clamp(4 + dv * 1.6 + e.m * 0.12, 5, 18) * (it.f ? 1 : 0.4), e.last);
    if (e.home) { this.emit('thud', { p: this.pos(e), s: r2(dv) }); return; }
    const loss = Math.min(1, (dv - 1.8) * 0.045 * it.f * (e.inCart ? 0.25 : 1)); let amt = Math.round((e.v0 * loss) / 5) * 5;
    if (amt < 5) { this.emit('thud', { p: this.pos(e), s: r2(dv) }); return; }
    amt = Math.min(amt, e.val); e.val -= amt; this.broken += amt; const p = this.players.get(e.last); if (p) p.stats.broken += amt;
    if (e.val < e.v0 * 0.12) { e.val = 0; e.gone = true; this.emit('smash', { p: this.pos(e), n: it.n, v: e.v0, k: e.k }); this.noise(c.x, c.z, 18, e.last); this.remove(e); } else this.emit('hit', { p: this.pos(e), v: amt, k: e.k, s: r2(dv) });
  }

  // ---------- 怪物 ----------
  spawnMonsters() {
    const { nightNo, mod } = this.o, base = { a: 1.5, b: 2.5, c: 3.5 }[this.o.loc] || 1.5;
    let budget = base + Math.min(3, 0.18 * (nightNo - 1)) + (mod === 'moon' ? 1 : 0) - (this.solo && nightNo > 1 ? 0.5 : 0);
    if (nightNo === 1) this.addMon('guard'), (budget -= 1);
    for (let t = 0; t < 30 && budget >= 0.5; t++) { const k = this.pickMon(budget); if (!k) break; this.addMon(k); budget -= MONS[k].cost; }
  }
  pickMon(budget) {
    const ok = Object.keys(MONS).filter((k) => MONS[k].from <= this.o.nightNo && MONS[k].cost <= budget && this.mons.filter((q) => q.k === k).length < MONS[k].max && !(this.solo && this.mons.length > 5));
    return ok.length ? this.r.pick(ok) : null;
  }
  addMon(k) {
    const m = this.map, rooms = m.rooms.filter((q) => m.depth[q.id] > Math.max(13, Math.max(...m.depth) * 0.5) && !q.hall); let pt = null;
    for (let t = 0; t < 40 && !pt; t++) {
      const room = rooms.length ? this.r.pick(rooms) : this.r.pick(m.rooms), c = roomPoint(m, room, this.r, k === 'fake'); if (!c) continue;
      if ([...this.players.values()].some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 14)) continue; pt = c;
    }
    if (!pt) return;
    const id = 200 + (this.monN = (this.monN || 0) + 1);
    const q = { id, k, x: pt.x, y: 0, z: pt.z, yaw: this.r() * 6.28, st: 0, tm: 1, wait: k === 'rat' ? 25 : 0, sus: 0, path: null, pi: 0, rep: 0, cd: 0, stun: 0, loot: 0, home: { x: pt.x, z: pt.z }, door: 0, spd: 0 };
    this.mons.push(q); this.emit('mon', { id, k });
  }
  // 規則很單純：跑出大門就安全，怪物不出建築物
  alive() { return [...this.players.values()].filter((p) => !p.dead && p.hide < 0 && p.z > -0.6); }

  // 沿路徑走向目標；關著的門要花時間打開
  go(q, x, z, speed, openT = 1) {
    q.rep -= DT;
    if (!q.path || q.rep <= 0 || Math.hypot(q.gx - x, q.gz - z) > 1.2) {
      if (q.path && q.rep > 0 && this.t - (q.pt || 0) < 0.25) { /* 別太常重算 */ } else { q.path = findPath(this.map, q.x, q.z, x, z); q.pi = 0; q.gx = x; q.gz = z; q.rep = 1.2 + this.r() * 0.4; q.pt = this.t; }
    }
    if (!q.path) { q.spd = 0; return false; }
    const w = q.path[q.pi]; if (!w) { q.spd = 0; return true; }
    const dx = w.x - q.x, dz = w.z - q.z, l = Math.hypot(dx, dz);
    if (l < 0.12) { q.pi++; return q.pi >= q.path.length; }
    for (const d of this.map.doors) if (d.leaf && !this.open[d.id] && Math.hypot(d.x - q.x, d.z - q.z) < 0.95 && (d.x - q.x) * dx + (d.z - q.z) * dz > -0.05) {
      if (q.k === 'fake' || q.k === 'rat') { /* 從門縫鑽過去 */ break; }
      q.door += DT; q.spd = 0; q.yaw = Math.atan2(-(d.x - q.x), -(d.z - q.z)); if (q.door > openT) { q.door = 0; this.setDoor(d.id, true); this.noise(d.x, d.z, 6, null, 'mon'); } return false;
    }
    q.door = 0; const s = Math.min(speed * DT, l); q.x += (dx / l) * s; q.z += (dz / l) * s; q.spd = speed;
    q.yaw += clamp(wrap(Math.atan2(-dx, -dz) - q.yaw), -7 * DT, 7 * DT); return false;
  }
  wander(q, speed, openT) {
    if (!q.goal) { const p = roomPoint(this.map, this.r.pick(this.map.rooms), this.r); if (!p) return; q.goal = p; q.path = null; }
    if (q.wait > 0) { q.wait -= DT; q.spd = 0; q.yaw += Math.sin(this.t * 1.3 + q.id) * 0.9 * DT; return; }
    if (this.go(q, q.goal.x, q.goal.z, speed, openT) || !q.path) { q.goal = null; q.wait = 1.5 + this.r() * 2.5; }
  }
  /** 這隻怪聽到最大聲的東西 */
  hear(q, scale = 1) {
    let best = null, bs = 0;
    for (const n of this.noises) { if (n.kind === 'mon' || n.z < -0.6) continue; const d = Math.hypot(n.x - q.x, n.z - q.z); let r = n.r * scale; if (d < r && d > 3 && !los(this.map, this.closed, { x: q.x, y: 1.4, z: q.z }, { x: n.x, y: 1.4, z: n.z })) r *= 0.65; const s = r - d; if (s > bs) { bs = s; best = n; } }
    return best;
  }
  strike(q, p, dmg, cd) { const dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1; q.cd = cd; this.emit('bite', { k: q.k, p: [r2(q.x), 1.2, r2(q.z)], id: p.id }); this.hurt(p, dmg, q.k, (dx / l) * 6, (dz / l) * 6); }
  near(q, list = this.alive()) { let b = null, bd = 1e9; for (const p of list) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd) { bd = d; b = p; } } return [b, bd]; }

  stepMon(q) {
    q.cd -= DT;
    if (q.stun > 0) { q.stun -= DT; q.spd = 0; return; }
    if (q.knows && this.dragOut(q)) return;
    this[q.k](q, 1 + (this.left < 60 ? 0.12 : 0));
  }
  canSee(q, p, eyeY = 2) { const a = { x: q.x, y: eyeY, z: q.z }; return los(this.map, this.closed, a, { x: p.x, y: p.y + (p.crouch ? 0.55 : 1.35), z: p.z }) || (!p.crouch && los(this.map, this.closed, a, { x: p.x, y: p.y + 0.7, z: p.z })); }

  // 巡邏員：用眼睛。st 0 巡邏 1 追 2 去查看
  guard(q, boost) {
    if (q.calm > 0) q.calm -= DT; else if (this.tick % 5 === q.id % 5) {
      let see = null, sd = 1e9; const fog = this.o.mod === 'fog' ? 0.6 : 1;
      for (const p of this.alive()) {
        const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(-dx, -dz) - q.yaw));
        const range = (a < 0.45 ? 10 : a < 1.2 ? (p.light ? 8 : p.crouch ? 2 : 3.5) : 1.2) * fog * (q.st === 1 ? 1.35 : 1);
        if (d < range && d < sd && this.canSee(q, p)) { see = p; sd = d; }
      }
      if (see) { q.sus = Math.min(1, q.sus + (q.st === 1 ? 1 : (5 / 60) * (sd < 4 ? 2.6 : 1.15))); q.last = { x: see.x, z: see.z }; q.tar = see.id; q.lost = 0; if (q.st !== 1 && q.sus >= 1) { q.st = 1; this.emit('alert', { k: 'guard', p: [r2(q.x), 2, r2(q.z)], id: see.id }); } } else { q.lost = (q.lost || 0) + 5 / 60; q.sus = Math.max(0, q.sus - (5 / 60) * 0.35); }
    }
    if (q.st !== 1) { const n = this.hear(q, 0.6); if (n) { q.st = 2; q.last = { x: n.x, z: n.z }; q.tm = 7; } }
    if (q.st === 1) {
      const p = this.players.get(q.tar);
      if (!p || p.dead || p.z < -0.6) { this.giveUp(q); return; }
      if (q.lost < 0.7) q.last = p.hide < 0 ? { x: p.x, z: p.z } : p.out;
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < 1.25 && q.cd <= 0 && q.lost < 0.5 && p.hide < 0) { this.strike(q, p, 25, 2.2); return; }
      if (q.cd > 0.8) { q.spd = 0; return; }              // 打完停一下，給人逃跑的機會
      if (this.go(q, q.last.x, q.last.z, 4.2 * boost, 0.9) || q.lost > 3.5) if (q.lost > 1) { q.st = 2; q.tm = 4; this.emit('lost', { k: 'guard', p: [r2(q.x), 2, r2(q.z)] }); }
    } else if (q.st === 2) {
      q.tm -= DT; if (this.go(q, q.last.x, q.last.z, 2.6 * boost)) { q.spd = 0; q.yaw += Math.sin(this.t * 2.2) * 2.4 * DT; if (q.tm > 3) q.tm = 3; }
      if (q.tm <= 0) { q.st = 0; q.goal = null; q.sus = 0; }
    } else this.wander(q, 1.7 * boost);
  }
  /** 放棄追人，回到建築深處 */
  giveUp(q) { q.calm = 7; q.st = 0; q.sus = 0; q.path = null; q.wait = 0; const far = this.map.rooms.filter((m) => this.map.depth[m.id] > 14); q.goal = roomPoint(this.map, this.r.pick(far.length ? far : this.map.rooms), this.r); this.emit('lost', { k: q.k, p: [r2(q.x), 2, r2(q.z)] }); }
  // 聽聽：用耳朵
  ear(q, boost) {
    const n = this.hear(q, 1);
    if (n) { const far = Math.hypot(n.x - q.x, n.z - q.z); if (q.st !== 1) this.emit('alert', { k: 'ear', p: [r2(q.x), 1, r2(q.z)] }); q.st = 1; q.last = { x: n.x, z: n.z }; q.tm = 3 + far * 0.15; }
    for (const h of this.players.values()) if (h.hide >= 0 && h.v > 3 && Math.hypot(h.x - q.x, h.z - q.z) < 2.5) { q.knows = h.id; q.kt = 8; } // 躲著還講話
    const [p, d] = this.near(q);
    if (p && d < (q.st === 1 ? 1.15 : 0.6) && q.cd <= 0 && this.canSee(q, p, 1)) { this.strike(q, p, 34, 2.6); q.st = 0; q.wait = 2.2; q.goal = null; return; }
    if (q.cd > 0.9) { q.spd = 0; return; }
    if (q.st === 1) { q.tm -= DT; const done = this.go(q, q.last.x, q.last.z, 4.9 * boost, 0.5); if (done) q.spd = 0; if (q.tm <= 0) { q.st = 0; q.goal = null; } } else this.wander(q, 1.3 * boost);
  }
  // 模特兒：有人看著就不能動。st 0 被看著 1 移動中
  dummy(q, boost) {
    const list = this.alive(); let seen = false;
    if (this.tick % 3 === 0) {
      for (const p of list) {
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > 24) continue;
        const l = lookDir(p.yaw, 0), c = (dx * l[0] + dz * l[2]) / (d || 1);
        if (c > 0.74 && (los(this.map, this.closed, this.eye(p), { x: q.x, y: 1.6, z: q.z }) || los(this.map, this.closed, this.eye(p), { x: q.x, y: 0.9, z: q.z }))) { seen = true; q.woke = true; break; }
      }
      q.seen = seen;
    }
    const [p, d] = this.near(q, list);
    if (q.seen || !p || q.cd > 0 || (!q.woke && d > 11) || d > 30) { q.st = 0; q.spd = 0; return; }
    q.st = 1; if (d < 1.1 && this.canSee(q, p, 1.6)) { this.strike(q, p, 32, 4); return; }
    this.go(q, p.x, p.z, 5.6 * boost, 1.4);
  }
  // 黑手鼠：st 0 找貨 1 搬運 2 逃跑
  scareRat(q) { q.st = 2; q.tm = 4; q.goal = null; q.path = null; this.emit('squeak', { p: [r2(q.x), 0.3, r2(q.z)] }); }
  dropRat(q) { const e = this.ents.get(q.loot); if (e) { e.body.setBodyType(this.R.RigidBodyType.Dynamic, true); e.grace = 1; } q.loot = 0; this.scareRat(q); }
  rat(q) {
    const [p, d] = this.near(q);
    if (q.st === 1) {
      const e = this.ents.get(q.loot); if (!e || e.holders) { q.loot = 0; q.st = 0; return; }
      e.body.setTranslation({ x: q.x, y: 0.42 + e.half[1], z: q.z }, true); e.body.setLinvel({ x: 0, y: 0, z: 0 }, true); e.pv = { x: 0, y: 0, z: 0 }; e.grace = 0.5;
      if (p && d < 1.5) { this.dropRat(q); return; }
      if (this.go(q, q.home.x, q.home.z, 3.4) || !q.path) { e.stash = true; q.loot = 0; q.st = 0; q.wait = 16 + this.r() * 10; }
      return;
    }
    if (q.st === 2) { q.tm -= DT; if (!q.goal) { const c = roomPoint(this.map, this.r.pick(this.map.rooms), this.r); if (c && (!p || Math.hypot(c.x - p.x, c.z - p.z) > 9)) q.goal = c; } if (q.goal) this.go(q, q.goal.x, q.goal.z, 5); if (q.tm <= 0) { q.st = 0; q.goal = null; } return; }
    if (q.wait > 0) { q.wait -= DT; q.spd = 0; return; }
    if (p && d < 2.2) { this.scareRat(q); return; }
    if (!q.want || this.tick % 90 === 0) { let b = null, bd = 22; for (const e of this.ents.values()) { const it = ITEMS[e.k]; if (!it || it.m > 4.5 || e.holders || e.home || e.stash) continue; const c = e.body.translation(), l = Math.hypot(c.x - q.x, c.z - q.z) + (e.fresh ? 6 : 0); if (l < bd) { bd = l; b = e; } } q.want = b?.id || 0; }
    const e = this.ents.get(q.want); if (!e || e.holders || e.home) { q.want = 0; this.wander(q, 1.9); return; }
    const c = e.body.translation(); if (Math.hypot(c.x - q.x, c.z - q.z) < 1.1) { q.loot = e.id; q.st = 1; q.want = 0; q.path = null; e.fresh = false; this.emit('steal', { p: this.pos(e), n: ITEMS[e.k].n }); return; }
    if (this.go(q, c.x, c.z, 2.6) && Math.hypot(c.x - q.x, c.z - q.z) > 1.1) { q.want = 0; e.stash = true; }
  }
  // 假貨：st 0 偽裝 1 要咬了 2 追人
  fake(q) {
    if (q.st === 0) return; q.tm -= DT; const v = this.players.get(q.victim);
    if (q.st === 1) { if (q.tm <= 0) { q.st = 2; q.tm = 9; if (v && Math.hypot(v.x - q.x, v.z - q.z) < 2.6) this.strike(q, v, 22, 1.6); } return; }
    const [p, d] = this.near(q);
    if (p && d < 0.9 && q.cd <= 0) this.strike(q, p, 18, 1.6);
    if (p && d < 14 && q.cd < 0.8) this.go(q, p.x, p.z, 3.9); if (q.tm <= 0) { q.st = 0; q.path = null; }
  }
  // 飄姐：st 0 漂流 1 找到光
  ghost(q, boost) {
    const lit = this.alive().filter((p) => p.light), [p, d] = this.near(q, lit); let tx, tz, s = 1.1;
    if (p && d < (q.st ? 24 : 17)) {
      if (!q.st && this.t - (q.al || -99) > 8) q.al = this.t, this.emit('alert', { k: 'ghost', p: [r2(q.x), 1.5, r2(q.z)] });
      q.st = 1; tx = p.x; tz = p.z; const l = lookDir(p.yaw, 0), c = ((q.x - p.x) * l[0] + (q.z - p.z) * l[2]) / (d || 1); s = c > 0.86 && d < 9 ? 3.7 : 2.3;
      if (d < 1 && q.cd <= 0) { this.strike(q, p, 16, 0.8); }
    } else { q.st = 0; if (!q.goal || Math.hypot(q.goal.x - q.x, q.goal.z - q.z) < 1) q.goal = roomPoint(this.map, this.r.pick(this.map.rooms), this.r) || q.home; tx = q.goal.x; tz = q.goal.z; }
    const dx = tx - q.x, dz = tz - q.z, l = Math.hypot(dx, dz) || 1; s *= boost; q.spd = s;
    const nx = q.x + (dx / l) * s * DT, nz = q.z + (dz / l) * s * DT; if (nz > 0.2) { q.x = nx; q.z = nz; }
    q.yaw += clamp(wrap(Math.atan2(-dx, -dz) - q.yaw), -3 * DT, 3 * DT);
  }

  // ---------- 時間與結束 ----------
  stepClock() {
    const k = 1 - this.left / NIGHT_SECONDS;
    if (this.waves.length && k > this.waves[0]) { this.waves.shift(); const m = this.pickMon(1.5); if (m && !(this.solo && this.o.nightNo < 3)) { this.addMon(m); this.emit('wave'); } }
    if (this.left <= 10 && this.leaving < 0) { this.leaving = Math.max(0.1, this.left); this.emit('leaving', { late: 1 }); }
    if (this.leaving >= 0) { this.leaving -= DT; if (this.leaving <= 0) return this.finish(); }
    if (this.players.size && [...this.players.values()].every((p) => p.dead)) { this.over = (this.over || 0) + DT; if (this.over > LAST_HOP) { this.wiped = true; this.finish(); } } else this.over = 0;
  }
  finish() {
    if (this.status === 'done') return; this.status = 'done';
    const loot = [...this.ents.values()].filter((e) => ITEMS[e.k] && e.home), ps = [...this.players.values()];
    for (const e of loot) { const p = this.players.get(e.last); if (p) p.stats.value += e.val; }
    const boxIn = (p) => { const b = this.ents.get(BOX + p.slot); return b && inTruck(b.body.translation().x, b.body.translation().z); };
    if (ps.length && ps.every((p) => p.dead && !boxIn(p))) this.wiped = true; // 卡車開走時沒有任何人在車上，也算全滅
    this.result = {
      wiped: this.wiped, value: this.wiped ? 0 : loot.reduce((s, e) => s + e.val, 0), count: this.wiped ? 0 : loot.length, all: this.startValue, broken: this.broken,
      crew: ps.map((p) => ({ id: p.id, state: p.dead ? (boxIn(p) && !this.wiped ? 'box' : 'lost') : inTruck(p.x, p.z, 0.4) ? 'ok' : 'left', stats: Object.fromEntries(Object.entries(p.stats).map(([a, b]) => [a, Math.round(b)])) })),
    };
    this.emit('done');
  }

  // ---------- 給其他玩家的狀態 ----------
  entRow(e) { const c = e.body.translation(), q = e.body.rotation(); return [e.id, r2(c.x), r2(c.y), r2(c.z), r2(q.x), r2(q.y), r2(q.z), r2(q.w), e.val, e.holders]; }
  snapshot(full = false) {
    const lo = [], all = [...this.ents.values()]; if (!full) this.rr = ((this.rr || 0) + 2) % Math.max(1, all.length);
    all.forEach((e, i) => { const row = this.entRow(e), s = row.join(); if (full || s !== e.sent || (i - this.rr >= 0 && i - this.rr < 2)) { if (!full) e.sent = s; lo.push(row); } });
    return {
      t: r3(this.t), left: r2(this.left), go: this.leaving >= 0 ? r2(this.leaving) : -1, tot: this.total || 0, ov: this.over ? Math.ceil(LAST_HOP - this.over) : 0,
      pl: [...this.players.values()].map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), (p.crouch ? 1 : 0) | (p.run ? 2 : 0) | (p.light ? 4 : 0) | (p.moving ? 8 : 0) | (p.dead ? 16 : 0) | (p.hide >= 0 ? 32 : 0), Math.max(0, p.hp), p.hold?.id || 0, p.v, p.slot, p.tp]),
      mo: this.mons.map((q) => [q.id, r2(q.x), r2(q.y), r2(q.z), r2(q.yaw), q.st, r2(q.spd), q.stun > 0 ? 1 : 0, r2(q.sus)]),
      lo, dr: this.open.map((v) => (v ? 1 : 0)).join(''),
    };
  }
  /** 中途加入的人需要知道目前有哪些額外的東西 */
  extras() { return { opened: [...this.opened], mons: this.mons.map((q) => ({ id: q.id, k: q.k })), ents: [...this.ents.values()].filter((e) => e.k === 'box' || e.k === 'bell' || (e.id >= FIND && e.id < CART)).map((e) => ({ id: e.id, k: e.k, who: e.who })), gone: this.map.loot.filter((l) => !this.ents.has(l.id)).map((l) => l.id) }; }
}
export { CART, BOX, BELL, REACH };
