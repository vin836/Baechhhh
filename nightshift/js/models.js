// 所有 3D 模型都用基本形狀拼成，再合併成一個帶頂點顏色的網格（畫起來很省）。
import * as THREE from '../vendor/three.min.js';
import { COLORS } from './data.js';
export const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
export const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const GLOW = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });
const M4 = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(1, 1, 1), COL = new THREE.Color();

/** 合併零件：[geometry, 顏色, x, y, z, rx, ry, rz] */
export function bake(parts) {
  const pos = [], nor = [], col = [];
  for (const [g0, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(); g.applyMatrix4(M4.compose(P3.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S3)); g.computeVertexNormals();
    COL.set(c); const a = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < a.length; i++) { pos.push(a[i]); nor.push(n[i]); } for (let i = 0; i < a.length / 3; i++) col.push(COL.r, COL.g, COL.b); g.dispose(); g0.dispose();
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
}
export const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cy = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), Sp = (r, n = 10) => new THREE.SphereGeometry(r, n, Math.max(5, n - 3)), Co = (r, h, n = 10) => new THREE.ConeGeometry(r, h, n), To = (r, t, n = 14) => new THREE.TorusGeometry(r, t, 6, n);
const Lathe = (pts, n = 12) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const mesh = (parts, m = MAT) => new THREE.Mesh(bake(parts), m);
export function canvasTex(w, h, draw, smooth = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (!smooth) t.magFilter = THREE.NearestFilter; return t; }

