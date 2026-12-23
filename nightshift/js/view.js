// 3D 畫面。只負責「把狀態畫出來」，不決定任何規則。
import * as THREE from '../vendor/three.min.js';
import { C, WALL_H, DOOR_W, DOOR_H, TRUCK, YARD } from './map.js';
import { SCAN_V, rng, COLORS, money } from './data.js';
import { MAT, FONT, canvasTex, bake, B, Cy, Sp, drawerParts, lootMesh, bellMesh, cartMesh, boxHead, playerModel, MODEL, propParts } from './models.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), tq = new THREE.Quaternion(), tv = V(), tv2 = V();
const LOOKS = {
  apt:    { wall: '#b9ad8c', low: '#5f7f68', line: '#3f5546', floor: 'terrazzo', f1: '#8d8576', f2: '#6f685c', ceil: '#77705f' },
  school: { wall: '#c3c1ae', low: '#527f92', line: '#2f4f5e', floor: 'check', f1: '#8f5c4a', f2: '#77493b', ceil: '#80806f' },
  hosp:   { wall: '#bcc8bf', low: '#6d9a90', line: '#44665f', floor: 'check', f1: '#a7b0a6', f2: '#7f8d85', ceil: '#828b84', tile: true },
};
const grime = (g, w, h, r, n, a) => { for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, s = 6 + r() * 46, gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, `rgba(30,24,14,${a * r()})`); gr.addColorStop(1, 'rgba(30,24,14,0)'); g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2); } };
const speck = (g, w, h, r, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * r()})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } };

