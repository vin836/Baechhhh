// 連線：用 PeerJS 做 WebRTC 點對點。PeerJS 的公用伺服器只負責「牽線」，
// 牽好之後遊戲資料直接在玩家之間傳，所以不需要自己架伺服器。
/* global Peer */
const PREFIX = 'shh-nightshift-v1-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉容易看錯的 I O 0 1

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ALPHABET[b % ALPHABET.length]).join('');

const ERR = {
  'browser-incompatible': '這個瀏覽器不支援連線功能，請換 Chrome 或 Safari。',
  'peer-unavailable': '找不到這個房間。請確認房號，並請房主保持遊戲開啟。',
  network: '連不上配對伺服器，請檢查網路。',
  'server-error': '配對伺服器暫時沒有回應，請稍後再試。',
  'socket-error': '連不上配對伺服器，請檢查網路。',
  'socket-closed': '和配對伺服器的連線中斷了。',
};
const explain = (e) => ERR[e?.type] || '連線失敗，請再試一次。';

const keepAlive = (peer) => {
  // 只是和牽線伺服器斷線，已連上的玩家不受影響
  const back = () => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { /* 下次再試 */ } };
  peer.on('disconnected', () => setTimeout(back, 2000));
  const seen = () => { if (!document.hidden) back(); }; document.addEventListener('visibilitychange', seen); peer.on('close', () => document.removeEventListener('visibilitychange', seen)); // 切回來馬上接上
};

export function hostRoom({ onOpen, onMsg, onLeave, onError }) {
  const net = { host: true, conns: new Map(), peer: null, code: '' };
  let tries = 0, opened = false;
  const start = () => {
    net.code = newCode();
    const peer = (net.peer = new Peer(PREFIX + net.code, { debug: 0 }));
    keepAlive(peer);
    peer.on('open', () => { if (!opened) { opened = true; onOpen(net.code); } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && !opened && tries++ < 4) { peer.destroy(); start(); return; }
      if (!opened) { peer.destroy(); onError(explain(e)); }
    });
    peer.on('connection', (c) => {
      c.on('open', () => net.conns.set(c.connectionId, c));
      c.on('data', (m) => { if (m && typeof m === 'object') onMsg(c.connectionId, m, c.peer); });
      const gone = () => { if (net.conns.delete(c.connectionId)) onLeave(c.connectionId); };
      c.on('close', gone); c.on('error', gone);
    });
  };
  net.send = (cid, m) => { const c = net.conns.get(cid); if (c?.open) c.send(m); };
  net.all = (m, droppable = false) => {
    for (const c of net.conns.values()) {
      // 對方網路塞住時跳過位置更新，避免越積越慢
      if (c.open && !(droppable && c.dataChannel?.bufferedAmount > 32768)) c.send(m);
    }
  };
  net.kick = (cid) => { const c = net.conns.get(cid); net.conns.delete(cid); setTimeout(() => c?.close(), 300); };
  net.close = () => net.peer?.destroy();
  start();
  return net;
}

/** onState：還沒連上時回報進度，'none' 找不到房間、'quiet' 房主沒回應、'blocked' 網路連不通 */
export function joinRoom(code, { onOpen, onMsg, onClose, onError, onState }) {
  const peer = new Peer({ debug: 0 }), net = { host: false, peer, code, conn: null };
  let opened = false, done = false, why = 'signal', tries = [], again = 0, t0 = 0;
  const WHY = {
    signal: '連不上配對伺服器。請檢查網路，或關掉擋廣告、VPN 類的瀏覽器外掛再試。', none: ERR['peer-unavailable'],
    quiet: '房主沒有回應。請房主回到遊戲畫面，再試一次。', blocked: '網路擋住了連線。請換個 Wi-Fi 或手機熱點，或關掉 VPN、隱私類的瀏覽器外掛再試。',
  };
  const stop = () => { done = true; clearTimeout(timer); clearInterval(again); };
  const fail = (msg) => { if (done) return; stop(); peer.destroy(); opened ? onClose() : onError(msg); };
  const timer = setTimeout(() => fail(WHY[why]), 40000);
  const state = (w) => { if (!opened && !done && w !== why) { why = w; onState?.(w); } };
  // 房主的手機可能剛好切到別的 App，所以一直重試，等房主回來就會接上
  const dial = () => {
    if (opened || done || !peer.open) return;
    // 不保證順序：舊的位置更新晚到就丟掉，不要卡住新的
    const c = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }); if (!c) return; c.t0 = performance.now(); t0 ||= c.t0; tries.push(c);
    c.on('open', () => {
      if (opened || done) { c.close(); return; }
      opened = true; clearTimeout(timer); clearInterval(again); net.conn = c; for (const o of tries) if (o !== c) o.close(); tries = []; onOpen();
    });
    c.on('data', (m) => { if (c === net.conn && m && typeof m === 'object') onMsg(m); });
    c.on('close', () => { if (c === net.conn) fail('房主關閉了房間。'); });
    c.on('error', () => { if (c === net.conn) fail('連線中斷。'); else if (c.peerConnection?.remoteDescription) state('blocked'); });
  };
  const retry = () => {
    if (opened || done) return; if (!peer.open && why === 'signal') { onState?.('signal'); return; } const now = performance.now(), last = tries[tries.length - 1];
    if (last && last.peerConnection?.remoteDescription && now - last.t0 < 9000) return;   // 房主有回應，正在打通網路，先別打斷
    if (last?.peerConnection?.remoteDescription) state('blocked'); else if (last && why !== 'none' && now - t0 > 2500) state('quiet');
    while (tries.length > 2) tries.shift().close(); dial();
  };
  keepAlive(peer);
  peer.on('error', (e) => {
    if (opened || done) return;
    if (e.type === 'peer-unavailable') state('none');
    else if (e.type === 'browser-incompatible') fail(explain(e)); else if (!peer.open && peer.destroyed) fail(WHY.signal);
  });
  peer.on('open', () => { if (!tries.length) dial(); });
  again = setInterval(retry, 4000);
  net.send = (m) => { if (net.conn?.open) net.conn.send(m); };
  net.close = () => { stop(); peer.destroy(); };
  return net;
}