// ---------- 貨物（原點在中心） ----------
const LOOT = {
  mug: () => [[Cy(0.085, 0.075, 0.17, 12), '#d8e6e8'], [Cy(0.07, 0.07, 0.01, 12), '#4b2f20', 0, 0.082], [To(0.045, 0.014, 10), '#d8e6e8', 0.1, 0, 0]],
  radio: () => [[B(0.42, 0.24, 0.16), '#8c4a32', 0, -0.02], [B(0.2, 0.17, 0.01), '#e2cf9d', -0.08, -0.02, 0.085], [Cy(0.035, 0.035, 0.03), '#e8c15a', 0.13, 0.03, 0.09, 1.57], [Cy(0.025, 0.025, 0.03), '#e8c15a', 0.13, -0.06, 0.09, 1.57], [B(0.34, 0.03, 0.03), '#5e2f20', 0, 0.125]],
  vase: () => [[Lathe([[0, -0.25], [0.08, -0.25], [0.15, -0.08], [0.13, 0.08], [0.06, 0.16], [0.1, 0.25], [0.08, 0.25]], 14), '#3f78b8'], [Cy(0.152, 0.152, 0.035, 14), '#eef3f5', 0, -0.06], [Cy(0.1, 0.1, 0.02, 14), '#eef3f5', 0, 0.24]],
  cat: () => [[Sp(0.15, 12), '#f3ead6', 0, -0.07], [Sp(0.13, 12), '#f3ead6', 0, 0.11], [Co(0.05, 0.08, 4), '#f3ead6', -0.08, 0.24], [Co(0.05, 0.08, 4), '#f3ead6', 0.08, 0.24], [Cy(0.035, 0.035, 0.2, 8), '#f3ead6', 0.14, 0.12, 0.03], [Cy(0.12, 0.12, 0.025, 12), '#c93a2b', 0, 0.02], [Sp(0.028, 8), '#efc24a', 0, 0.01, 0.12], [B(0.1, 0.12, 0.02), '#efc24a', -0.04, -0.09, 0.145], [Sp(0.016, 6), '#1b1b1b', -0.045, 0.13, 0.118], [Sp(0.016, 6), '#1b1b1b', 0.045, 0.13, 0.118], [Sp(0.014, 6), '#e2796b', 0, 0.1, 0.13], [Cy(0.15, 0.16, 0.04, 14), '#a02e22', 0, -0.2]],
  trophy: () => [[B(0.2, 0.09, 0.2), '#3b2a22', 0, -0.185], [Cy(0.02, 0.05, 0.14), '#e3b23c', 0, -0.07], [Cy(0.12, 0.05, 0.18, 12), '#f0c44e', 0, 0.09], [To(0.06, 0.013, 10), '#e3b23c', -0.12, 0.1], [To(0.06, 0.013, 10), '#e3b23c', 0.12, 0.1], [Sp(0.03, 8), '#f0c44e', 0, 0.2]],
  globe: () => [[Cy(0.1, 0.13, 0.04, 12), '#5e3a25', 0, -0.23], [Cy(0.015, 0.015, 0.1), '#d9b45c', 0, -0.17], [Sp(0.16, 14), '#3a86b4', 0, 0.03], [Sp(0.09, 8), '#6ea35a', 0.07, 0.08, 0.06], [Sp(0.08, 8), '#6ea35a', -0.08, 0, 0.05], [To(0.18, 0.009, 18), '#d9b45c', 0, 0.03, 0, 0, 0, 0.4]],
  doll: () => [[Co(0.13, 0.26, 10), '#b84b6e', 0, -0.09], [Sp(0.1, 12), '#efd3bd', 0, 0.1], [Sp(0.108, 10), '#33231d', 0, 0.125, -0.022], [Sp(0.018, 6), '#111', -0.038, 0.1, 0.092], [Sp(0.018, 6), '#111', 0.038, 0.1, 0.092], [B(0.04, 0.012, 0.01), '#a3323a', 0, 0.055, 0.092], [Cy(0.02, 0.02, 0.15, 6), '#efd3bd', -0.11, -0.03, 0, 0, 0, -0.7], [Cy(0.02, 0.02, 0.15, 6), '#efd3bd', 0.11, -0.03, 0, 0, 0, 0.7], [Co(0.03, 0.06, 4), '#e4c14f', 0, 0.21]],
  jar: () => [[Cy(0.12, 0.12, 0.32, 14), '#a9cf9f', 0, -0.04], [Cy(0.125, 0.125, 0.05, 14), '#2e3b3a', 0, 0.15], [Sp(0.065, 8), '#e6d8b8', 0, -0.05, 0.075], [Sp(0.03, 8), '#30231d', 0, -0.05, 0.13], [B(0.12, 0.07, 0.01), '#efe7cf', 0, -0.15, 0.12]],
  micro: () => [[B(0.2, 0.04, 0.28), '#2d3338', 0, -0.21], [B(0.06, 0.32, 0.06), '#e8e8e2', 0, -0.05, -0.1], [Cy(0.035, 0.035, 0.24, 10), '#2d3338', 0, 0.1, 0.02, 0.5], [Cy(0.045, 0.045, 0.05, 10), '#111', 0, 0.21, -0.04, 0.5], [B(0.14, 0.015, 0.14), '#444c52', 0, -0.09, 0.05], [Cy(0.03, 0.03, 0.05), '#c9a14a', 0.05, -0.02, -0.1, 0, 0, 1.57]],
  clock: () => [[B(0.32, 0.54, 0.2), '#6b3d22', 0, -0.03], [Co(0.24, 0.12, 4), '#58301a', 0, 0.26, 0, 0, 0.785], [Cy(0.11, 0.11, 0.02, 16), '#f1e7cc', 0, 0.09, 0.105, 1.57], [B(0.01, 0.08, 0.01), '#111', 0, 0.12, 0.12], [B(0.06, 0.01, 0.01), '#111', 0.025, 0.09, 0.12], [Cy(0.045, 0.045, 0.015, 12), '#e1b64a', 0, -0.16, 0.105, 1.57]],
  type: () => [[B(0.44, 0.1, 0.38), '#33474a', 0, -0.08], [B(0.4, 0.1, 0.16), '#29393c', 0, 0.02, -0.1], [Cy(0.035, 0.035, 0.46, 10), '#111', 0, 0.09, -0.1, 0, 0, 1.57], [B(0.24, 0.14, 0.01), '#f2ecd9', 0, 0.12, -0.12, -0.2], ...[-1, 0, 1].flatMap((r) => [-3, -2, -1, 0, 1, 2, 3].map((c) => [Cy(0.018, 0.018, 0.02, 6), '#efe6cd', c * 0.05, -0.02 - r * 0.012, 0.1 + r * 0.045]))],
  paint: () => [[B(1.1, 0.8, 0.05), '#b98a34'], [B(0.94, 0.64, 0.02), '#42606b', 0, 0, 0.022], [B(0.94, 0.24, 0.022), '#5f6c43', 0, -0.2, 0.023], [Sp(0.09, 10), '#efe0c3', 0.08, 0.08, 0.0], [B(0.2, 0.26, 0.024), '#5b2532', 0.08, -0.12, 0.024], [Sp(0.05, 8), '#e9c55b', -0.32, 0.2, 0.01]],
  tv: () => [[B(0.72, 0.54, 0.46), '#6b4a34', 0, 0.02, -0.04], [B(0.48, 0.4, 0.02), '#23322f', -0.08, 0.02, 0.2], [Cy(0.035, 0.035, 0.03), '#d8c9a3', 0.27, 0.14, 0.2, 1.57], [Cy(0.035, 0.035, 0.03), '#d8c9a3', 0.27, 0.03, 0.2, 1.57], [B(0.1, 0.12, 0.01), '#3b281c', 0.27, -0.12, 0.195], [B(0.6, 0.04, 0.4), '#3b281c', 0, -0.27, -0.04]],
  ecg: () => [[B(0.52, 0.5, 0.42), '#dfe5e2', 0, -0.15], [B(0.46, 0.34, 0.3), '#c4d0cd', 0, 0.28], [B(0.34, 0.22, 0.02), '#0f2a20', 0, 0.3, 0.155], [B(0.28, 0.012, 0.01), '#59e08a', 0, 0.3, 0.17], [B(0.02, 0.1, 0.01), '#59e08a', 0.03, 0.32, 0.17], ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [Cy(0.05, 0.05, 0.05), '#222', a * 0.22, -0.44, b * 0.17, 1.57])), [B(0.4, 0.04, 0.02), '#d8432e', 0, -0.02, 0.215]],
  statue: () => [[B(0.52, 0.22, 0.46), '#4a4742', 0, -0.46], [Cy(0.2, 0.25, 0.42, 10), '#8a6a3b', 0, -0.14], [B(0.52, 0.2, 0.26), '#8a6a3b', 0, 0.1], [Cy(0.07, 0.08, 0.1), '#96753f', 0, 0.24], [Sp(0.15, 12), '#96753f', 0, 0.4], [B(0.3, 0.03, 0.05), '#5a4526', 0, 0.42, 0.13], [B(0.12, 0.03, 0.03), '#5a4526', 0, 0.33, 0.14]],
  organ: () => [[B(1.25, 0.9, 0.4), '#5a2f1e', 0, 0.03, -0.08], [B(1.2, 0.08, 0.3), '#6d3b26', 0, -0.02, 0.14], [B(1.08, 0.03, 0.14), '#f3eedd', 0, 0.03, 0.2], ...Array.from({ length: 14 }, (_, i) => [B(0.03, 0.03, 0.08), '#161616', -0.49 + i * 0.075, 0.055, 0.17]), [B(1.25, 0.06, 0.5), '#3f2014', 0, -0.47], [B(0.4, 0.26, 0.02), '#f0e8d0', 0, 0.28, 0.13, -0.15]],
  cash: () => [[B(0.21, 0.07, 0.12), '#6f9a72'], [B(0.05, 0.075, 0.125), '#efe6cd'], [B(0.2, 0.004, 0.11), '#8fbf90', 0, 0.037]],
  watch: () => [[Cy(0.065, 0.065, 0.03, 16), '#e3b23c'], [Cy(0.052, 0.052, 0.032, 16), '#f8f1dc'], [Cy(0.012, 0.012, 0.03), '#e3b23c', 0, 0, -0.075, 1.57], [To(0.02, 0.005, 10), '#e3b23c', 0, 0, -0.1, 1.57], [B(0.006, 0.034, 0.03), '#222', 0, 0.001, -0.014]],
  safe: () => [[B(0.7, 0.76, 0.62), '#3e5a52'], [B(0.58, 0.62, 0.04), '#4d6f65', 0, 0, 0.31], [Cy(0.09, 0.09, 0.05, 14), '#c9cfcb', 0.06, 0.05, 0.34, 1.57], [B(0.05, 0.2, 0.05), '#c9cfcb', -0.18, 0, 0.35], ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [Cy(0.05, 0.05, 0.05), '#222', a * 0.27, -0.38, b * 0.24]))],
};
/** 斗櫃上排的三個抽屜（會滑出來） */
export const drawerParts = (look) => { const c = look === 'hosp' ? '#aebbb8' : '#8a6042', d = look === 'hosp' ? '#7d8a87' : '#4a2f1e'; return [-0.46, 0, 0.46].flatMap((x) => [[B(0.43, 0.27, 0.025), c, x, 0.51, 0.238], [B(0.12, 0.025, 0.03), '#e1b64a', x, 0.53, 0.262], [B(0.38, 0.015, 0.36), d, x, 0.4, 0.05], [B(0.015, 0.18, 0.36), d, x - 0.185, 0.48, 0.05], [B(0.015, 0.18, 0.36), d, x + 0.185, 0.48, 0.05], [B(0.38, 0.18, 0.015), d, x, 0.48, -0.13]]); };
const geoCache = {};
export function lootMesh(k) { return new THREE.Mesh((geoCache[k] ||= bake(LOOT[k]())), MAT); }
export function bellMesh() { return new THREE.Mesh((geoCache.bell ||= bake([[Cy(0.1, 0.1, 0.06, 14), '#d8432e', 0, 0, 0, 1.57], [Cy(0.085, 0.085, 0.062, 14), '#f4ecd6', 0, 0, 0.002, 1.57], [Sp(0.045, 8), '#e1b64a', -0.06, 0.11], [Sp(0.045, 8), '#e1b64a', 0.06, 0.11], [B(0.01, 0.05, 0.01), '#111', 0, 0.02, 0.036]])), MAT); }
export function cartMesh() {
  const m = '#ffb52e', d = '#2c3437', bars = []; for (const s of [-1, 1]) { for (let i = -3; i <= 3; i++) bars.push([B(0.02, 0.44, 0.02), m, s * 0.38, 0.48, i * 0.2]); for (const y of [0.3, 0.72]) bars.push([B(0.035, 0.035, 1.25), m, s * 0.38, y]); for (let i = -1; i <= 1; i++) bars.push([B(0.02, 0.44, 0.02), m, i * 0.19, 0.48, s * 0.61]); for (const y of [0.3, 0.72]) bars.push([B(0.78, 0.035, 0.035), m, 0, y, s * 0.61]); for (const e of [-1, 1]) bars.push([Cy(0.09, 0.09, 0.05, 12), d, s * 0.3, 0.09, e * 0.48, 0, 0, 1.57]); }
  return mesh([...bars, [B(0.76, 0.05, 1.23), '#59666a', 0, 0.22], [B(0.7, 0.05, 0.05), '#d8432e', 0, 0.86, 0.72], [B(0.03, 0.16, 0.12), m, -0.33, 0.8, 0.67], [B(0.03, 0.16, 0.12), m, 0.33, 0.8, 0.67]]);
}

