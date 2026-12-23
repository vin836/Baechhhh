// 所有「可以調的數字」都放在這裡：物品、怪物、地點、商店、額度。
// 想改平衡或新增內容，先從這個檔案開始。

export const COLORS = ['#f08a3c', '#46a7d8', '#8fc24a', '#c58ae0'];
export const MAX_PLAYERS = 4;
export const NIGHT_SECONDS = 390;            // 一晚 22:00～06:00，現實 6 分半
export const NIGHTS = 3;                     // 每期合約幾晚
export const FINAL_CONTRACT = 4;             // 完成第幾期算通關（之後是無盡模式）

// 人數不同，貨物總值與額度一起縮放
export const crew = (n) => [0, 0.75, 1, 1.25, 1.45][Math.max(1, Math.min(4, n))];
const QUOTA = [0, 700, 1300, 2100, 3100];
export const quotaFor = (contract, n) => {
  const q = contract <= 4 ? QUOTA[contract] : QUOTA[4] * 1.22 ** (contract - 4); // 緩慢成長，不會變成必輸
  return Math.round((q * crew(n)) / 10) * 10;
};

// ---------- 物品 ----------
// v 價值範圍、m 重量(kg)、s 尺寸、f 易碎度(0 不會壞)、t 出現地點、trait 特殊行為
export const ITEMS = {
  mug:     { n: '馬克杯', v: [25, 50], m: 0.8, s: [0.2, 0.2, 0.2], f: 1.6, t: 'abc' },
  radio:   { n: '收音機', v: [50, 95], m: 2, s: [0.42, 0.28, 0.18], f: 0.7, t: 'ab' },
  vase:    { n: '花瓶', v: [110, 210], m: 2, s: [0.3, 0.5, 0.3], f: 2.2, t: 'ac' },
  cat:     { n: '招財貓', v: [120, 220], m: 2.4, s: [0.32, 0.44, 0.3], f: 1.6, t: 'a' },
  trophy:  { n: '獎盃', v: [80, 150], m: 2, s: [0.28, 0.46, 0.28], f: 0.35, t: 'b' },
  globe:   { n: '地球儀', v: [80, 150], m: 2.4, s: [0.38, 0.5, 0.38], f: 1.2, t: 'b' },
  doll:    { n: '哭哭娃娃', v: [130, 230], m: 1.2, s: [0.3, 0.44, 0.24], f: 0, t: 'abc', trait: 'cry' },
  jar:     { n: '標本罐', v: [130, 240], m: 2.4, s: [0.28, 0.42, 0.28], f: 2.5, t: 'bc' },
  micro:   { n: '顯微鏡', v: [150, 260], m: 3.4, s: [0.28, 0.46, 0.36], f: 1.3, t: 'bc' },
  clock:   { n: '座鐘', v: [110, 190], m: 4, s: [0.36, 0.6, 0.24], f: 1, t: 'ac' },
  type:    { n: '打字機', v: [130, 220], m: 7, s: [0.48, 0.28, 0.42], f: 0.5, t: 'ab' },
  paint:   { n: '油畫', v: [210, 380], m: 6, s: [1.1, 0.8, 0.08], f: 0.8, t: 'abc' },
  tv:      { n: '映像管電視', v: [220, 360], m: 15, s: [0.72, 0.6, 0.56], f: 1.4, t: 'ac' },
  ecg:     { n: '心電圖機', v: [300, 460], m: 16, s: [0.6, 0.95, 0.5], f: 1.4, t: 'c', trait: 'beep' },
  statue:  { n: '校長銅像', v: [340, 520], m: 28, s: [0.55, 1.15, 0.5], f: 0.2, t: 'b' },
  organ:   { n: '風琴', v: [460, 760], m: 38, s: [1.25, 1, 0.6], f: 0.7, t: 'ab' },
  safe:    { n: '保險箱', v: [420, 700], m: 42, s: [0.7, 0.8, 0.65], f: 0.08, t: 'ac' },
  // t 是空的：只會從抽屜裡翻出來
  cash:    { n: '一疊鈔票', v: [50, 110], m: 0.4, s: [0.22, 0.09, 0.13], f: 0, t: '' },
  watch:   { n: '金懷錶', v: [130, 230], m: 0.4, s: [0.15, 0.07, 0.15], f: 0.3, t: '' },
};
export const SCAN_V = 10;                    // 掃描光圈擴散速度（公尺／秒）
export const SCAN_R = 12;                    // 掃描範圍（公尺）
// 打開抽屜的結果與機率（加起來是 1）
export const DRAWER = [['none', 0.34], ['cash', 0.32], ['watch', 0.12], ['bell', 0.1], ['med', 0.05], ['bug', 0.07]];
export const HEAVY = 12;                     // 超過這個重量，一個人很難抬
export const LIFT = 240;                     // 每個人的抬力（牛頓），可升級

