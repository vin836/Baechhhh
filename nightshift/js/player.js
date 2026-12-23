// 自己這個人：移動、體力、視角，以及準心對到什麼。
// 全部在自己的裝置上計算，所以網路再慢，走路和轉頭都不會延遲。
import { ITEMS, HEAVY, LIFT } from './data.js';
import { moveBody, headroom, castMap, inTruck, TRUCK, DOOR_W, canHide, hideExit, frontOf } from './map.js';
import { lookDir, REACH, CART, BOX } from './sim.js';

const H_STAND = 1.65, H_CROUCH = 0.68;

export class Me {
  constructor() { this.dist = 1.6; this.spawn(0, -11, Math.PI, 1); this.st = 1; this.hp = 100; this.dead = false; this.light = true; this.crouch = false; }
  spawn(x, z, yaw, tp) { Object.assign(this, { x, y: 0, z, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, yaw, pitch: -0.05, tp, crouch: false, spd: 0, ground: true, wasGround: true, tired: false, coy: 0, dead: false, hide: null, stepD: 0 }); }
  /** 躲進櫃子：只能透過門縫往前看 */
  enter(p) { const f = frontOf(p); this.hide = { id: p.id, x: p.x + f.x * 0.36, z: p.z + f.z * 0.36, yaw: f.yaw }; this.x = p.x; this.z = p.z; this.y = 0; this.yaw = f.yaw; this.pitch = -0.05; this.vx = this.vz = this.kx = this.kz = this.spd = 0; this.light = false; this.crouch = false; this.run = this.moving = false; }
  look(dx, dy) { this.yaw = (this.yaw - dx) % 6.28318531; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy)); if (this.hide) { const d = Math.atan2(Math.sin(this.yaw - this.hide.yaw), Math.cos(this.yaw - this.hide.yaw)); this.yaw = this.hide.yaw + Math.max(-1, Math.min(1, d)); this.pitch = Math.max(-0.6, Math.min(0.5, this.pitch)); } }

  /** 體力只有一條：受傷和負重會直接吃掉上限 */
  limits(maxHp, hold) {
    this.hurtCut = Math.max(0, 1 - this.hp / maxHp) * 0.45;
    this.loadCut = hold && hold.id !== CART ? Math.min(0.35, (hold.m / hold.n) * 0.016) : 0;
    return (this.cap = 1 - this.hurtCut - this.loadCut);
  }
  /** c: { map, closed, ups, maxHp, hold: {id, m, n} | null }，回傳這一格發生的事 */
  step(dt, inp, c) {
    const out = { steps: 0, land: 0, jump: false }, cap = this.limits(c.maxHp, c.hold);
    const want = inp.crouch, low = headroom(c.map, this.x, this.y, this.z, H_STAND) < H_STAND; this.crouch = want || (this.crouch && low); this.low = low && this.crouch;
    const moving = Math.hypot(inp.x, inp.y) > 0.08, run = inp.run && moving && !this.crouch && !this.tired && inp.y > -0.3; this.run = run; this.moving = moving;
    const drain = 0.16 * 0.85 ** (c.ups.run || 0);
    if (run) { this.st -= drain * dt; this.rest = 0; } else { this.rest = (this.rest || 0) + dt; if (this.rest > 0.5) this.st += (moving ? 0.13 : 0.24) * dt; }
    if (this.st <= 0) { this.st = 0; this.tired = true; } this.st = Math.min(this.st, cap); if (this.tired && this.st > Math.min(0.25, cap * 0.5)) this.tired = false;
    const load = c.hold ? (c.hold.id === CART ? 3 : c.hold.m / c.hold.n / (1 + 0.3 * (c.ups.lift || 0))) : 0;
    const s = (run ? 5.4 : this.crouch ? 1.65 : 3.3) / (1 + load / 22) * (this.tired ? 0.85 : 1);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), tx = (inp.x * cs - inp.y * sn) * s, tz = (-inp.x * sn - inp.y * cs) * s;
    let left = Math.min(dt, 0.12);
    while (left > 0.0001) {
      const h = Math.min(left, 1 / 60); left -= h;
      const a = 1 - Math.exp(-(this.ground ? 14 : 3.5) * h); this.vx += (tx - this.vx) * a; this.vz += (tz - this.vz) * a; const d = Math.exp(-6 * h); this.kx *= d; this.kz *= d;
      const p = this, bx = p.vx, bz = p.vz; p.vx += p.kx; p.vz += p.kz; const ox = p.x, oz = p.z; moveBody(c.map, c.closed, p, h, p.crouch ? H_CROUCH : H_STAND); p.vx = bx; p.vz = bz;
      const mv = Math.hypot(p.x - ox, p.z - oz); this.spd += (mv / h - this.spd) * Math.min(1, h * 12); if (this.ground) this.stepD += mv; if (p.land > out.land) out.land = p.land;
      this.coy = this.ground ? 0.1 : this.coy - h;
    }
    const stride = run ? 1.75 : 1.5; if (this.stepD > stride) { this.stepD = 0; if (!this.crouch) out.steps = 1; }
    return out;
  }
  jump() { if (this.coy <= 0 || this.crouch || this.st < 0.06 || this.tired) return false; this.vy = 5.4; this.ground = this.wasGround = false; this.coy = 0; this.st -= 0.07; this.rest = 0; return true; }
  get eye() { return this.crouch ? (this.low ? 0.54 : 0.72) : 1.5; }
  flags() { return (this.crouch ? 1 : 0) | (this.run ? 2 : 0) | (this.light ? 4 : 0) | (this.moving && this.spd > 0.4 ? 8 : 0); }

  /** 準心對到什麼：{ type: loot|box|cart|fake|door|lever, id, k, ... } */
  aim(c, ents, mons, coarse) {
    const e = { x: this.x, y: this.y + this.eye, z: this.z }, d = lookDir(this.yaw, this.pitch), hit = castMap(c.map, c.closed, e.x, e.y, e.z, d[0], d[1], d[2], REACH);
    let best = null, bs = 1e9; const wide = coarse ? 0.36 : 0.22;
    const tryIt = (o, x, y, z, r, reach, bias = 0, seeThrough = false) => {
      const vx = x - e.x, vy = y - e.y, vz = z - e.z, l = Math.hypot(vx, vy, vz); if (l > reach) return;
      const t = vx * d[0] + vy * d[1] + vz * d[2]; if (t < 0.05 && l > r + 0.3) return;
      const a = Math.atan2(Math.max(0, Math.sqrt(Math.max(0, l * l - t * t)) - r), Math.max(t, 0.1)); if (a > wide) return;
      const s = a * 5 + l * 0.22 + bias; if (s >= bs) return;
      if (!seeThrough && l > r + 0.1) { const b = castMap(c.map, c.closed, e.x, e.y, e.z, vx / l, vy / l, vz / l, l - r, true).hit; if (b && b.k !== 'prop') return; }
      bs = s; best = o;
    };
    if (!c.hold) {
      for (const q of ents.values()) {
        if (q.k === 'bell' || q.fresh) continue; const it = ITEMS[q.k], p = q.o.position, r = it ? (it.s[0] + it.s[1] + it.s[2]) / 6 : q.k === 'cart' ? 0.42 : 0.22;
        tryIt({ type: it ? 'loot' : q.k, id: q.id, k: q.k, who: q.who, val: q.val, holders: q.holders }, p.x, p.y + (q.k === 'cart' ? 0.6 : 0), p.z, r, REACH + r, q.k === 'cart' ? 0.35 : 0);
      }
      for (const p of c.map.props) { // 可以躲的櫃子、還沒開的抽屜：要站在正面
        const low = p.k === 'low'; if ((!low && !canHide(p)) || Math.abs(p.x - e.x) > 3 || Math.abs(p.z - e.z) > 3 || (low && c.opened.has(p.id))) continue; const f = frontOf(p); if ((e.x - p.x) * f.x + (e.z - p.z) * f.z < 0.25) continue;
        if (!low && (p.out ??= hideExit(c.map, p) || false) === false) continue; tryIt({ type: low ? 'drawer' : 'hide', id: p.id, k: p.k }, p.x + f.x * 0.24, low ? 0.5 : 1.25, p.z + f.z * 0.24, low ? 0.3 : 0.45, 2.3, 0.5);
      }
      for (const q of mons.values()) if (q.k === 'fake' && q.st === 0 && !q.fresh) tryIt({ type: 'fake', id: q.id, k: 'vase', val: 444 }, q.o.position.x, 0.26, q.o.position.z, 0.18, REACH);
    }
    if (hit.hit?.k === 'door') { if (0.1 + hit.t * 0.22 < bs) { best = { type: 'door', id: hit.hit.door.id, open: false }; bs = 0; } }
    for (const q of c.map.doors) if (q.leaf && !c.closed(q.id)) { const x = q.dir === 'x' ? q.x + 0.75 : q.x - DOOR_W / 2, z = q.dir === 'x' ? q.z - DOOR_W / 2 : q.z - 0.75; tryIt({ type: 'door', id: q.id, open: true }, x, 1.2, z, 0.3, 2.3, 0.6, true); }
    if (inTruck(this.x, this.z)) tryIt({ type: 'lever' }, 1.35, 1.35, TRUCK.z0 + 0.15, 0.2, 2.8, -0.2, true);
    return best;
  }
}
export const heavyFor = (m, n, ups, solo) => m > HEAVY && m * 12 > LIFT * (1 + 0.3 * (ups.lift || 0)) * (solo ? 1.7 : 1) * n;
export const boxSlot = (id) => id - BOX;