// ---------- 玩家：紙箱頭人 ----------
const faceTex = (c, dead) => canvasTex(64, 64, (g) => {
  g.fillStyle = '#c4935a'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(90,55,20,.12)'; for (let y = 0; y < 64; y += 6) g.fillRect(0, y, 64, 2); g.fillStyle = c; g.fillRect(0, 0, 64, 7); g.strokeStyle = g.fillStyle = '#21160e'; g.lineWidth = 4; g.lineCap = 'round';
  if (dead) for (const x of [18, 46]) { g.beginPath(); g.moveTo(x - 6, 22); g.lineTo(x + 6, 34); g.moveTo(x + 6, 22); g.lineTo(x - 6, 34); g.stroke(); } else for (const x of [18, 46]) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, 28, 9, 11, 0, 0, 7); g.fill(); g.fillStyle = '#21160e'; g.beginPath(); g.arc(x, 30, 4.6, 0, 7); g.fill(); }
  g.beginPath(); if (dead) g.arc(32, 54, 7, 3.4, 6); else g.arc(32, 43, 8, 0.4, 2.7); g.stroke();
}, false);
const HAT = [() => null, () => [[Sp(0.2, 12), '#ffd23e', 0, 0, 0], [Cy(0.27, 0.27, 0.02, 14), '#ffd23e', 0, 0, 0.03]], () => [[Cy(0.2, 0.18, 0.12, 8), '#f2c230', 0, 0.06], ...[0, 1, 2, 3, 4, 5].map((i) => [Co(0.05, 0.12, 4), '#f2c230', Math.cos(i * 1.047) * 0.17, 0.17, Math.sin(i * 1.047) * 0.17])], () => [[Sp(0.07, 8), '#4a9c5b', 0, 0.02], [Cy(0.012, 0.012, 0.16, 6), '#e8d9a8', 0, 0.12], [B(0.42, 0.015, 0.06), '#e8d9a8', 0, 0.2, 0, 0, 0.5, 0.08]], () => [[Co(0.15, 0.4, 12), '#f06a28', 0, 0.2], [Cy(0.105, 0.125, 0.07, 12), '#f7f3ea', 0, 0.17], [B(0.34, 0.03, 0.34), '#f06a28']], () => [[Co(0.14, 0.34, 12), '#c94f9c', 0, 0.17], [Sp(0.045, 8), '#ffe06b', 0, 0.35]], () => [[To(0.17, 0.02, 20), '#fff3a0', 0, 0.16, 0, 1.57]]];
export function boxHead(slot, dead, hat = 0) {
  const g = new THREE.Group(), side = new THREE.MeshLambertMaterial({ color: '#b98650' }), face = new THREE.MeshLambertMaterial({ map: faceTex(COLORS[slot], dead) });
  const b = new THREE.Mesh(B(0.44, 0.4, 0.44), [side, side, side, side, side, face]); g.add(b); // 正面朝 -z
  g.lids = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 0.22, 0.2, 0); const f = new THREE.Mesh(B(0.215, 0.012, 0.43), new THREE.MeshLambertMaterial({ color: '#cf9d63' })); f.position.x = -s * 0.108; p.add(f); g.add(p); return p; });
  const h = HAT[hat]?.(); if (h) { const m = mesh(h); m.position.y = 0.21; g.add(m); g.hat = m; }
  g.talk = (v) => { g.lids[0].rotation.z = v * 1.9; g.lids[1].rotation.z = -v * 1.9; if (g.hat) g.hat.position.y = 0.21 + v * 0.14; }; return g;
}
export function playerModel(slot, hat) {
  const c = COLORS[slot], g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  body.add(mesh([[new THREE.CapsuleGeometry(0.24, 0.3, 4, 10), '#33424a', 0, 0.72], [Cy(0.255, 0.265, 0.3, 12), c, 0, 0.78], [Cy(0.262, 0.27, 0.05, 12), '#f3f0d8', 0, 0.74], [B(0.06, 0.3, 0.02), '#f3f0d8', -0.13, 0.8, -0.235], [B(0.06, 0.3, 0.02), '#f3f0d8', 0.13, 0.8, -0.235]]));
  const limb = (x, y, h, r, col, end) => { const p = new THREE.Group(); p.position.set(x, y, 0); p.add(mesh([[Cy(r, r * 0.9, h, 8), col, 0, -h / 2], [Sp(r * 1.35, 8), end, 0, -h, -0.03]])); return p; };
  g.legs = [-1, 1].map((s) => { const l = limb(s * 0.12, 0.46, 0.38, 0.075, '#28343b', '#1a1f22'); g.add(l); return l; }); g.arms = [-1, 1].map((s) => { const a = limb(s * 0.29, 0.98, 0.38, 0.06, '#33424a', '#efe6d0'); body.add(a); return a; });
  g.head = boxHead(slot, false, hat); g.head.position.y = 1.36; body.add(g.head); g.body = body; g.ph = 0;
  const lamp = new THREE.Mesh(Cy(0.05, 0.07, 0.04, 10), GLOW('#fff3c4')); lamp.rotation.x = Math.PI / 2; lamp.position.set(0.17, 1, -0.27); body.add(lamp); g.lamp = lamp;
  g.anim = (dt, s) => { // s: {spd, crouch, light, hold, v, pitch}
    g.ph += dt * (3 + s.spd * 2.4); const a = Math.min(1, s.spd / 3) * 0.75; g.legs[0].rotation.x = Math.sin(g.ph) * a; g.legs[1].rotation.x = -Math.sin(g.ph) * a;
    const cr = (g.cr = (g.cr || 0) + ((s.crouch ? 1 : 0) - (g.cr || 0)) * Math.min(1, dt * 12)); body.position.y = -cr * 0.42 + Math.abs(Math.sin(g.ph)) * a * 0.06; body.rotation.x = -cr * 0.25; g.legs.forEach((l) => { l.scale.y = 1 - cr * 0.55; l.position.y = 0.46 - cr * 0.22; });
    const up = s.hold ? 1.35 + s.pitch * 0.6 : 0; g.arms.forEach((q, i) => { const t = s.hold ? up : (i ? 1 : -1) * Math.sin(g.ph) * a * 0.8; q.rotation.x += (t - q.rotation.x) * Math.min(1, dt * 14); });
    g.head.rotation.x = s.pitch * 0.7 + cr * 0.25; g.tv = (g.tv || 0) + (s.v / 9 - (g.tv || 0)) * Math.min(1, dt * 18); g.head.talk(g.tv); lamp.visible = s.light;
  };
  return g;
}

