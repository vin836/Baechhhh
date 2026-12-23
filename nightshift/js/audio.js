// 所有聲音都用程式合成，不需要音檔。at(p) 會依距離與左右方位調整音量。
let ctx, master, noiseBuf, muted = false, bed = null;
const ear = { x: 0, z: 0, yaw: 0 };
export function listener(x, z, yaw) { ear.x = x; ear.z = z; ear.yaw = yaw; }

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  if (!ctx) {
    ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6;
    const c = ctx.createDynamicsCompressor(); master.connect(c).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; }

// 依位置建立輸出節點：far 是聽得到的最遠距離
function out(p, far = 16) {
  if (!p) return { node: master, k: 1 };
  const dx = p[0] - ear.x, dz = p[2] - ear.z, d = Math.hypot(dx, dz); if (d > far) return null;
  const k = (1 - d / far) ** 1.7, pan = ctx.createStereoPanner(); pan.pan.value = d < 0.5 ? 0 : Math.max(-0.85, Math.min(0.85, ((dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d) * 0.9));
  pan.connect(master); return { node: pan, k };
}
function tone(o, f0, f1, dur, type = 'square', vol = 0.2, at = 0, vib = 0) {
  if (!ctx || !o) return; const t = ctx.currentTime + at, s = ctx.createOscillator(), g = ctx.createGain();
  s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur);
  if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f0 * 0.04; l.connect(lg).connect(s.frequency); l.start(t); l.stop(t + dur); }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * o.k, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(g).connect(o.node); s.start(t); s.stop(t + dur + 0.02);
}
function hiss(o, dur, freq, vol = 0.4, type = 'lowpass', at = 0, q = 0.8) {
  if (!ctx || !o) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol * o.k, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(o.node); s.start(t, Math.random(), dur + 0.02);
}
const R = (a, b) => a + Math.random() * (b - a);
const S = {
  step: (p, run) => { const o = out(p, run ? 15 : 9); hiss(o, 0.09, R(240, 420), run ? 0.5 : 0.24); tone(o, R(80, 100), 45, 0.07, 'sine', run ? 0.3 : 0.14); },
  land: (p) => { const o = out(p); hiss(o, 0.14, 300, 0.6); tone(o, 90, 40, 0.12, 'sine', 0.4); },
  jump: (p) => hiss(out(p, 8), 0.1, 900, 0.12, 'bandpass'),
  grab: (p) => { const o = out(p, 10); tone(o, 220, 330, 0.06, 'triangle', 0.14); hiss(o, 0.04, 2200, 0.1, 'highpass'); },
  drop: (p) => tone(out(p, 10), 250, 140, 0.08, 'triangle', 0.14),
  throw: (p) => hiss(out(p, 12), 0.22, 1500, 0.25, 'bandpass'),
  slip: (p) => tone(out(p, 10), 700, 220, 0.2, 'triangle', 0.12),
  thud: (p) => { const o = out(p, 16); hiss(o, 0.12, 360, 0.45); tone(o, 120, 55, 0.1, 'sine', 0.35); },
  hit: (p) => { const o = out(p, 20); hiss(o, 0.2, 700, 0.75); hiss(o, 0.12, 3800, 0.25, 'highpass'); tone(o, 150, 50, 0.16, 'sine', 0.5); },
  smash: (p) => { const o = out(p, 28); hiss(o, 0.5, 4200, 0.7, 'highpass'); for (let i = 0; i < 7; i++) tone(o, R(1800, 5200), R(900, 1700), R(0.06, 0.22), 'triangle', 0.13, i * 0.045); hiss(o, 0.2, 500, 0.8); },
  door: (p, open) => { const o = out(p, 16); hiss(o, 0.08, 500, 0.5, 'lowpass', open ? 0 : 0.18); tone(o, open ? 320 : 460, open ? 470 : 300, 0.28, 'sawtooth', 0.05, 0, 26); },
  stuck: (p) => { const o = out(p, 10); hiss(o, 0.05, 400, 0.5); hiss(o, 0.05, 400, 0.4, 'lowpass', 0.09); },
  ring: (p) => { const o = out(p, 30); for (let i = 0; i < 6; i++) tone(o, 2100 + (i % 2) * 340, 2100, 0.05, 'square', 0.12, i * 0.055); },
  bonk: (p) => { const o = out(p, 24); tone(o, 620, 590, 0.7, 'triangle', 0.5); tone(o, 1490, 1450, 0.5, 'sine', 0.25); hiss(o, 0.05, 2500, 0.5); },
  swing: (p) => hiss(out(p, 10), 0.18, 900, 0.3, 'bandpass'),
  heal: () => [440, 554, 659].forEach((f, i) => tone(out(), f, f, 0.16, 'sine', 0.18, i * 0.07)),
  revive: (p) => [330, 440, 554, 740].forEach((f, i) => tone(out(p, 40), f, f * 1.01, 0.22, 'triangle', 0.25, i * 0.09)),
  hurt: () => { hiss(out(), 0.2, 800, 0.9); tone(out(), 200, 70, 0.25, 'sawtooth', 0.3); },
  dead: (p) => { const o = out(p, 40); tone(o, 520, 60, 1, 'sawtooth', 0.25, 0, 9); hiss(o, 0.6, 400, 0.5); },
  hop: (p) => tone(out(p, 14), 180, 300, 0.1, 'triangle', 0.2),
  bite: (p) => { const o = out(p, 22); hiss(o, 0.16, 1300, 0.9, 'bandpass'); tone(o, 90, 40, 0.3, 'sawtooth', 0.5); },
  cry: (p) => { const o = out(p, 24); for (let i = 0; i < 4; i++) tone(o, 720 - i * 30, 480 - i * 20, 0.34, 'sawtooth', 0.14, i * 0.36, 7); },
  beep: (p) => { const o = out(p, 18); tone(o, 1200, 1200, 0.1, 'square', 0.12); tone(o, 1200, 1200, 0.1, 'square', 0.12, 0.25); },
  squeak: (p) => { const o = out(p, 18); for (let i = 0; i < 4; i++) tone(o, R(1500, 2100), R(2300, 2900), 0.07, 'square', 0.08, i * 0.08); },
  fake: (p) => { const o = out(p, 16); for (let i = 0; i < 5; i++) tone(o, 160 + i * 60, 200 + i * 60, 0.08, 'square', 0.16, i * 0.12); },
  steal: (p) => tone(out(p, 12), 900, 1500, 0.12, 'triangle', 0.1),
  // 每隻怪有自己的聲音，看不到也能分辨
  guardAlert: (p) => { const o = out(p, 34); tone(o, 1900, 2050, 0.5, 'square', 0.16, 0, 34); tone(o, 1900, 2150, 0.6, 'square', 0.18, 0.55, 34); },
  earAlert: (p) => { const o = out(p, 34); tone(o, 140, 460, 0.7, 'sawtooth', 0.4, 0, 14); hiss(o, 0.7, 1100, 0.4, 'bandpass'); },
  ghostAlert: (p) => { const o = out(p, 34); tone(o, 880, 1320, 1.4, 'sine', 0.24, 0, 5); tone(o, 932, 1244, 1.4, 'sine', 0.18, 0.05, 6); },
  guardIdle: (p, spd) => { const o = out(p, 20); hiss(o, 0.12, 260, 0.6); tone(o, 70, 40, 0.12, 'sine', 0.6); if (!spd) tone(o, 98, 96, 0.4, 'square', 0.05); },
  earIdle: (p) => { const o = out(p, 18); for (let i = 0; i < 5; i++) hiss(o, 0.03, 2600 - i * 200, 0.45, 'bandpass', i * R(0.07, 0.12), 6); },
  dummyIdle: (p) => { const o = out(p, 18); hiss(o, 0.05, 1700, 0.8, 'bandpass', 0, 5); hiss(o, 0.05, 1500, 0.7, 'bandpass', 0.09, 5); },
  ratIdle: (p) => tone(out(p, 11), 1800, 2300, 0.06, 'square', 0.05),
  ghostIdle: (p) => { const o = out(p, 20), n = [587, 698, 880, 784, 698][Math.floor(Math.random() * 5)]; tone(o, n, n * 0.99, 1.3, 'sine', 0.16, 0, 5); },
  fakeIdle: () => {},
  heart: (k) => { const o = { node: master, k }; tone(o, 62, 40, 0.13, 'sine', 0.9); tone(o, 55, 38, 0.15, 'sine', 0.7, 0.19); },
  scan: () => { tone(out(), 320, 1500, 0.8, 'sine', 0.65); tone(out(), 640, 3000, 0.8, 'triangle', 0.26); hiss(out(), 0.9, 1800, 0.35, 'bandpass', 0.05, 2); },
  ping: (at, n) => { tone(out(), 1250 + n * 90, 1250 + n * 90, 0.14, 'sine', 0.34, at); tone(out(), 2500 + n * 180, 2500 + n * 180, 0.09, 'sine', 0.12, at); },
  nothing: () => { tone(out(), 260, 190, 0.22, 'triangle', 0.3, 0.6); },
  drawer: (p) => { const o = out(p, 14); hiss(o, 0.28, 700, 0.6, 'bandpass', 0, 1.5); tone(o, 130, 90, 0.12, 'sine', 0.5, 0.24); hiss(o, 0.06, 420, 0.7, 'lowpass', 0.26); },
  bug: (p) => { const o = out(p, 16); for (let i = 0; i < 10; i++) hiss(o, 0.03, R(3000, 6000), 0.5, 'bandpass', i * 0.045, 6); tone(o, 900, 1700, 0.3, 'sawtooth', 0.14, 0.05, 30); },
  hide: (p) => { const o = out(p, 12); tone(o, 300, 420, 0.22, 'sawtooth', 0.06, 0, 24); hiss(o, 0.1, 400, 0.8, 'lowpass', 0.22); tone(o, 95, 60, 0.12, 'sine', 0.5, 0.22); },
  light: () => hiss(out(), 0.025, 3000, 0.35, 'highpass'),
  leaving: () => { for (let i = 0; i < 2; i++) { tone(out(), 370, 370, 0.4, 'square', 0.12, i * 0.55); tone(out(), 466, 466, 0.4, 'square', 0.1, i * 0.55); } },
  tick: () => tone(out(), 900, 900, 0.05, 'square', 0.09),
  wave: () => { tone(out(), 55, 41, 2.6, 'sawtooth', 0.2, 0, 3); hiss(out(), 2, 200, 0.35); },
  good: () => [523, 659, 784, 1047].forEach((f, i) => tone(out(), f, f, 0.24, 'triangle', 0.22, i * 0.1)),
  bad: () => [392, 370, 349, 262].forEach((f, i) => tone(out(), f, f * 0.97, 0.4, 'sawtooth', 0.12, i * 0.26)),
  buy: () => { tone(out(), 1050, 1050, 0.07, 'square', 0.1); tone(out(), 1400, 1400, 0.2, 'square', 0.1, 0.08); },
  say: (p) => tone(out(p, 26), 520, 640, 0.09, 'square', 0.09), ui: () => tone(out(), 420, 500, 0.05, 'triangle', 0.14),
};
export const play = (k, ...a) => { if (ctx && !muted) S[k]?.(...a); };