// ---------- 地點 ----------
export const LOCS = [
  { id: 'a', n: '平安大樓', risk: '低', fee: 0, w: 8, h: 8, value: 1350, mon: 2,
    rooms: ['客廳', '臥室', '廚房', '儲藏室', '神明廳'], look: 'apt', sign: '平安大樓' },
  { id: 'b', n: '第十三國小', risk: '中', fee: 80, w: 11, h: 9, value: 2050, mon: 3,
    rooms: ['教室', '教室', '音樂教室', '自然教室', '教師辦公室', '圖書室'], look: 'school', sign: '第十三國民小學' },
  { id: 'c', n: '不太行醫院', risk: '高', fee: 180, w: 12, h: 11, value: 3000, mon: 4,
    rooms: ['病房', '病房', '診間', '手術室', '藥局', '太平間'], look: 'hosp', sign: '不太行醫院' },
];
// 每晚每個地點隨機一個狀況
export const MODS = {
  none:  { n: '', d: '' },
  fog:   { n: '濃霧', d: '看不遠，但巡邏員也看不遠' },
  moon:  { n: '滿月', d: '貨價多三成，怪物多一隻' },
  quiet: { n: '死寂', d: '聲音傳得更遠' },
};

// ---------- 怪物 ----------
// from：第幾晚（累計）開始出現；cost：佔多少威脅額度
export const MONS = {
  rat:   { n: '黑手鼠', from: 1, cost: 0.5, max: 2, rule: '會偷走小東西，搬回自己的窩。靠近牠或拿鍋子敲，牠就會鬆手。', tip: '東西不見了？去找牠的窩。' },
  guard: { n: '巡邏員', from: 1, cost: 1, max: 2, rule: '頭是一盞探照燈，照到你就追。離開光線、關掉手電筒，或趁他沒看到時躲進櫃子。', tip: '甩開他的視線，再躲進櫃子。' },
  ear:   { n: '聽聽', from: 2, cost: 1, max: 2, rule: '完全看不見，但聽得到腳步、碰撞和你的麥克風。蹲著走沒有聲音。躲在櫃子裡也不能講話。', tip: '牠看不見你。蹲下、閉嘴，或丟鬧鐘引開。' },
  fake:  { n: '假貨', from: 2, cost: 0.5, max: 2, rule: '假裝成花瓶。掃描出來永遠是 $444，一拿就咬人。', tip: '標價 $444 的不要拿。' },
  dummy: { n: '模特兒', from: 4, cost: 1.5, max: 1, rule: '有人看著就不會動，沒人看就衝過來。', tip: '盯著它，慢慢退後，或請隊友輪流看。' },
  ghost: { n: '飄姐', from: 5, cost: 1.5, max: 1, rule: '會穿牆，朝手電筒的光飄過去。全部關燈，她就找不到人。', tip: '看到她就關掉手電筒。' },
};

// ---------- 商店 ----------
export const UPGRADES = {
  hp:    { n: '厚外套', d: '血量 +20', price: 160, max: 3 },
  run:   { n: '運動鞋', d: '體力消耗 -15%', price: 140, max: 3 },
  lift:  { n: '護腰帶', d: '抬力 +30%', price: 180, max: 3 },
  hush:  { n: '軟墊鞋底', d: '腳步聲範圍 -20%', price: 150, max: 3 },
};
export const upPrice = (k, lv) => Math.round((UPGRADES[k].price * 1.6 ** lv) / 10) * 10;
export const TOOLS = {
  med:   { n: '急救包', d: '補 50 血；對隊友的紙箱用，可以當場復活', price: 90 },
  bell:  { n: '鬧鐘', d: '丟出去響 9 秒，引開聽得到聲音的怪', price: 40 },
  pan:   { n: '平底鍋', d: '敲暈前方的怪 5 秒，可用 3 次', price: 150, uses: 3 },
};
export const TOOL_KEYS = Object.keys(TOOLS);

export const SAYS = ['快跑！', '有怪！', '噓…別出聲', '幫我抬！', '回卡車！', '這裡有貨！'];

// 帽子：用累計總收入解鎖，只存在自己的裝置
export const HATS = [
  { n: '沒有', need: 0 }, { n: '工程帽', need: 0 }, { n: '紙皇冠', need: 1500 }, { n: '竹蜻蜓', need: 4000 },
  { n: '交通錐', need: 8000 }, { n: '派對帽', need: 14000 }, { n: '光環', need: 25000 },
];

export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
export function rng(seed) {                  // mulberry32
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (n) => Math.floor(f() * n);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = f.int(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  return f;
}