// ---------- 怪物（正面一律朝 -z） ----------
export const MODEL = {
  guard() { // 探照燈頭
    const g = new THREE.Group(), body = mesh([[B(0.46, 0.72, 0.26), '#27303f', 0, 1.25], [B(0.5, 0.1, 0.3), '#1a2029', 0, 0.9], [Cy(0.05, 0.05, 0.02), '#e1b64a', 0.12, 1.45, -0.14, 1.57], [Cy(0.045, 0.045, 0.3, 8), '#50555c', 0, 1.74], [B(0.6, 0.12, 0.28), '#323d50', 0, 1.58]]); g.add(body);
    const limb = (x, y, h, r, c, c2) => { const p = new THREE.Group(); p.position.set(x, y, 0); p.add(mesh([[B(r * 2, h, r * 2), c, 0, -h / 2], [B(r * 2.3, 0.1, r * 3), c2, 0, -h, -0.03]])); g.add(p); return p; };
    const L = [limb(-0.13, 0.88, 0.82, 0.075, '#1f2733', '#0f1317'), limb(0.13, 0.88, 0.82, 0.075, '#1f2733', '#0f1317')], A = [limb(-0.33, 1.58, 0.72, 0.06, '#27303f', '#d9d4c4'), limb(0.33, 1.58, 0.72, 0.06, '#27303f', '#d9d4c4')];
    const h = new THREE.Group(); h.position.y = 1.98; h.add(mesh([[Cy(0.26, 0.18, 0.34, 14), '#6a7178', 0, 0, 0, -1.57], [To(0.26, 0.03, 16), '#3b4147', 0, 0, -0.17], [B(0.36, 0.06, 0.2), '#1a2029', 0, 0.26, 0.02]])); const lens = new THREE.Mesh(Cy(0.23, 0.23, 0.03, 16), GLOW('#ffe9a8')); lens.rotation.x = Math.PI / 2; lens.position.z = -0.17; h.add(lens); g.add(h); g.lamp = true;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); cone.rotation.x = Math.PI / 2 - 0.1; cone.position.set(0, 1.7, -3.2); g.add(cone);
    g.anim = (dt, s, t) => { g.ph = (g.ph || 0) + dt * s.spd * 2.5; const a = Math.min(0.7, s.spd * 0.2); L[0].rotation.x = Math.sin(g.ph) * a; L[1].rotation.x = -L[0].rotation.x; A[0].rotation.x = s.st === 1 ? 1.4 : -L[0].rotation.x; A[1].rotation.x = s.st === 1 ? 1.4 : L[0].rotation.x; h.rotation.y = s.stun ? Math.sin(t * 20) * 0.3 : s.st === 2 ? Math.sin(t * 3) * 0.5 : 0; h.rotation.x = s.stun ? -0.6 : 0; const red = s.st === 1; lens.material.color.set(red ? '#ff4a33' : s.sus > 0.25 ? '#ffb52e' : '#ffe9a8'); cone.material.color.set(red ? '#ff5a3c' : '#ffe2a0'); cone.visible = lens.visible = !s.stun; }; return g;
  },
  ear() { // 留聲機喇叭當耳朵，沒有眼睛
    const g = new THREE.Group(), b = new THREE.Group(); g.add(b); const sk = '#c9b9a6', dk = '#8f7f6e';
    b.add(mesh([[new THREE.CapsuleGeometry(0.24, 0.55, 4, 10), sk, 0, 0.72, 0.1, 1.45], [Sp(0.23, 12), sk, 0, 0.86, -0.42], [B(0.26, 0.05, 0.2), '#5a1f22', 0, 0.76, -0.56], ...[-2, -1, 0, 1, 2].map((i) => [Co(0.02, 0.07, 4), '#f1ead8', i * 0.045, 0.8, -0.63, 3.14]), ...[-1, 0, 1].map((i) => [Sp(0.06, 6), dk, 0, 0.95, 0.05 + i * 0.2])]));
    const horns = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 0.16, 0.98, -0.4); p.add(mesh([[Lathe([[0.02, 0], [0.04, 0.12], [0.09, 0.26], [0.2, 0.36], [0.31, 0.4]], 14), '#c08a2e'], [Lathe([[0.3, 0.395], [0.18, 0.35], [0.07, 0.24], [0.02, 0.1]], 14), '#57301a']])); p.rotation.z = -s * 0.65; b.add(p); return p; });
    const L = [[-0.2, -0.28], [0.2, -0.28], [-0.2, 0.36], [0.2, 0.36]].map(([x, z]) => { const p = new THREE.Group(); p.position.set(x, 0.66, z); p.add(mesh([[Cy(0.05, 0.035, 0.62, 7), sk, 0, -0.31], [Sp(0.06, 6), dk, 0, -0.62, -0.03]])); g.add(p); return p; });
    g.anim = (dt, s, t) => { g.ph = (g.ph || 0) + dt * s.spd * 3.4; const a = Math.min(0.9, s.spd * 0.25); L.forEach((l, i) => { l.rotation.x = Math.sin(g.ph + (i % 3 ? Math.PI : 0)) * a; }); horns.forEach((h, i) => { h.rotation.y = Math.sin(t * (s.st ? 14 : 1.7) + i * 2) * (s.st ? 0.25 : 0.7); h.scale.setScalar(s.st ? 1.2 : 1); }); b.position.y = Math.abs(Math.sin(g.ph)) * 0.05; b.rotation.z = s.stun ? Math.sin(t * 18) * 0.15 : 0; }; return g;
  },
  dummy() {
    const c = '#ded5c6', j = '#9a8f80', g = new THREE.Group(); g.add(mesh([[Cy(0.02, 0.02, 0.5), '#4a4a4a', 0, 0.25], [Cy(0.22, 0.24, 0.04, 14), '#33383a', 0, 0.02], [Cy(0.17, 0.13, 0.2, 12), c, 0, 0.93], [Cy(0.2, 0.14, 0.42, 12), c, 0, 1.22], [Sp(0.05, 8), j, 0, 1.47], [Cy(0.05, 0.05, 0.08), c, 0, 1.5], [Sp(0.13, 14), c, 0, 1.68], [Cy(0.07, 0.05, 0.42, 8), c, -0.09, 0.65], [Cy(0.07, 0.05, 0.42, 8), c, 0.09, 0.65], [Sp(0.06, 8), j, -0.23, 1.38], [Sp(0.06, 8), j, 0.23, 1.38]]));
    const A = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 0.25, 1.38, 0); p.add(mesh([[Cy(0.045, 0.035, 0.32, 8), c, 0, -0.17], [Sp(0.045, 8), j, 0, -0.34], [Cy(0.035, 0.028, 0.28, 8), c, 0, -0.5], [B(0.05, 0.12, 0.025), c, 0, -0.68]])); g.add(p); return p; });
    let last = 0; g.anim = (dt, s, t) => { if (s.st === 1 && t - last > 0.12) { last = t; A[0].rotation.x = 1.2 + Math.random() * 0.8; A[1].rotation.x = 1.2 + Math.random() * 0.8; A[0].rotation.z = Math.random() * 0.4; g.children[0].rotation.z = (Math.random() - 0.5) * 0.18; } }; return g;
  },
  rat() {
    const f = '#4a443f', g = new THREE.Group(), b = new THREE.Group(); g.add(b); b.add(mesh([[Sp(0.2, 10), f, 0, 0.2, 0.05], [Sp(0.13, 10), f, 0, 0.27, -0.2], [Co(0.07, 0.14, 8), f, 0, 0.25, -0.33, -1.57], [Sp(0.022, 6), '#e2796b', 0, 0.25, -0.4], [Sp(0.06, 8), '#b98d86', -0.1, 0.38, -0.16], [Sp(0.06, 8), '#b98d86', 0.1, 0.38, -0.16], [B(0.25, 0.055, 0.06), '#141414', 0, 0.3, -0.28], [Sp(0.018, 6), '#fff', -0.05, 0.305, -0.315], [Sp(0.018, 6), '#fff', 0.05, 0.305, -0.315], [Cy(0.015, 0.008, 0.45, 6), '#b98d86', 0, 0.12, 0.42, 1.3]]));
    g.anim = (dt, s) => { g.ph = (g.ph || 0) + dt * s.spd * 6; b.position.y = Math.abs(Math.sin(g.ph)) * 0.06; b.rotation.z = Math.sin(g.ph) * 0.08 + (s.stun ? 1.4 : 0); }; return g;
  },
  fake() {
    const g = new THREE.Group(), v = lootMesh('vase'); v.position.y = 0.26; g.add(v); const x = mesh([[B(0.2, 0.05, 0.04), '#3a0f14', 0, 0.3, -0.135], ...[-2, -1, 0, 1, 2].flatMap((i) => [[Co(0.018, 0.06, 4), '#fff8e0', i * 0.04, 0.31, -0.16, 3.14], [Co(0.018, 0.05, 4), '#fff8e0', i * 0.04, 0.265, -0.155]]), [Sp(0.045, 8), '#fff', -0.06, 0.4, -0.1], [Sp(0.045, 8), '#fff', 0.06, 0.4, -0.1], [Sp(0.02, 6), '#a01818', -0.06, 0.4, -0.142], [Sp(0.02, 6), '#a01818', 0.06, 0.4, -0.142], [Cy(0.02, 0.02, 0.14, 6), '#2a4f7c', -0.07, 0], [Cy(0.02, 0.02, 0.14, 6), '#2a4f7c', 0.07, 0]]); g.add(x);
    g.anim = (dt, s, t) => { x.visible = s.st > 0; g.children[0].rotation.z = s.st === 1 ? Math.sin(t * 40) * 0.12 : 0; const h = s.st === 2 ? Math.abs(Math.sin(t * 11)) * 0.25 + 0.06 : 0; v.position.y = 0.26 + h; x.position.y = h; }; return g;
  },
  ghost() {
    const g = new THREE.Group(), w = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.82, emissive: '#5a7a8a', emissiveIntensity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(bake([[Lathe([[0.42, 0.15], [0.3, 0.7], [0.18, 1.15], [0.2, 1.3], [0.08, 1.42]], 12), '#e6edf0'], [Sp(0.16, 12), '#f2efe8', 0, 1.55], [Cy(0.04, 0.03, 0.6, 7), '#e6edf0', -0.2, 1.12, -0.24, 1.1], [Cy(0.04, 0.03, 0.6, 7), '#e6edf0', 0.2, 1.12, -0.24, 1.1]]), w));
    g.add(mesh([[Sp(0.185, 12), '#0c0d10', 0, 1.6, 0.03], [B(0.34, 0.85, 0.12), '#0c0d10', 0, 1.2, 0.13], [B(0.09, 0.62, 0.05), '#0c0d10', -0.11, 1.32, -0.14], [B(0.07, 0.55, 0.05), '#0c0d10', 0.12, 1.34, -0.14], ...[-1, 1].flatMap((s) => [-1, 0, 1].map((i) => [Co(0.012, 0.07, 4), '#c91f2c', s * 0.2 + i * 0.022, 0.98, -0.55, -1.57]))])); const eye = new THREE.Mesh(Sp(0.025, 6), GLOW('#ff3b30')); eye.position.set(0.02, 1.56, -0.15); g.add(eye);
    g.anim = (dt, s, t) => { g.children[0].position.y = g.children[1].position.y = Math.sin(t * 1.6) * 0.09 + 0.12; eye.position.y = 1.68 + Math.sin(t * 1.6) * 0.09; eye.visible = s.st === 1; g.rotation.z = Math.sin(t * 0.9) * 0.06; }; return g;
  },
};