/** 環境底噪：室內是低頻嗡嗡聲，室外是風聲 */
export function ambience(on, inside) {
  if (!ctx) return;
  if (on && !bed) {
    const g = ctx.createGain(); g.gain.value = 0; g.connect(master); const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), og = ctx.createGain(); o1.frequency.value = 47; o2.frequency.value = 49.3; o1.type = o2.type = 'triangle'; og.gain.value = 0; o1.connect(og); o2.connect(og); og.connect(g); o1.start(); o2.start();
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; const ng = ctx.createGain(); ng.gain.value = 0.1; n.connect(f).connect(ng).connect(g); n.start(); bed = { g, og, ng, f, all: [o1, o2, n] };
  }
  if (!bed) return; const t = ctx.currentTime;
  if (!on) { bed.g.gain.setTargetAtTime(0, t, 0.2); const b = bed; bed = null; setTimeout(() => { b.all.forEach((x) => x.stop()); b.g.disconnect(); }, 1200); return; }
  bed.g.gain.setTargetAtTime(1, t, 0.6); bed.og.gain.setTargetAtTime(inside ? 0.16 : 0.03, t, 0.8); bed.ng.gain.setTargetAtTime(inside ? 0.05 : 0.13, t, 0.8); bed.f.frequency.setTargetAtTime(inside ? 180 : 520, t, 0.8);
}

