// 日常画面の見本(本物の予定ではない)。位置は無料の地図で調べた公の場所。営業時間は調べていない
(function (root) {
  const P = {
    nikoeki: { name: '二子玉川駅', lat: 35.61138, lng: 139.62910 }, yoga: { name: '三軒茶屋駅', lat: 35.6437, lng: 139.6699 }, kaminoge: { name: '上野毛駅', lat: 35.61226, lng: 139.63886 },
  };
  const it = (id, name, kind, lat, lng, x) => ({ id, name, kind, lat, lng, addr: '', time: '', end: '', status: '', stay: 0, ...x });
  const MIHON = {
    futsuu: { label: 'ふつうの1日(8件・2つのエリアと渋谷)', now: 630, me: P.nikoeki, home: P.yoga, items: [
      it('a1', '朝のコーヒー(駅前のスタバ)', 'cafe', 35.61130, 139.62941, { status: 'done', addr: '世田谷区玉川1丁目' }),
      it('a2', 'カフェ 古桑庵', 'cafe', 35.61059, 139.66852, { addr: '目黒区自由が丘1丁目' }),
      it('a3', '玉川高島屋で買い物', 'shop', 35.61414, 139.62673, { addr: '世田谷区玉川2丁目' }),
      it('a4', 'ランチ(玉川2丁目あたり)', 'lunch', 35.61330, 139.62760, { addr: '世田谷区玉川2丁目' }),
      it('a5', '自由が丘デパート', 'shop', 35.60822, 139.66901, { addr: '目黒区自由が丘1丁目' }),
      it('a6', 'イッツコムが来る', 'other', null, null, { time: '16:00', end: '17:00', noPlace: true }),
      it('a7', '二子玉川公園を散歩', 'other', 35.60749, 139.63348, { addr: '世田谷区玉川1丁目' }),
      it('a8', '渋谷ヒカリエ', 'shop', 35.65918, 139.70368, { addr: '渋谷区渋谷2丁目' }),
    ] },
    cafe: { label: 'カフェのほうが近い日(ランチより先に行かないか)', now: 660, me: P.nikoeki, home: P.yoga, items: [
      it('b1', '駅前のカフェ', 'cafe', 35.61130, 139.62941),
      it('b2', 'ランチ(玉川2丁目あたり)', 'lunch', 35.61330, 139.62760),
      it('b3', '玉川高島屋で買い物', 'shop', 35.61414, 139.62673),
    ] },
    oufuku: { label: 'エリアを行ったり来たりしやすい日', now: 780, me: P.kaminoge, home: P.yoga, items: [
      it('c1', '九品仏 浄真寺', 'other', 35.60811, 139.66096),
      it('c2', '等々力渓谷', 'other', 35.60684, 139.64620),
      it('c3', '玉川高島屋で買い物', 'shop', 35.61414, 139.62673),
      it('c4', '自由が丘デパート', 'shop', 35.60822, 139.66901),
    ] },
  };
  // 今日のほかの日の見本。日ごとに中身が違う。ほかの日は空のまま
  const HIBI = {
    kinou: [['二子玉川公園を散歩', 'other', 35.60749, 139.63348, { status: 'done' }], ['玉川高島屋で買い物', 'shop', 35.61414, 139.62673, { status: 'done' }], ['五島美術館', 'other', 35.61243, 139.63536, { status: 'skip' }]],
    asu: [['清澄庭園', 'other', 35.67998, 139.79779, { addr: '江東区清澄' }], ['カフェ(清澄白河あたり)', 'cafe', 35.68090, 139.80060, { addr: '江東区' }], ['東京都現代美術館', 'other', 35.67978, 139.80879, { addr: '江東区三好4丁目' }], ['ランチ(清澄白河あたり)', 'lunch', 35.68190, 139.79990, { addr: '江東区' }], ['浅草寺', 'other', 35.71340, 139.79553, { addr: '台東区浅草2丁目' }]],
    asatte: [['世田谷美術館', 'other', 35.63162, 139.62220, { addr: '世田谷区砧公園' }], ['荷物が届く', 'other', null, null, { time: '14:00', end: '15:00', noPlace: true }], ['砧公園を散歩', 'other', 35.63037, 139.62025, { addr: '世田谷区' }]],
    do: [['鶴岡八幡宮', 'other', 35.32518, 139.55618, { addr: '鎌倉市雪ノ下2丁目' }], ['ランチ(長谷あたり)', 'lunch', 35.31330, 139.53440, { addr: '鎌倉市長谷' }], ['長谷寺', 'other', 35.31227, 139.53331, { addr: '鎌倉市長谷3丁目' }], ['高徳院(大仏)', 'other', 35.31650, 139.53573, { addr: '鎌倉市長谷4丁目' }]],
    nichi: [['横浜赤レンガ倉庫', 'shop', 35.45240, 139.64292, { addr: '横浜市中区' }], ['横浜中華街でランチ', 'lunch', 35.44266, 139.64519, { addr: '横浜市中区' }], ['山下公園', 'other', 35.44571, 139.64995, { addr: '横浜市中区' }]],
  };
  // 次の土日 = あさってより後の、最初の土曜と日曜(明日・あさってが土日の時に重ならないように)
  function hibi(today) {
    const add = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), out = {};
    const next = w => { let n = 3; while (new Date(add(n) + 'T00:00:00Z').getUTCDay() !== w) n++; return n; };
    for (const [k, n] of [['kinou', -1], ['asu', 1], ['asatte', 2], ['do', next(6)], ['nichi', next(0)]]) { const d = add(n); out[d] = HIBI[k].map((a, i) => it(`d${d.replace(/-/g, '')}-${i + 1}`, ...a)); }
    return out;
  }
  // 場所さがしの見本の候補表(y = 言いかえ)
  const KOUHO = [
    { name: 'Aer TOKYO', y: ['エア東京', 'エアー東京', 'AI東京', 'エアトーキョー', 'Air東京'], addr: '千代田区丸の内2-4-1 丸の内ビルディング', lat: 35.68119, lng: 139.76386 },
    { name: 'スターバックス 二子玉川(駅前)', y: ['スタバ', 'スターバックス'], g: 'cafe', addr: '世田谷区玉川1丁目', lat: 35.61130, lng: 139.62941 },
    { name: 'スターバックス 二子玉川(玉川2丁目)', y: ['スタバ', 'スターバックス'], g: 'cafe', addr: '世田谷区玉川2丁目', lat: 35.61294, lng: 139.62750 },
    { name: 'スターバックス 自由が丘', y: ['スタバ', 'スターバックス'], g: 'cafe', addr: '目黒区自由が丘1丁目', lat: 35.60788, lng: 139.66922 },
    { name: 'ブルーボトルコーヒー 青山', y: ['ブルーボトル', 'ブルーボトルコーヒー'], g: 'cafe', addr: '港区南青山3丁目', lat: 35.66526, lng: 139.71384 },
    { name: 'ブルーボトルコーヒー 中目黒', y: ['ブルーボトル', 'ブルーボトルコーヒー'], g: 'cafe', addr: '目黒区中目黒3丁目', lat: 35.63864, lng: 139.69790 },
    { name: '五島美術館', y: [], addr: '世田谷区上野毛3丁目', lat: 35.61243, lng: 139.63536 },
    { name: '等々力渓谷', y: ['とどろき渓谷'], addr: '世田谷区等々力', lat: 35.60684, lng: 139.64620 },
    { name: '渋谷ヒカリエ', y: ['ヒカリエ'], g: 'shop', addr: '渋谷区渋谷2丁目', lat: 35.65918, lng: 139.70368 },
  ];
  root.Mihon = { MIHON, KOUHO, hibi };
})(typeof module === 'object' && module.exports ? module.exports : window);
// ---- ここから、本体に差しこむ見本のカレンダー・位置・時計 ----
// 配る係(配る.py)だけがページの頭に入れる。本体(index.html)には入っていない。Google には何も送らない: 読むのも書くのも、この端末の中の写し(mihon-cal)だけ
(function () {
  const W = window, K = 'mihon-cal', RealDate = Date, real = W.fetch.bind(W);
  // 時計: 開いた時を 10:30 とみなす(夜に見ても同じ形になるように)
  const jst = new RealDate(RealDate.now() + 9 * 36e5), T = jst.toISOString().slice(0, 10), OFF = RealDate.parse(T + 'T10:30:00+09:00') - RealDate.now();
  W.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(RealDate.now() + OFF); } static now() { return RealDate.now() + OFF; } };
  const add = n => new RealDate(RealDate.parse(T + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), { MIHON, KOUHO, hibi } = W.Mihon;
  const NIKO = MIHON.futsuu.me;
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition(ok) { setTimeout(() => ok({ coords: { latitude: NIKO.lat, longitude: NIKO.lng, accuracy: 20 }, timestamp: Date.now() }), 60); return 1; }, getCurrentPosition(ok) { this.watchPosition(ok); }, clearWatch() {} } });
  // ---- 中身 ----
  const ev = (id, d, summary, a, b, x = {}) => ({ id, summary, status: 'confirmed', start: a ? { dateTime: `${d}T${a}:00+09:00` } : { date: d }, end: b ? { dateTime: `${d}T${b}:00+09:00` } : { date: new RealDate(RealDate.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) }, ...x });
  const at = (p, x = {}) => ({ location: p.name + ' ' + p.addr, extendedProperties: { private: { lat: String(p.lat), lng: String(p.lng), exact: '1', ...x } } });
  const A = add(1), hika = KOUHO.find(x => x.name === '渋谷ヒカリエ'), aer = KOUHO[0];
  const CALS = [{ id: 'kojin@mihon', summary: '見本の個人', primary: true, accessRole: 'owner' }, { id: 'family@mihon', summary: 'ファミリー', accessRole: 'writer' }, { id: 'yomu@mihon', summary: '読むだけの見本', accessRole: 'reader' }];
  const first = () => ({ 'kojin@mihon': [ev('k1', T, 'イッツコムが来る', '16:00', '17:00', { extendedProperties: { private: { noPlace: '1' } } }), ev('k2', A, 'Aer TOKYO で打ち合わせ', '15:00', '16:00', at(aer)), ev('k3', A, '髪を切る', '11:00', '12:00')],
    'family@mihon': [ev('f1', T, '渋谷ヒカリエで待ち合わせ', '18:30', '19:30', { ...at(hika), description: '子ども服売り場の前' }), ev('f2', A, '燃えるごみの日'), ev('f3', A, '友だちとお茶', '17:00', '18:00', { attendees: [{ email: 'mihon@example.com', self: true }, { email: 'tomo@example.com' }], organizer: { self: true } })],
    'yomu@mihon': [ev('y1', A, '会社の行事(読むだけ)', '13:00', '14:00', { extendedProperties: { private: { noPlace: '1' } } })] });
  let db = null; try { const o = JSON.parse(localStorage.getItem(K)); if (o && o.day === T) db = o.ev; } catch (e) {}
  const put = () => localStorage.setItem(K, JSON.stringify({ day: T, ev: db }));
  if (!db) {
    db = first(); put();
    if (!localStorage.getItem('daily-plans')) {
      const H = hibi(T), all = {}; let n = 0;
      const pl = (d, x) => { const t = x.time || ''; (all[d] = all[d] || []).push({ id: RealDate.parse(T) + ++n, name: x.name, time: t, after: '', memo: '', lat: x.lat, lng: x.lng, country: 'jp', ...(x.addr ? { addr: x.addr } : {}) }); };
      MIHON.futsuu.items.filter(x => !['a6', 'a8'].includes(x.id)).forEach(x => pl(T, x)); for (const d in H) H[d].forEach(x => pl(d, x));
      localStorage.setItem('daily-plans', JSON.stringify(all)); localStorage.setItem('daily-view', JSON.stringify({ home: { name: '家', lat: MIHON.futsuu.home.lat, lng: MIHON.futsuu.home.lng } }));
    }
    const s = (n, a, lat, lng, m, t = '') => ({ n, a, q: n, m, t, lat, lng });
    localStorage.setItem('stock-cache', JSON.stringify([s('五島美術館', '世田谷(上野毛)', 35.61243, 139.63536, '美術館。庭園も歩ける'), s('等々力渓谷', '世田谷(等々力)', 35.60684, 139.6462, '渓谷の散歩道'), s('カフェ 古桑庵', '目黒(自由が丘)', 35.61059, 139.66852, '古い家のカフェ', '行った'), s('スターバックス 二子玉川(駅前)', '世田谷(二子玉川)', 35.6113, 139.62941, 'カフェ'),
      s('ブルーボトルコーヒー 中目黒', '目黒(中目黒)', 35.63864, 139.6979, 'カフェ'), s('ブルーボトルコーヒー 青山', '港(南青山)', 35.66526, 139.71384, 'カフェ'), s('Aer TOKYO', '千代田(丸の内)', 35.68119, 139.76386, '丸の内のショップ'), s('九品仏 浄真寺', '世田谷(九品仏)', 35.60811, 139.66096, 'お寺')]));
  }
  localStorage.setItem('gcal-token', JSON.stringify({ v: 'mihon', exp: Date.now() + 36e5 * 20 }));
  // ---- 答える ----
  const err = s => Object.assign(new Error('gcal ' + s), {});
  function answer(path, opt) {
    const [p, qs] = path.split('?'), a = p.split('/').map(decodeURIComponent), q = new URLSearchParams(qs || ''), m = opt.method || 'GET';
    if (a[0] === 'users') return { items: CALS };
    const L = db[a[1]], c = CALS.find(x => x.id === a[1]); if (!L) return { items: [] };
    if (m !== 'GET' && c.accessRole === 'reader') throw err(403);
    const id = a[3], i = L.findIndex(x => x.id === id), body = opt.body ? JSON.parse(opt.body) : {};
    if (!id && m === 'GET') { const f = RealDate.parse(q.get('timeMin')), t = RealDate.parse(q.get('timeMax')), ms = (x, z) => RealDate.parse(x.dateTime || x.date + 'T00:00:00+09:00'); return { items: L.filter(e => ms(e.start) < t && ms(e.end) > f) }; }
    if (!id) { const e = { id: 'n' + Date.now().toString(36) + L.length, status: 'confirmed', ...body }; L.push(e); put(); return e; }
    if (i < 0) throw err(404);
    if (a[4] === 'move') { const [e] = L.splice(i, 1); db[q.get('destination')].push(e); put(); return e; }
    if (m === 'GET') return L[i];
    if (m === 'DELETE') { L.splice(i, 1); put(); return null; }
    const e = L[i], pp = { ...(e.extendedProperties?.private || {}), ...(body.extendedProperties?.private || {}) }; Object.keys(pp).forEach(k => pp[k] == null && delete pp[k]);
    Object.assign(e, body, { extendedProperties: { private: pp } }); put(); return e;
  }
  if (!/[?&]tomeru=1/.test(location.search)) W.__calCopy = async (path, opt) => JSON.parse(JSON.stringify(answer(path, opt) ?? null));   // ?tomeru=1 = 写しにも書かない(止めた時の画面を見る)
  const G = 'https://www.googleapis.com/calendar/v3/', js = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  W.fetch = async (u, o = {}) => {
    const url = String(u && u.url || u);
    if (url.startsWith(G)) { if ((o.method || 'GET') !== 'GET') { (W.__moreta = W.__moreta || []).push(url); return js({}, 403); } try { return js(answer(url.slice(G.length), o)); } catch (e) { return js({}, 404); } }
    if (/places\.googleapis\.com/.test(url)) { const t = (JSON.parse(o.body || '{}').textQuery || '').replace(/\s/g, ''); return js({ places: t ? KOUHO.filter(x => [x.name, ...x.y].some(y => y.replace(/\s/g, '').includes(t) || t.includes(y.replace(/\s/g, '')))).map(x => ({ displayName: { text: x.name }, formattedAddress: x.addr, location: { latitude: x.lat, longitude: x.lng } })) : [] }); }
    if (/workers\.dev|oauth2\.googleapis/.test(url)) return js({}, 403);
    return real(u, o);
  };
  addEventListener('DOMContentLoaded', () => { const b = document.createElement('div'); b.id = 'mihonFuda'; b.textContent = '見本(本物のカレンダーにはつながっていません)'; b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:env(safe-area-inset-top,0);z-index:9999;font:600 10px/1.4 sans-serif;background:#1d5fbf;color:#fff;padding:0 8px;border-radius:0 0 6px 6px;pointer-events:none;white-space:nowrap'; document.body.append(b); });
})();