// ---------- 家具（原點在地板中央，正面朝 +z） ----------
const wood = '#7a5236', wood2 = '#5d3d28', steel = '#8b979b', white = '#cfd6d2';
const legs = (w, d, h, c, t = 0.05) => [-1, 1].flatMap((a) => [-1, 1].map((b) => [B(t, h, t), c, a * (w / 2 - t), h / 2, b * (d / 2 - t)]));
const PROP = {
  cabinet: (L) => { const c = L === 'hosp' ? white : wood; return [[B(1.1, 1.95, 0.48), c, 0, 0.975], [B(0.5, 1.75, 0.03), L === 'hosp' ? '#aebbb8' : wood2, -0.27, 1, 0.245], [B(0.5, 1.75, 0.03), L === 'hosp' ? '#aebbb8' : wood2, 0.27, 1, 0.245], [Sp(0.025, 6), '#d9b45c', -0.05, 1, 0.27], [Sp(0.025, 6), '#d9b45c', 0.05, 1, 0.27]]; },
  shelf: (L, r) => [[B(0.05, 1.5, 0.42), wood2, -0.72, 0.75], [B(0.05, 1.5, 0.42), wood2, 0.72, 0.75], [B(1.5, 1.5, 0.03), wood2, 0, 0.75, -0.19], ...[0.06, 0.52, 0.99, 1.47].map((y) => [B(1.46, 0.05, 0.42), wood, 0, y]), ...[0.09, 0.55, 1.02].flatMap((y) => Array.from({ length: 7 }, (_, i) => { const h = 0.2 + r() * 0.14; return r() < 0.25 ? null : [B(0.07 + r() * 0.07, h, 0.22), ['#7f3b34', '#38606b', '#8b7a45', '#4f5f43', '#c0b28e'][Math.floor(r() * 5)], -0.6 + i * 0.19, y + h / 2, 0, 0, 0, r() < 0.2 ? 0.2 : 0]; }).filter(Boolean))],
  low: (L) => { const c = L === 'hosp' ? white : wood; return [[B(1.4, 0.66, 0.44), c, 0, 0.36], [B(1.4, 0.05, 0.46), wood2, 0, 0.7], ...[-0.46, 0, 0.46].flatMap((x) => [[B(0.42, 0.26, 0.02), L === 'hosp' ? '#aebbb8' : '#8a6042', x, 0.51, 0.225], [B(0.42, 0.26, 0.02), L === 'hosp' ? '#aebbb8' : '#8a6042', x, 0.22, 0.225], [B(0.12, 0.02, 0.03), '#c9cfcb', x, 0.51, 0.245]])]; },
  desk: (L) => L === 'school' ? [[B(1.5, 0.05, 0.8), '#a5835a', 0, 0.755], ...legs(1.5, 0.8, 0.73, '#54705c', 0.04), [B(0.4, 0.04, 0.38), '#a5835a', 0, 0.46, 0.75], ...[-1, 1].map((s) => [B(0.03, 0.46, 0.34), '#54705c', s * 0.18, 0.23, 0.75])] : [[B(1.5, 0.06, 0.8), wood, 0, 0.75], ...legs(1.5, 0.8, 0.72, wood2, 0.06), [B(0.36, 0.2, 0.7), wood2, 0.5, 0.62]],
  table: () => [[B(1.7, 0.06, 1.1), wood, 0, 0.77], ...legs(1.7, 1.1, 0.74, wood2, 0.08)],
  bed: (L) => L === 'hosp' ? [[B(1, 0.14, 1.95), '#d8e2df', 0, 0.55], [B(1, 0.05, 1.95), steel, 0, 0.45], ...legs(1, 1.95, 0.45, steel, 0.04), [B(0.98, 0.5, 0.04), steel, 0, 0.75, -0.98], [B(0.6, 0.1, 0.32), '#f3f4ee', 0, 0.66, -0.75], [B(1.02, 0.02, 1), '#7fa9a4', 0, 0.63, 0.4]] : [[B(1.05, 0.14, 2), '#c9b99c', 0, 0.55], [B(1.05, 0.08, 2.05), wood2, 0, 0.44], ...legs(1.05, 2.05, 0.42, wood2, 0.07), [B(1.05, 0.5, 0.06), wood2, 0, 0.7, -1], [B(0.6, 0.1, 0.34), '#ece5d3', 0, 0.66, -0.74], [B(1.08, 0.03, 1.2), '#8a4b4b', 0, 0.62, 0.35]],
  sofa: () => [[B(1.9, 0.36, 0.8), '#6f4a3c', 0, 0.24], [B(1.9, 0.42, 0.2), '#7e5545', 0, 0.58, -0.32], [B(0.2, 0.36, 0.8), '#7e5545', -0.85, 0.44], [B(0.2, 0.36, 0.8), '#7e5545', 0.85, 0.44], [B(0.72, 0.12, 0.56), '#8d6150', -0.37, 0.47, 0.08], [B(0.72, 0.12, 0.56), '#8d6150', 0.37, 0.47, 0.08]],
  crate: () => [[B(0.76, 0.76, 0.76), '#9b7546', 0, 0.39], ...[-1, 1].flatMap((s) => [[B(0.8, 0.09, 0.8), '#7d5b33', 0, 0.4 + s * 0.355], [B(0.09, 0.8, 0.8), '#7d5b33', s * 0.355, 0.4]])],
  locker: (L) => { const c = L === 'hosp' ? '#a9b8b6' : '#5f7f86'; return [[B(0.95, 1.9, 0.48), c, 0, 0.95], ...(L === 'hosp' ? [0.35, 0.95, 1.55].map((y) => [B(0.86, 0.52, 0.03), '#c1cdca', 0, y, 0.245]) : [-0.31, 0, 0.31].map((x) => [B(0.28, 1.75, 0.03), '#6f939a', x, 0.95, 0.245])), ...(L === 'hosp' ? [0.35, 0.95, 1.55].map((y) => [B(0.2, 0.03, 0.05), '#333', 0, y, 0.27]) : [-0.31, 0, 0.31].flatMap((x) => [1.5, 1.56, 1.62].map((y) => [B(0.16, 0.015, 0.01), '#2f4246', x, y, 0.265])))]; },
  sink: () => [[B(1.5, 0.82, 0.58), '#9aa39c', 0, 0.41], [B(1.5, 0.05, 0.6), '#c8cfca', 0, 0.85], [B(0.5, 0.02, 0.36), '#5a6462', 0.3, 0.872], [Cy(0.02, 0.02, 0.24, 8), '#dfe5e2', 0.3, 0.98, -0.2], [B(0.03, 0.03, 0.16), '#dfe5e2', 0.3, 1.09, -0.13]],
  altar: () => [[B(1.6, 0.1, 0.6), '#8e2f22', 0, 1.1], [B(1.4, 1.02, 0.5), '#6d2218', 0, 0.52], [B(1.3, 0.16, 0.02), '#d9a93c', 0, 0.9, 0.26], [B(1.2, 0.9, 0.04), '#7d2a1e', 0, 1.6, -0.27], [B(0.7, 0.6, 0.02), '#d9a93c', 0, 1.62, -0.24], ...[-1, 1].flatMap((s) => [[Cy(0.03, 0.04, 0.22, 8), '#d9a93c', s * 0.62, 1.26], [Sp(0.045, 8), '#ff5038', s * 0.62, 1.4]])],
  plant: (L, r) => [[Cy(0.2, 0.15, 0.34, 10), '#a35a3a', 0, 0.17], ...Array.from({ length: 7 }, (_, i) => [Co(0.05, 0.75, 4), i % 2 ? '#4a5b34' : '#6a6a3a', Math.cos(i) * 0.12, 0.66, Math.sin(i) * 0.12, Math.sin(i) * 0.4, 0, -Math.cos(i) * 0.4])],
  gurney: () => [[B(0.7, 0.1, 1.9), '#b9c7c4', 0, 0.79], [B(0.75, 0.04, 1.95), steel, 0, 0.72], ...legs(0.7, 1.8, 0.7, steel, 0.035), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [Cy(0.06, 0.06, 0.04, 8), '#222', a * 0.32, 0.06, b * 0.85, 0, 0, 1.57])), [B(0.6, 0.05, 0.3), '#f3f4ee', 0, 0.86, -0.72]],
  chairs: (L) => [-0.6, 0, 0.6].flatMap((x) => [[B(0.5, 0.05, 0.45), L === 'apt' ? '#a83c2e' : '#3f7f86', x, 0.42], [B(0.5, 0.4, 0.04), L === 'apt' ? '#a83c2e' : '#3f7f86', x, 0.7, -0.22], [B(0.04, 0.4, 0.4), '#555', x - 0.2, 0.2], [B(0.04, 0.4, 0.4), '#555', x + 0.2, 0.2]]),
};
/** 回傳家具零件，rot 是 0～3（每次 90 度），由 view 合併成整張地圖 */
export function propParts(p, look, r) {
  const a = (p.rot * Math.PI) / 2, m = new THREE.Matrix4().makeRotationY(a).setPosition(p.x, 0, p.z), g = bake(PROP[p.k](look, r)); g.applyMatrix4(m); return g;
}