// ---------- 近距離語音 ----------
// 開麥的人主動打給其他每個人（單向），收到的人用 GainNode 依距離調音量。
export class Voice {
  constructor(peer) { // 單人模式沒有 peer，只用來讓怪物聽見你
    this.peer = peer; this.stream = null; this.out = new Map(); this.in = new Map(); this.lv = 0; if (!peer) return;
    this.onCall = (call) => {
      if (call.metadata?.kind !== 'voice') return call.close();
      call.answer();
      call.on('stream', (s) => this.attach(call.peer, s));
      call.on('close', () => this.detach(call.peer));
    };
    peer.on('call', this.onCall);
  }
  get on() { return !!this.stream; }
  /** 自己說話多大聲，0～9。怪物也用這個數字判斷聽不聽得到你 */
  level() {
    if (!this.an) return 0; this.an.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v;
    const db = 20 * Math.log10(Math.sqrt(s / this.buf.length) + 1e-6); this.lv = Math.max(this.lv * 0.8, Math.max(0, Math.min(9, (db + 48) / 3.6))); return Math.round(this.lv);
  }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    unlock(); if (ctx) { this.an = ctx.createAnalyser(); this.an.fftSize = 512; this.buf = new Float32Array(512); this.lv = 0; this.src = ctx.createMediaStreamSource(this.stream); this.src.connect(this.an); }
  }
  stop() {
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.src?.disconnect(); this.an = null;
    for (const c of this.out.values()) c.close(); this.out.clear();
  }
  /** 名單有變動時，打給還沒打過的人 */
  sync(peerIds) {
    if (!this.peer) return;
    if (this.stream) {
      for (const id of peerIds) {
        if (id === this.peer.id || this.out.has(id)) continue;
        const c = this.peer.call(id, this.stream, { metadata: { kind: 'voice' } });
        if (c) { this.out.set(id, c); c.on('close', () => { if (this.out.get(id) === c) this.out.delete(id); }); }
      }
    }
    for (const [id, c] of this.out) if (!peerIds.includes(id)) { c.close(); this.out.delete(id); }
    for (const id of [...this.in.keys()]) if (!peerIds.includes(id)) this.detach(id);
  }
  attach(id, stream) {
    this.detach(id); unlock(); if (!ctx) return;
    const el = new Audio(); el.srcObject = stream; el.muted = true; el.play().catch(() => {}); // Chrome 需要有元素在播才會出聲
    const src = ctx.createMediaStreamSource(stream), g = ctx.createGain(); g.gain.value = 0.8;
    src.connect(g).connect(ctx.destination);
    this.in.set(id, { el, src, g });
  }
  detach(id) { const v = this.in.get(id); if (!v) return; v.src.disconnect(); v.g.disconnect(); v.el.srcObject = null; this.in.delete(id); }
  setDistance(id, d) {
    const v = this.in.get(id); if (!v || !ctx) return;
    v.g.gain.setTargetAtTime(Math.max(0.012, Math.min(1, 1 - (d - 2.5) / 20)) ** 1.6 * 1.2, ctx.currentTime, 0.1);
  }
  close() { this.stop(); for (const id of [...this.in.keys()]) this.detach(id); this.peer?.off?.('call', this.onCall); }
}
