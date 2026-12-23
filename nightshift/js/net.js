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

const keepAlive = (peer) => peer.on('disconnected', () => {
  // 只是和牽線伺服器斷線，已連上的玩家不受影響
  setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { /* 下次再試 */ } }, 2000);
});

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

export function joinRoom(code, { onOpen, onMsg, onClose, onError }) {
  const peer = new Peer({ debug: 0 });
  const net = { host: false, peer, code };
  let opened = false, done = false;
  const fail = (msg) => { if (done) return; done = true; clearTimeout(timer); peer.destroy(); opened ? onClose() : onError(msg); };
  const timer = setTimeout(() => fail('連線逾時。可能是網路擋住了點對點連線，換個 Wi-Fi 或改用手機熱點再試。'), 20000);
  keepAlive(peer);
  peer.on('error', (e) => { if (!opened) fail(explain(e)); });
  peer.on('open', () => {
    if (net.conn) return;
    // 不保證順序：舊的位置更新晚到就丟掉，不要卡住新的
    const c = (net.conn = peer.connect(PREFIX + code, { reliable: false, serialization: 'json' }));
    c.on('open', () => { opened = true; clearTimeout(timer); onOpen(); });
    c.on('data', (m) => { if (m && typeof m === 'object') onMsg(m); });
    c.on('close', () => fail('房主關閉了房間。'));
    c.on('error', () => fail('連線中斷。'));
  });
  net.send = (m) => { if (net.conn?.open) net.conn.send(m); };
  net.close = () => { done = true; clearTimeout(timer); peer.destroy(); };
  return net;
}