export class View {
  constructor(canvas) {
    const coarse = (this.coarse = matchMedia('(pointer: coarse)').matches); this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.25;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#070b12'); this.scene.fog = new THREE.FogExp2('#070b12', 0.045);
    this.cam = new THREE.PerspectiveCamera(75, 1, 0.05, 90); this.cam.rotation.order = 'YXZ'; this.scene.add(this.cam);
    this.hemi = new THREE.HemisphereLight('#93a9c9', '#2c261d', 0.34); this.scene.add(this.hemi); this.hemi0 = 0.34; this.dark = 0;
    const spot = (i, d, a) => { const s = new THREE.SpotLight('#fff0cf', 0, d, a, 0.55, 1.15); this.scene.add(s, s.target); s.base = i; return s; };
    this.torch = spot(30, 24, 0.56); this.fill = new THREE.PointLight('#ffeccb', 0, 5, 1.4); this.scene.add(this.fill);
    this.mates = Array.from({ length: coarse ? 2 : 3 }, () => spot(20, 20, 0.52)); this.beam = spot(46, 17, 0.42);
    this.bulbs = Array.from({ length: coarse ? 2 : 4 }, () => { const p = new THREE.PointLight('#ffdf9e', 0, 9, 1.3); this.scene.add(p); return p; });
    this.level = new THREE.Group(); this.scene.add(this.level); this.dyn = new THREE.Group(); this.scene.add(this.dyn);
    this.ents = new Map(); this.mons = new Map(); this.pls = new Map(); this.t = 0; this.shake = 0; this.hidden = -1;
    this.hands(); this.shardInit(); this.quality(coarse ? 1 : 2); addEventListener('resize', () => this.size()); this.size();
  }
  quality(q) { // 0 低 1 中 2 高
    this.q = q; const sh = q === 2 && !this.coarse; if (this.r.shadowMap.enabled !== sh) { this.r.shadowMap.enabled = sh; this.scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
    this.torch.castShadow = sh; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.camera.near = 0.3; this.torch.shadow.bias = -0.002; this.torch.shadow.normalBias = 0.03; this.size();
  }
  size() { const w = innerWidth, h = innerHeight, want = [430, 620, 900][this.q ?? 1]; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, want / Math.min(w, h))); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 82 : 72; this.cam.updateProjectionMatrix(); }

  // ---------- 手電筒與手上的道具 ----------
  hands() {
    const g = (this.hand = new THREE.Group()); this.cam.add(g); const m = MAT.clone(); m.depthTest = true;
    const f = (this.lampMesh = new THREE.Mesh(bake([[Cy(0.024, 0.024, 0.16, 12), '#2b3236', 0, 0, -0.03, 1.57], [Cy(0.042, 0.028, 0.06, 14), '#ffb52e', 0, 0, -0.14, -1.57], [Sp(0.046, 14), '#efe6d0', 0, -0.012, 0.03], [Cy(0.036, 0.05, 0.05, 14), '#d8432e', 0.012, -0.03, 0.085, 1.3], [Cy(0.045, 0.07, 0.34, 14), '#33424a', 0.045, -0.075, 0.26, 1.3]]), m)); f.position.set(0.3, -0.25, -0.58); g.add(f);
    const arm = [[Sp(0.055, 8), '#efe6d0', 0, 0, 0], [Cy(0.05, 0.065, 0.3, 8), '#33424a', -0.03, -0.05, 0.17, 1.35]];
    const T = { pan: [...arm, [Cy(0.018, 0.018, 0.26, 8), '#1c1c1c', 0, 0.05, -0.12, -1.2], [Cy(0.15, 0.13, 0.04, 16), '#3a3f42', 0, 0.147, -0.37, 0.37]], bell: [...arm, [Cy(0.07, 0.07, 0.05, 14), '#d8432e', 0, 0.07, -0.05, 1.57], [Cy(0.058, 0.058, 0.052, 14), '#f4ecd6', 0, 0.07, -0.048, 1.57]], med: [...arm, [B(0.16, 0.12, 0.07), '#f0f2ec', 0, 0.07, -0.05], [B(0.09, 0.025, 0.005), '#d8432e', 0, 0.07, -0.0], [B(0.025, 0.08, 0.005), '#d8432e', 0, 0.07, -0.0]] };
    this.tools = {}; for (const k in T) { const q = new THREE.Mesh(bake(T[k]), m); q.position.set(-0.32, -0.28, -0.55); q.visible = false; g.add(q); this.tools[k] = q; }
  }
  setTool(k) { for (const q in this.tools) this.tools[q].visible = q === k; this.tool = k; }
  swing() { this.sw = 1; }

  // ---------- 蓋地圖 ----------
  scrap(g) { g.traverse((o) => { if (o.isMesh || o.isSprite || o.isLine) { if (o.userData.own !== 0 && !o.isSprite) o.geometry?.dispose(); for (const m of [].concat(o.material)) if (m !== MAT) { m.map?.dispose(); m.dispose(); } } }); }
  clear() { for (const g of [this.level, this.dyn]) { this.scrap(g); g.clear(); } this.ents.clear(); this.mons.clear(); this.pls.clear(); this.map = null; }
  build(map, info = {}) {
    this.clear(); this.map = map; const L = LOOKS[map.loc.look], r = rng(map.seed ^ 77), G = this.level; this.look = L;
    const tex = (w, h, f) => { const t = canvasTex(w, h, f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; return t; };
    const wallT = tex(256, 256, (g, w, h) => {
      g.fillStyle = L.wall; g.fillRect(0, 0, w, h); const y = h * 0.6; g.fillStyle = L.low; g.fillRect(0, y, w, h - y); g.fillStyle = L.line; g.fillRect(0, y - 3, w, 5); g.fillRect(0, h - 11, w, 11);
      if (L.tile) { g.strokeStyle = 'rgba(20,40,36,.35)'; for (let x = 0; x <= w; x += 21.33) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, h); g.stroke(); } for (let q = y; q < h; q += 20) { g.beginPath(); g.moveTo(0, q); g.lineTo(w, q); g.stroke(); } }
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(40,30,15,${0.05 + r() * 0.1})`; const x = r() * w; g.fillRect(x, 0, 2 + r() * 7, 30 + r() * 150); } grime(g, w, h, r, 30, 0.4); speck(g, w, h, r, 500, 0.12);
      g.strokeStyle = 'rgba(25,18,10,.5)'; g.lineWidth = 1; for (let i = 0; i < 3; i++) { let x = r() * w, q = r() * h * 0.5; g.beginPath(); g.moveTo(x, q); for (let k = 0; k < 7; k++) g.lineTo((x += (r() - 0.5) * 22), (q += r() * 16)); g.stroke(); }
    });
    const floorT = tex(256, 256, (g, w, h) => { g.fillStyle = L.f1; g.fillRect(0, 0, w, h); if (L.floor === 'check') { g.fillStyle = L.f2; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(i * 64, j * 64, 64, 64); } else for (let i = 0; i < 1500; i++) { g.fillStyle = ['#b7ab93', '#55504a', '#9a6f55', '#c9c2ae'][Math.floor(r() * 4)]; g.fillRect(r() * w, r() * h, 1 + r() * 4, 1 + r() * 4); } g.strokeStyle = 'rgba(20,16,10,.55)'; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } grime(g, w, h, r, 26, 0.45); speck(g, w, h, r, 700, 0.14); });
    const ceilT = tex(128, 128, (g, w, h) => { g.fillStyle = L.ceil; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.4)'; g.strokeRect(0, 0, w, h); grime(g, w, h, r, 14, 0.5); speck(g, w, h, r, 200, 0.12); });
    const yardT = tex(256, 256, (g, w, h) => { g.fillStyle = '#3a3f41'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 4000, 0.25); grime(g, w, h, r, 20, 0.5); g.strokeStyle = 'rgba(10,12,12,.6)'; for (let i = 0; i < 4; i++) { let x = r() * w, q = r() * h; g.beginPath(); g.moveTo(x, q); for (let k = 0; k < 9; k++) g.lineTo((x += (r() - 0.5) * 40), (q += (r() - 0.5) * 40)); g.stroke(); } });
    const acc = () => ({ p: [], n: [], u: [] }), Q = { wall: acc(), floor: acc(), ceil: acc(), yard: acc() };
    const quad = (q, a, b, c, d, n, uv) => { for (const [v, t] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { q.p.push(...v); q.n.push(...n); q.u.push(...uv[t]); } };
    const sides = (q, b, k = 3) => { // 牆的四面與門楣底面，貼圖依世界座標對齊
      const { x0, x1, y0, y1, z0, z1 } = b, v0 = y0 / WALL_H, v1 = y1 / WALL_H;
      quad(q, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[x0 / k, v0], [x1 / k, v0], [x1 / k, v1], [x0 / k, v1]]); quad(q, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[x1 / k, v0], [x0 / k, v0], [x0 / k, v1], [x1 / k, v1]]);
      quad(q, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[z1 / k, v0], [z0 / k, v0], [z0 / k, v1], [z1 / k, v1]]); quad(q, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[z0 / k, v0], [z1 / k, v0], [z1 / k, v1], [z0 / k, v1]]);
      if (y0 > 0) quad(q, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[0, 0.7], [0.3, 0.7], [0.3, 0.8], [0, 0.8]]); if (y1 < 2.9) quad(q, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[0, 0.7], [0.3, 0.7], [0.3, 0.8], [0, 0.8]]);
    };
    for (const b of map.boxes) if (b.k === 'wall') sides(Q.wall, b);
    const flat = (q, x0, x1, z0, z1, y, up, k) => { const uv = [[x0 / k, z1 / k], [x1 / k, z1 / k], [x1 / k, z0 / k], [x0 / k, z0 / k]]; if (up) quad(q, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], uv); else quad(q, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], uv); };
    // 頂點光照不夠細會有色塊，Lambert 在新版 three 是逐像素，所以大面積也沒問題
    flat(Q.floor, map.bx0, map.bx1, 0, map.bz1, 0, true, 2.4); flat(Q.ceil, map.bx0, map.bx1, 0, map.bz1, WALL_H, false, 1.2); flat(Q.yard, YARD.x0 - 12, YARD.x1 + 12, YARD.z0 - 14, 0, 0, true, 6);
    const put = (q, map_) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: map_ })); m.receiveShadow = true; m.castShadow = q === Q.wall; G.add(m); };
    put(Q.wall, wallT); put(Q.floor, floorT); put(Q.ceil, ceilT); put(Q.yard, yardT);
    // 家具合併成一個網格
    const pg = map.props.map((p) => propParts(p, map.loc.look, r)); if (pg.length) { const P = [], N = [], K = []; for (const g of pg) { const a = g.attributes; for (const v of a.position.array) P.push(v); for (const v of a.normal.array) N.push(v); for (const v of a.color.array) K.push(v); g.dispose(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const m = new THREE.Mesh(g, MAT); m.castShadow = m.receiveShadow = true; G.add(m); }
    this.drw = new Map(); const dg = bake(drawerParts(map.loc.look)); for (const p of map.props) if (p.k === 'low') { const g = new THREE.Group(), m = new THREE.Mesh(dg, MAT); m.castShadow = m.receiveShadow = true; g.position.set(p.x, 0, p.z); g.rotation.y = (p.rot * Math.PI) / 2; g.add(m); G.add(g); this.drw.set(p.id, { m, want: 0 }); }
    this.buildDoors(map); this.buildTruck(info); this.buildYard(map, r); this.buildLamps(map);
    this.scene.fog.density = map.mod === 'fog' ? 0.115 : 0.042; this.dark = 0; this.hemi.intensity = this.hemi0 = map.mod === 'moon' ? 0.5 : 0.34;
    for (const l of map.loot) this.addEnt(l.id, l.k, null, l);
    this.addEnt(90, 'cart', null, { x: 0.9, y: 0.05, z: TRUCK.z1 - 1.2, yaw: 0 });
  }
  openDrawer(id, now) { const d = this.drw?.get(id); if (d) { d.want = 0.3; if (now) d.m.position.z = 0.3; } }
  buildDoors(map) {
    this.doors = map.doors.map((d) => {
      const f = [], c = map.loc.look === 'hosp' ? '#8fa9a3' : map.loc.look === 'school' ? '#7d8f6a' : '#7b4f33', dk = '#3d2c20', side = d.dir === 'x';
      const frame = (a, y, w, h) => f.push([side ? B(0.26, h, w) : B(w, h, 0.26), dk, side ? 0 : a, y, side ? a : 0]); frame(-DOOR_W / 2 - 0.02, DOOR_H / 2, 0.08, DOOR_H); frame(DOOR_W / 2 + 0.02, DOOR_H / 2, 0.08, DOOR_H); frame(0, DOOR_H + 0.03, DOOR_W + 0.16, 0.1);
      const fr = new THREE.Mesh(bake(f), MAT); fr.position.set(d.x, 0, d.z); this.level.add(fr); if (!d.leaf) return null;
      const p = new THREE.Group(); p.position.set(side ? d.x : d.x - DOOR_W / 2, 0, side ? d.z - DOOR_W / 2 : d.z); const base = side ? -Math.PI / 2 : 0;
      const w = DOOR_W - 0.05, m = new THREE.Mesh(bake([[B(w, DOOR_H - 0.03, 0.06), c, DOOR_W / 2, DOOR_H / 2, 0], [B(w * 0.6, 0.5, 0.07), dk, DOOR_W / 2, 1.65, 0], [B(w * 0.6, 0.7, 0.07), dk, DOOR_W / 2, 0.7, 0], [Sp(0.045, 8), '#d9b45c', w - 0.08, 1.05, 0.06], [Sp(0.045, 8), '#d9b45c', w - 0.08, 1.05, -0.06]]), MAT); m.castShadow = true; p.add(m); p.rotation.y = base; this.level.add(p); return { p, base, open: 0, want: 0 };
    });
  }
  setDoors(str) { for (let i = 0; i < str.length; i++) if (this.doors[i]) this.doors[i].want = str[i] === '1' ? 1 : 0; }
  buildTruck() {
    const K = TRUCK, cz = (K.z0 + K.z1) / 2, len = K.z1 - K.z0, w = K.x1 - K.x0, body = '#d9d2bd', st = '#d8432e', G = this.level;
    const m = new THREE.Mesh(bake([[B(0.12, 2.6, len), body, K.x0 - 0.06, 1.35, cz], [B(0.12, 2.6, len), body, K.x1 + 0.06, 1.35, cz], [B(w + 0.24, 2.6, 0.12), body, 0, 1.35, K.z0 - 0.06], [B(w + 0.24, 0.1, len), body, 0, 2.66, cz], [B(0.02, 0.3, len), st, K.x0 - 0.13, 1.5, cz], [B(0.02, 0.3, len), st, K.x1 + 0.13, 1.5, cz], [B(w, 0.03, len), '#4e4437', 0, 0.015, cz],
      [B(3.2, 1.9, 2.2), '#d8432e', 0, 1.35, K.z0 - 1.35], [B(2.9, 0.75, 0.1), '#22313a', 0, 1.85, K.z0 - 2.45], ...[-1, 1].flatMap((s) => [-3.2, -0.2, 4.4].map((z) => [Cy(0.45, 0.45, 0.28, 14), '#17191b', s * (K.x1 + 0.27), 0.45, K.z0 + z + 0.9, 0, 0, 1.57])), ...[-1, 1].map((s) => [B(0.24, 0.16, 0.05), '#ff5a3c', s * 1.75, 0.6, K.z1 + 0.02]),
      [B(1.6, 0.06, 0.4), '#7a5236', -0.95, 0.5, K.z0 + 0.35], [B(0.06, 0.5, 0.4), '#5d3d28', -1.7, 0.25, K.z0 + 0.35], [B(0.06, 0.5, 0.4), '#5d3d28', -0.2, 0.25, K.z0 + 0.35], [B(0.42, 0.62, 0.1), '#3a4347', 1.35, 1.25, K.z0 + 0.05]]), MAT); m.castShadow = m.receiveShadow = true; G.add(m);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, 0.18), new THREE.MeshBasicMaterial({ color: '#ffb52e' })); line.rotation.x = -Math.PI / 2; line.position.set(0, 0.02, K.z1 + 0.42); G.add(line);
    this.lever = new THREE.Group(); this.lever.position.set(1.35, 1.2, K.z0 + 0.1); this.lever.add(new THREE.Mesh(bake([[Cy(0.02, 0.02, 0.3, 8), '#c9cfcb', 0, 0.15, 0.06], [Sp(0.055, 10), '#d8432e', 0, 0.32, 0.06]]), MAT)); G.add(this.lever);
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshBasicMaterial({ map: t })); s.position.set(-0.6, 1.72, K.z0 + 0.02); G.add(s); this.board = { c, t, key: '' };
    const l = new THREE.PointLight('#ffce85', 9, 11, 1.2); l.position.set(0, 2.3, cz + 0.6); G.add(l); const lamp = new THREE.Mesh(B(0.5, 0.05, 0.2), new THREE.MeshBasicMaterial({ color: '#ffe7b8' })); lamp.position.set(0, 2.58, cz + 0.6); G.add(lamp);
  }
  /** 車廂裡的看板：這車值多少、額度還差多少 */
  setBoard(tot, need, clock, note) {
    const b = this.board; if (!b) return; const key = [tot, need, clock, note].join(); if (key === b.key) return; b.key = key; const g = b.c.getContext('2d');
    g.fillStyle = '#10201b'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#ffb52e'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 244); g.fillStyle = '#9fd8b8'; g.font = `700 34px ${FONT}`; g.fillText('這車的貨', 28, 52); g.textAlign = 'right'; g.fillText(clock, 484, 52); g.fillStyle = '#ffe7b8'; g.font = `900 92px ${FONT}`; g.fillText(money(tot), 484, 146); g.textAlign = 'left'; g.font = `700 32px ${FONT}`; g.fillStyle = need > 0 ? '#ff8a6c' : '#7fe0a0'; g.fillText(note || (need > 0 ? `離額度還差 ${money(need)}` : '額度達標！'), 28, 214); b.t.needsUpdate = true;
  }
  buildYard(map, r) {
    const G = this.level, parts = []; const w = map.bx1 - map.bx0, h = 9;
    const fac = canvasTex(1024, 384, (g, W, H) => { g.fillStyle = '#5c5a50'; g.fillRect(0, 0, W, H); for (let j = 0; j < 3; j++) for (let i = 0; i < 12; i++) { const x = 30 + i * 82, y = 26 + j * 116, lit = r() < 0.09; g.fillStyle = '#2b2a26'; g.fillRect(x - 5, y - 5, 60, 84); g.fillStyle = lit ? '#d9a94a' : '#141c22'; g.fillRect(x, y, 50, 74); g.fillStyle = '#2b2a26'; g.fillRect(x + 23, y, 4, 74); if (r() < 0.45) { g.fillStyle = 'rgba(20,18,14,.9)'; for (let q = 0; q < 6; q++) g.fillRect(x - 5, y + q * 14, 60, 2); } } grime(g, W, H, r, 60, 0.6); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(15,12,8,.25)'; g.fillRect(r() * W, 0, 3 + r() * 8, 60 + r() * 300); } });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h - 3), new THREE.MeshLambertMaterial({ map: fac, emissive: '#ffffff', emissiveMap: fac, emissiveIntensity: 0.12 })); f.rotation.y = Math.PI; f.position.set((map.bx0 + map.bx1) / 2, 6, -0.12); G.add(f);
    const sign = canvasTex(768, 128, (g, W, H) => { g.fillStyle = '#1b1512'; g.fillRect(0, 0, W, H); g.font = `900 88px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff5a3c'; g.shadowBlur = 18; g.fillStyle = '#ffb09a'; g.fillText(map.loc.sign, W / 2, H / 2 + 6); }); const s = (this.sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.1), new THREE.MeshBasicMaterial({ map: sign }))); s.rotation.y = Math.PI; s.position.set(map.entry.x, 3.35, -0.3); G.add(s);
    for (const b of map.boxes) if (b.k === 'fence') parts.push([B(b.x1 - b.x0, b.y1, b.z1 - b.z0), '#4b4a44', (b.x0 + b.x1) / 2, b.y1 / 2, (b.z0 + b.z1) / 2]);
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, x = Math.cos(a) * (22 + r() * 9), z = -12 - Math.abs(Math.sin(a)) * (12 + r() * 8); parts.push([Cy(0, 1.6 + r(), 5 + r() * 4, 6), '#0e1613', x, 3.2, z]); }
    parts.push([Cy(0.06, 0.08, 4.4, 8), '#333a3d', 5, 2.2, -5], [B(0.9, 0.08, 0.2), '#333a3d', 4.6, 4.4, -5]); G.add(new THREE.Mesh(bake(parts), MAT)); const lamp = new THREE.PointLight('#ffc477', 14, 15, 1.2); lamp.position.set(4.3, 4.1, -5); G.add(lamp); const bulb = new THREE.Mesh(B(0.3, 0.06, 0.15), new THREE.MeshBasicMaterial({ color: '#ffe2ae' })); bulb.position.set(4.3, 4.34, -5); G.add(bulb);
    const moon = new THREE.Mesh(new THREE.CircleGeometry(map.mod === 'moon' ? 4.5 : 2, 24), new THREE.MeshBasicMaterial({ color: map.mod === 'moon' ? '#ffd9a0' : '#cdd8e6', fog: false })); moon.position.set(-24, 30, -60); moon.lookAt(0, 0, 0); G.add(moon);
  }
  buildLamps(map) { this.lamps = map.lamps.map((l) => { const m = new THREE.Mesh(B(1.1, 0.06, 0.16), new THREE.MeshBasicMaterial({ color: '#ffe9b8' })); m.position.set(l.x, WALL_H - 0.05, l.z); this.level.add(m); return { ...l, m, k: 1 }; }); }

  // ---------- 會動的東西 ----------
  addEnt(id, k, who, at) {
    if (this.ents.has(id)) return; const o = k === 'cart' ? cartMesh() : k === 'bell' ? bellMesh() : k === 'box' ? boxHead(id - 100, true, 0) : lootMesh(k); o.traverse((x) => { x.castShadow = true; }); if (k !== 'cart' && k !== 'box') o.userData.own = 0; this.dyn.add(o);
    const e = { id, k, who, o, p: V(at?.x || 0, at?.y || 0, at?.z || 0), q: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), at?.yaw || 0), val: at?.v || 0, holders: 0, t: -1, fresh: !at }; o.position.copy(e.p); o.quaternion.copy(e.q); if (!at) o.visible = false; this.ents.set(id, e); return e;
  }
  removeEnt(id) { const e = this.ents.get(id); if (e) { this.dyn.remove(e.o); this.scrap(e.o); this.ents.delete(id); } }
  addMon(id, k) { if (this.mons.has(id)) return; const o = MODEL[k](); o.visible = false; this.dyn.add(o); this.mons.set(id, { id, k, o, p: V(), yaw: 0, st: 0, spd: 0, stun: 0, sus: 0, snd: Math.random() * 2, fresh: true }); }
  setPlayer(id, slot, hat, name) {
    const old = this.pls.get(id); if (old) { if (old.name !== name || old.hat !== hat || old.slot !== slot) this.dropPlayer(id); else return old; }
    const o = playerModel(slot, hat); o.traverse((x) => { x.castShadow = true; }); const t = canvasTex(256, 64, (g, w, h) => { g.font = `800 38px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(8,12,14,.85)'; g.strokeText(name, w / 2, h / 2); g.fillStyle = COLORS[slot]; g.fillText(name, w / 2, h / 2); }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.2, 0.3, 1); s.position.y = 1.95; o.add(s); o.tag = s; o.visible = false; this.dyn.add(o);
    const p = { id, slot, hat, name, o, p: V(), yaw: 0, pitch: 0, f: 0, hp: 100, hold: 0, v: 0, spd: 0, fresh: true, step: 0 }; this.pls.set(id, p); return p;
  }
  dropPlayer(id) { const p = this.pls.get(id); if (p) { this.dyn.remove(p.o); this.scrap(p.o); this.pls.delete(id); } }

  // ---------- 碎片與冒字 ----------
  shardInit() { this.shards = []; const n = 90; this.sm = new THREE.InstancedMesh(B(0.05, 0.05, 0.05), new THREE.MeshLambertMaterial(), n); this.sm.frustumCulled = false; this.sm.count = 0; this.scene.add(this.sm); }
  burst(p, n = 10, col = '#e8dfc8', s = 3) { for (let i = 0; i < n && this.shards.length < 90; i++) this.shards.push({ p: V(...p), v: V((Math.random() - 0.5) * s, Math.random() * s, (Math.random() - 0.5) * s), l: 0.9 + Math.random() * 0.5, c: new THREE.Color(col), k: 0.5 + Math.random() }); }
  project(x, y, z) { tv.set(x, y, z).project(this.cam); return tv.z > 1 ? null : { x: (tv.x * 0.5 + 0.5) * innerWidth, y: (-tv.y * 0.5 + 0.5) * innerHeight }; }

  // ---------- 每一格畫面 ----------
  /** me: { x,y,z,yaw,pitch,eye,light,crouch,spd,dead,boxId,hold } */
  frame(dt, me) {
    this.t += dt; const t = this.t; if (!this.map) { this.r.render(this.scene, this.cam); return; }
    const K = 1 - Math.exp(-16 * dt), KM = 1 - Math.exp(-12 * dt);
    for (const e of this.ents.values()) { const o = e.o; if (e.fresh) { if (e.t < 0) continue; o.position.copy(e.p); o.quaternion.copy(e.q); o.visible = true; e.fresh = false; } if (o.position.distanceToSquared(e.p) > 25) o.position.copy(e.p); o.position.lerp(e.p, K); o.quaternion.slerp(e.q, K); if (e.k === 'bell') o.rotation.z += Math.sin(t * 60) * 0.12; if (e.k === 'box') { const v = this.pls.get(e.who)?.v || 0; o.talk((this.bt = v / 9)); } }
    for (const q of this.mons.values()) { const o = q.o; if (q.fresh) { if (!q.t) continue; o.position.copy(q.p); o.visible = true; q.fresh = false; } o.position.lerp(q.p, KM); let d = q.yaw - o.rotation.y; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; o.rotation.y += d * KM; o.anim(dt, q, t); }
    for (const p of this.pls.values()) {
      const o = p.o, mine = p.id === me?.id; if (p.fresh) { if (!p.t) continue; o.position.copy(p.p); p.fresh = false; } const dead = p.f & 48; o.visible = !mine && !dead;
      tv.copy(o.position); if (o.position.distanceToSquared(p.p) > 16) o.position.copy(p.p); o.position.lerp(p.p, KM); const sp = Math.hypot(o.position.x - tv.x, o.position.z - tv.z) / Math.max(dt, 0.001); p.spd += (sp - p.spd) * Math.min(1, dt * 10); let d = p.yaw - o.rotation.y; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; o.rotation.y += d * KM;
      if (o.visible) o.anim(dt, { spd: p.spd, crouch: p.f & 1, light: !!(p.f & 4), hold: p.hold, v: p.v, pitch: p.pitch }); o.tag.position.y = p.f & 1 ? 1.55 : 1.95;
    }
    for (const d of this.drw.values()) if (d.want) d.m.position.z += (d.want - d.m.position.z) * Math.min(1, dt * 9);
    this.stepPulse(dt);
    for (const d of this.doors) if (d) { d.open += (d.want - d.open) * Math.min(1, dt * 9); d.p.rotation.y = d.base + d.open * 1.62; }
    this.camera(dt, me); this.lights(dt, me); this.updateShards(dt); if (this.sign) this.sign.material.color.setScalar(Math.sin(t * 13) > -0.93 && Math.sin(t * 2.1) > -0.97 ? 1 : 0.25);
    if (this.lever) this.lever.rotation.x += ((me?.go ? 1.1 : -0.5) - this.lever.rotation.x) * Math.min(1, dt * 10);
    this.ropes(me); this.r.render(this.scene, this.cam);
  }
  camera(dt, me) {
    const c = this.cam; this.shake = Math.max(0, this.shake - dt * 2.2); const s = this.shake * this.shake * 0.09, j = () => (Math.random() - 0.5) * s;
    if (!me) { const a = Math.sin(this.t * 0.08) * 0.5; c.position.set(3.2 + a, 1.65, -8.6); c.rotation.set(0.08, Math.PI - 0.32 + a * 0.25, 0); this.hand.visible = false; return; }
    this.dark += ((me.hide ? 1 : 0) - this.dark) * Math.min(1, dt * 2.5); this.hemi.intensity = this.hemi0 + this.dark * 0.9; // 躲著時眼睛慢慢適應黑暗
    if (me.dead) { // 變成紙箱：從後上方看著自己的箱子
      const b = this.ents.get(me.boxId); if (b && b.t >= 0) { tv2.copy(b.o.position); this.last = tv2.clone(); } else if (this.last) tv2.copy(this.last); const cp = Math.cos(me.pitch), d = me.spec ?? 1.9; c.position.set(tv2.x + Math.sin(me.yaw) * cp * d, Math.max(0.25, Math.min(2.75, tv2.y + 0.55 - Math.sin(me.pitch) * d)), tv2.z + Math.cos(me.yaw) * cp * d); c.rotation.set(me.pitch, me.yaw, 0); this.hand.visible = false; return;
    }
    if (me.hide) { c.position.set(me.hide.x + j(), 1.45 + j(), me.hide.z + j()); c.rotation.set(me.pitch, me.yaw, 0); this.hand.visible = false; return; } // 從櫃門縫往外看
    this.bob = (this.bob || 0) + dt * me.spd * 2.1; const bob = Math.min(1, me.spd / 4) * (me.ground ? 1 : 0); this.eye = (this.eye ?? me.eye) + (me.eye - (this.eye ?? me.eye)) * Math.min(1, dt * 14);
    c.position.set(me.x + j(), me.y + this.eye + Math.abs(Math.sin(this.bob)) * 0.045 * bob + j(), me.z + j()); c.rotation.set(me.pitch + j(), me.yaw + j(), Math.sin(this.bob) * 0.006 * bob);
    const h = this.hand; h.visible = true; h.position.set(Math.sin(this.bob) * 0.012 * bob, -Math.abs(Math.cos(this.bob)) * 0.014 * bob - (me.hold ? 0.0 : 0), 0); const low = me.hold ? -0.22 : 0; this.handY = (this.handY || 0) + (low - (this.handY || 0)) * Math.min(1, dt * 10); h.position.y += this.handY; this.lampMesh.rotation.x = me.light ? 0 : -0.5;
    this.sw = Math.max(0, (this.sw || 0) - dt * 3); const T = this.tools[this.tool]; if (T) { const k = Math.sin(this.sw * Math.PI); T.rotation.set(-k * 1.2, -k * 1.1, 0); T.position.set(-0.32 + k * 0.3, -0.28 + k * 0.15, -0.55 - k * 0.15); }
  }
  lights(dt, me) {
    const c = this.cam, t = this.t; let flick = 1; for (const q of this.mons.values()) if (q.k === 'ghost' && me && Math.hypot(q.o.position.x - c.position.x, q.o.position.z - c.position.z) < 9 && Math.random() < 0.25) flick = 0.35;
    const on = me && !me.dead && me.light; this.torch.intensity = on ? this.torch.base * flick : 0; this.fill.intensity = on ? 0.7 * flick : me && !me.dead ? 0.12 : 0.3; this.fill.position.copy(c.position);
    tv.set(0.22, -0.2, 0).applyQuaternion(c.quaternion).add(c.position); this.torch.position.copy(tv); tv.set(0, -0.03, -6).applyQuaternion(c.quaternion).add(c.position); this.torch.target.position.lerp(tv, 1 - Math.exp(-22 * dt));
    let i = 0; const near = [...this.pls.values()].filter((p) => p.id !== me?.id && !(p.f & 16) && p.f & 4 && !p.fresh).sort((a, b) => a.o.position.distanceToSquared(c.position) - b.o.position.distanceToSquared(c.position));
    for (const s of this.mates) { const p = near[i++]; if (!p) { s.intensity = 0; continue; } s.intensity = s.base; const y = p.f & 1 ? 0.6 : 1.1; s.position.set(p.o.position.x - Math.sin(p.yaw) * 0.35, y, p.o.position.z - Math.cos(p.yaw) * 0.35); s.target.position.set(s.position.x - Math.sin(p.yaw) * 5, y + Math.sin(p.pitch) * 5, s.position.z - Math.cos(p.yaw) * 5); }
    let g = null, gd = 900; for (const q of this.mons.values()) if (q.k === 'guard' && !q.fresh && !q.stun) { const d = q.o.position.distanceToSquared(c.position); if (d < gd) { gd = d; g = q; } }
    this.beam.intensity = g ? this.beam.base : 0; if (g) { const p = g.o.position, y = g.o.rotation.y; this.beam.color.set(g.st === 1 ? '#ff6a4a' : '#ffe2a0'); this.beam.position.set(p.x - Math.sin(y) * 0.4, 2, p.z - Math.cos(y) * 0.4); this.beam.target.position.set(p.x - Math.sin(y) * 6, 0.7, p.z - Math.cos(y) * 6); }
    for (const l of this.lamps) l.k = l.bad ? (Math.sin(t * 9 + l.ph) + Math.sin(t * 23 + l.ph * 3) > -0.5 && Math.sin(t * 0.7 + l.ph) > -0.6 ? 1 : 0.06) : 1; const ls = this.lamps.slice().sort((a, b) => (a.x - c.position.x) ** 2 + (a.z - c.position.z) ** 2 - (b.x - c.position.x) ** 2 - (b.z - c.position.z) ** 2);
    this.bulbs.forEach((b, n) => { const l = ls[n]; b.intensity = l ? 5 * l.k : 0; if (l) b.position.set(l.x, WALL_H - 0.4, l.z); }); for (const l of this.lamps) l.m.material.color.setScalar(0.12 + 0.88 * l.k);
  }
  ropes(me) { // 誰抓著什麼，用一條膠帶連起來
    if (!this.rope) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3)); this.rope = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.75 })); this.rope.frustumCulled = false; this.scene.add(this.rope); }
    const a = this.rope.geometry.attributes.position; let n = 0; for (const p of this.pls.values()) { const e = p.hold && this.ents.get(p.hold); if (!e || n >= 8) continue; const mine = p.id === me?.id; if (mine) { tv.set(0.16, -0.3, -0.35).applyQuaternion(this.cam.quaternion).add(this.cam.position); a.setXYZ(n++, tv.x, tv.y, tv.z); } else a.setXYZ(n++, p.o.position.x - Math.sin(p.yaw) * 0.3, 1.05, p.o.position.z - Math.cos(p.yaw) * 0.3); a.setXYZ(n++, e.o.position.x, e.o.position.y + (e.k === 'cart' ? 0.8 : 0), e.o.position.z); }
    this.rope.geometry.setDrawRange(0, n); a.needsUpdate = true;
  }
  /** 掃描光圈：從腳下往外擴散到 R 公尺，看得到掃了多遠 */
  pulse(x, z, R) {
    if (!this.wave) { const mk = (o, side) => new THREE.MeshBasicMaterial({ color: '#6ff0d0', transparent: true, opacity: o, depthWrite: false, side, blending: THREE.AdditiveBlending, fog: false }), g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true), mk(0.3, THREE.DoubleSide)), new THREE.Mesh(new THREE.CylinderGeometry(1, 0.93, 0.02, 72, 1, true), mk(0.9, THREE.DoubleSide)), new THREE.Mesh(new THREE.CylinderGeometry(1, 0.97, 0.03, 72, 1, true), Object.assign(mk(0.4, THREE.DoubleSide), { depthTest: false }))); g.children[1].position.y = 0.03; this.wave = g; this.scene.add(g); }
    this.wave.position.set(x, 0, z); this.waveR = 0.3; this.waveMax = R; this.wave.visible = true;
  }
  stepPulse(dt) {
    if (!this.wave?.visible) return; this.waveR += dt * SCAN_V; const k = this.waveR / this.waveMax; if (k >= 1) { this.wave.visible = false; return; } const [a, b, w] = this.wave.children, f = Math.min(1, (1 - k) * 2.5);
    a.scale.set(this.waveR, 0.5, this.waveR); a.position.y = 0.25; a.material.opacity = 0.34 * f; b.scale.set(this.waveR, 4, this.waveR); b.material.opacity = 0.9 * f; w.position.y = 0.04; w.scale.set(this.waveR, 5, this.waveR); w.material.opacity = 0.4 * f; // w 隔著牆也看得見
  }
  updateShards(dt) { const m = new THREE.Matrix4(); this.shards = this.shards.filter((s) => (s.l -= dt) > 0); this.shards.forEach((s, i) => { s.v.y -= 11 * dt; s.p.addScaledVector(s.v, dt); if (s.p.y < 0.03) { s.p.y = 0.03; s.v.multiplyScalar(0.4); s.v.y *= -0.3; } const k = s.k * Math.min(1, s.l * 2); m.makeScale(k, k, k).setPosition(s.p); this.sm.setMatrixAt(i, m); this.sm.setColorAt(i, s.c); }); this.sm.count = this.shards.length; this.sm.instanceMatrix.needsUpdate = true; if (this.sm.instanceColor) this.sm.instanceColor.needsUpdate = true; }
}
