// 操作：鍵盤滑鼠與觸控共用同一份輸出（x 右、y 前；run / crouch 是狀態，其他用 onAct 通知）。
export class Input {
  constructor({ canvas, stick, knob, onLook, onAct, onWheel }) {
    Object.assign(this, { x: 0, y: 0, enabled: false, crouch: false, keys: new Set(), stick: null, look: null, stickEl: stick, canvas, onAct, sens: 1 });
    const map = { KeyE: 'use', KeyF: 'light', KeyG: 'throw', KeyR: 'scan', Space: 'jump', KeyQ: 'swap', KeyX: 'tool', KeyM: 'map', Tab: 'map', Escape: 'menu', KeyV: 'mic' };
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.target.matches?.('input,textarea')) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || (e.ctrlKey && 'KeyWKeySKeyDKeyAKeyFKeyGKeyRKeyE'.includes(e.code))) e.preventDefault();
      if (e.repeat) return; this.keys.add(e.code);
      if (map[e.code]) onAct(map[e.code]); if (/^Digit[1-6]$/.test(e.code)) onAct('say', +e.code.slice(5) - 1);
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.crouch = !this.crouch;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.reset());
    addEventListener('wheel', (e) => { if (this.enabled) onWheel(-Math.sign(e.deltaY) * 0.15); }, { passive: true });
    document.addEventListener('mousemove', (e) => { if (this.enabled && document.pointerLockElement === canvas) onLook(e.movementX * 0.0022 * this.sens, e.movementY * 0.0022 * this.sens); });
    const R = 56;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') { // 第一下鎖定滑鼠，之後左鍵抓、右鍵用道具
        if (document.pointerLockElement !== canvas) { this.lock(); this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 1 }; } else if (e.button === 0) onAct('use'); else if (e.button === 2) onAct('tool'); return;
      }
      if (e.clientX < innerWidth * 0.42 && !this.stick) { this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); knob.style.transform = ''; } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* 指標已離開 */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.stick?.id === e.pointerId) {
        let dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y; const d = Math.hypot(dx, dy);
        this.stick.run = d > R * 1.35 && dy < 0; stick.classList.toggle('run', this.stick.run); // 推超過外圈就是跑
        if (d > R) { dx *= R / d; dy *= R / d; } knob.style.transform = `translate(${dx}px,${dy}px)`; const dead = d < 7; this.stick.vx = dead ? 0 : dx / R; this.stick.vy = dead ? 0 : -dy / R;
      } else if (this.look?.id === e.pointerId && document.pointerLockElement !== canvas) { const k = (this.look.m ? 0.004 : 0.0062) * this.sens; onLook((e.clientX - this.look.x) * k, (e.clientY - this.look.y) * k); this.look.x = e.clientX; this.look.y = e.clientY; }
    });
    const up = (e) => { if (this.stick?.id === e.pointerId) { this.stick = null; stick.classList.remove('on', 'run'); } if (this.look?.id === e.pointerId) this.look = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    document.addEventListener('contextmenu', (e) => { if (!e.target.matches?.('input')) e.preventDefault(); });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }
  lock() { try { const p = this.canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* 觸控裝置沒有滑鼠鎖定 */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  reset() { this.keys.clear(); this.stick = null; this.look = null; this.stickEl.classList.remove('on', 'run'); }
  read() {
    const has = (...c) => c.some((v) => this.keys.has(v)); if (!this.enabled) return { x: 0, y: 0, run: false };
    let x = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), y = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), run = has('ShiftLeft', 'ShiftRight');
    if (this.stick) { x = this.stick.vx || 0; y = this.stick.vy || 0; run = !!this.stick.run; } const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; } return { x, y, run };
  }
}
