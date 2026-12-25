// 日常の新しい画面を Chrome で本当に押して確かめる(2026-12-25)。カレンダーは見本(手元の写し)だけ。Google には1回も書かない
// 動かし方: python3 _しくみ/日常画面の試し/試す.py(11に分けて、幅393と430を並べて動かす)。1つだけ: BASE=http://127.0.0.1:9145/ node 画面の試し.js <1〜11> <幅>
const C = require('./chrome.js'), BASE = process.env.BASE || 'http://127.0.0.1:9145/', BU = process.argv[2] || '1', W = +process.argv[3] || 393, H = { 744: 1133, 1133: 744 }[W] || (W > 400 ? 932 : 852), J = JSON.stringify;
let ng = 0, n = 0; const ok = (t, c, x) => { n++; if (!c) ng++; console.log(`${c ? 'OK' : 'NG'}  ${t}${!c && x !== undefined ? '  … ' + (typeof x === 'string' ? x : J(x)).slice(0, 500) : ''}`); };
const DATA = `(() => { const g = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }; const t = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); return { t, plans: g('daily-plans') || {}, order: g('daily-order') || {}, view: g('daily-view') || {}, visits: g('trip-visits'), marks: g('stock-marks'), cal: g('mihon-cal')?.ev || {}, kaki: (window.__calWrites || []).map(w => w.method + ' ' + decodeURIComponent(w.path)), more: window.__moreta || [] }; })()`;
const NAMES = `[...document.querySelectorAll('#cards .nj-mid b')].map(b => b.textContent)`;
const jikoku = d => J([Object.values(d.plans).flat().map(x => [x.id, x.time, x.after]).sort(), Object.values(d.cal).flat().map(x => [x.id, x.start, x.end]).sort()]);
// わざと壊した版(部分5)でも同じ点検を使うので、点検は関数にしておく
async function hiraku(c, q = '?mode=daily', p = 'index.html') { await c.nav(p + q); return c.until(`document.querySelectorAll('#cards .nj-row').length > 0`, 25000); }
const shoki = async (c, q, saki = '') => { await c.nav('nama.html?mode=privacy'); await c.ev(`localStorage.clear(); sessionStorage.clear(); ${saki === null ? '' : `localStorage.setItem('gcal-add-to2', '${saki}')`}; 0`); await hiraku(c, q); await c.until(`document.querySelectorAll('#cards .nj-row').length > 7`, 6000); await c.sleep(500); };
const gyo = (name, sel = '') => `js:[...document.querySelectorAll('#cards .card')].find(k => k.querySelector('.nj-mid b')?.textContent.includes(${J(name)}))${sel ? `?.querySelector(${J(sel)})` : ''}`;
const oshi = (c, name, t) => c.tap(`js:[...(${gyo(name).slice(3)}?.querySelectorAll('button, a') || [])].find(b => b.offsetWidth && !b.classList.contains('nj-mid') && b.textContent.includes(${J(t)}))`);
const akeru = async (c, name) => { if (!await c.ev(`${gyo(name).slice(3)}?.classList.contains('nj-open')`)) await c.tap(gyo(name, '.nj-mid')); };
const ireru = async (c, t) => { if (await c.ev(`document.querySelector('#njType').hidden`)) await c.tap('#njTypeBtn'); await c.tap('#njText'); await c.type(t); await c.tap('#njForm button'); await c.until(`!/さがしています/.test(document.querySelector('#njBubble').innerText)`, 12000); await c.sleep(250); };
async function hipparu(c, from, to) {   // ≡ をつまんで、to の行の上へ(「予定だけ」の見せ方で)
  if (await c.ev(`document.body.dataset.nj`) !== 'list') { await c.tap('#njModes [data-m=list]'); await c.sleep(250); }
  await c.box(gyo(from, '.nj-grip')); await c.ev(`(() => { const a = ${gyo(from).slice(3)}, b = ${gyo(to).slice(3)}, l = document.querySelector('#cards'); l.scrollTop += Math.min(a.getBoundingClientRect().top, b.getBoundingClientRect().top) - l.getBoundingClientRect().top - ${H < 800 ? 10 : 60}; })()`); await c.sleep(150);
  const p = s => c.ev(`(() => { const r = ${s.slice(3)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`), a = await p(gyo(from, '.nj-grip')), b = await p(gyo(to, '.nj-row')); await c.finger(a.x, a.y, a.x, b.y - 12); await c.sleep(250);
}
const kesu = (c, name) => c.ev(`(() => { const i = items.findIndex(x => x.name === ${J(name)}); if (i < 0) throw new Error('消す予定がない: ' + JSON.stringify([items.map(x => x.name), localStorage.getItem('daily-plans'), localStorage.getItem('daily-order'), location.href])); askDelete(i); })()`);
async function narabikae(c) {
  await shoki(c); const a = await c.ev(DATA), n0 = await c.ev(NAMES); await hipparu(c, '自由が丘デパート', 'カフェ 古桑庵'); await c.sleep(300); const b = await c.ev(DATA), n1 = await c.ev(NAMES);
  return { ugoita: n1.indexOf('自由が丘デパート') < n1.indexOf('カフェ 古桑庵') && n0.indexOf('自由が丘デパート') > n0.indexOf('カフェ 古桑庵'), jikan: jikoku(a) === jikoku(b), kaki: b.kaki.filter(k => !/^PATCH .*events\/[kfn]\w+$/.test(k) || true).length - a.kaki.length, plans: J(a.plans) === J(b.plans), n0, n1 };
}
// 前の版で作ったデータ → 本命で触る → 前の版で開き直す
async function yukiki(c) {
  await c.nav('nama.html?mode=privacy'); await c.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('gcal-add-to2', ''); 0`); await c.nav('mae.html?mode=daily'); await c.until(`document.querySelectorAll('#cards .card').length > 3`, 12000);
  const T = (await c.ev(DATA)).t, tane = [
    { id: 101, name: '前の版のコーヒー', time: '11:00', after: '', memo: '窓の席', lat: 35.6113, lng: 139.62941, country: 'jp', addr: '世田谷区玉川1丁目' }, { id: 102, name: '前の版の散歩', time: '12:00', after: '101', memo: '', lat: 35.60749, lng: 139.63348, country: 'jp' },
    { id: 103, name: '前の版の韓国の店', time: '', after: '', memo: 'メモあり', lat: 37.5636, lng: 126.985, country: 'kr', kr: '명동', addr: 'ソウル' }, { id: 104, name: '場所なしの用事', time: '', after: '', memo: '', lat: null, lng: null, country: 'jp', mirai: '知らない項目' }];
  await c.ev(`(() => { const p = JSON.parse(localStorage.getItem('daily-plans')); p[${J(T)}] = ${J(tane)}; localStorage.setItem('daily-plans', JSON.stringify(p)); const m = {}; m[markKey(JSON.parse(localStorage.getItem('stock-cache'))[0])] = { t: 'done', at: Date.now() }; localStorage.setItem('stock-marks', JSON.stringify(m)); return 0; })()`);
  const a = await c.ev(DATA); await hiraku(c); await c.sleep(700); const mieru = await c.ev(NAMES);
  await hipparu(c, '場所なしの用事', '前の版の散歩'); const nar = await c.ev(NAMES);
  await ireru(c, '五島美術館に行く'); const tasu = await c.ev(NAMES);
  await akeru(c, '前の版の韓国の店'); await oshi(c, '前の版の韓国の店', '行けた'); await c.sleep(300);
  await kesu(c, '前の版の散歩'); await c.sleep(200); await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); const modo = await c.ev(NAMES);
  await kesu(c, '前の版のコーヒー'); await c.sleep(6200);
  const b = await c.ev(DATA); await c.nav('mae.html?mode=daily'); await c.until(`document.querySelectorAll('#cards .card').length > 3`, 12000); await c.sleep(600);
  const d = await c.ev(DATA), mae = await c.ev(`[...document.querySelectorAll('#cards .card .name')].map(x => x.textContent.trim())`), L = d.plans[T], nokori = tane.filter(x => x.id !== 101);
  return { mieru, nar, tasu, modo, mae, kesu: !L.some(x => x.id === 101), nokoru: nokori.every(x => { const y = L.find(z => z.id === x.id); return y && Object.keys(x).every(k => J(x[k]) === J(y[k])); }), hoka: Object.keys(a.plans).filter(k => k !== T).every(k => J(a.plans[k]) === J(d.plans[k])), marks: J(a.marks) === J(d.marks), itta: J(d.visits || {}).includes('done'), L, cal: J(Object.values(a.cal).flat().map(x => [x.id, x.start, x.end])) === J(Object.values(d.cal).flat().map(x => [x.id, x.start, x.end])), atarasii: Object.keys(L.find(x => !tane.some(y => y.id === x.id)) || {}).sort().join() };
}
const KATACHI = 'addr,after,country,id,lat,lng,memo,name,time';
const google = c => c.reqs.filter(r => r[0] !== 'GET' && r[0] !== 'OPTIONS' && /googleapis\.com|google\.com|workers\.dev/.test(r[1]) && !/places\.googleapis/.test(r[1]));

// ---- 個人・ファミリーの切りかえ(2026-12-25) ----
// 見本に、時間なしのカレンダーの予定を1つずつ足す(時刻つきだけだと、順番を覚えているかが分からないため)。並びは決まった形から始める
const KO = '銀行に寄る', FA = '家族で買い出し', FJ = '渋谷ヒカリエで待ち合わせ', KJ = 'イッツコムが来る';
const NARABI = ['二子玉川公園を散歩', FA, 'カフェ 古桑庵', KO, '玉川高島屋で買い物', '自由が丘デパート', 'ランチ(玉川2丁目あたり)'];
async function kiriShoki(c, off, chikai) {   // chikai = 家族の予定を、今いる所のすぐ近くに置く
  await shoki(c);
  await c.ev(`(() => { const o = JSON.parse(localStorage.getItem('mihon-cal')), e = (id, s, lat, lng) => ({ id, summary: s, status: 'confirmed', start: { date: o.day }, end: { date: new Date(Date.parse(o.day + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) }, location: s, extendedProperties: { private: { lat: String(lat), lng: String(lng), exact: '1' } } });
    o.ev['kojin@mihon'].push(e('k9', ${J(KO)}, 35.6120, 139.6300)); o.ev['family@mihon'].push(e('f9', ${J(FA)}, ${chikai ? '35.61150, 139.62910' : '35.61500, 139.63200'})); localStorage.setItem('mihon-cal', JSON.stringify(o)); localStorage.removeItem('trip-visits'); localStorage.removeItem('daily-order');
    ${off ? `const v = JSON.parse(localStorage.getItem('daily-view')) || {}; v.days = { [o.day]: { off: ${J(off)} } }; localStorage.setItem('daily-view', JSON.stringify(v));` : ''} return 0; })()`);
  await hiraku(c); await c.until(`items.some(x => x.name === ${J(FA)})`, 6000); await c.sleep(700);
}
const naraberu = async c => { await c.until(`items.some(x => x.name.includes('コーヒー') && visitOf(x))`, 5000); await c.ev(`(() => { const n = ${J(NARABI)}, r = x => { const k = n.indexOf(x.name); return k < 0 ? (x.time ? 99 : -1) : k; }; setOrder(items.slice().sort((a, b) => r(a) - r(b))); return 0; })()`); await c.sleep(300); };
const osu = async (c, k) => { await c.tap(`#njKiri [data-c="${k}"]`); await c.sleep(250); };
const MIE = `(() => { const pins = [], sen = []; map.eachLayer(l => { if (l instanceof L.Polyline) { if (l.options.color === '#c94a06') sen.push(...l.getLatLngs().map(p => p.lat.toFixed(4))); } else if (l.options && l.options.title) pins.push(l.options.title); }); const b = [...document.querySelectorAll('#njKiri button')];
  return { n: ${NAMES}, no: [...document.querySelectorAll('#cards .nj-no')].map(x => x.textContent), pins, sen, on: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.c), ji: b.map(x => x.innerText.replace(/\\s+/g, ' ').trim()), off: document.querySelector('#njOff').innerText, home: document.querySelector('#njHome').innerText, next: document.querySelector('#njNext').textContent, all: items.map(x => x.name), basho: items.filter(x => x.lat != null && x.gcal).map(x => [x.name, x.lat.toFixed(4)]) }; })()`;
const KOJIN = [KO, KJ], FAMI = [FA, FJ], onaji = (a, b) => J(a) === J(b);
// 出ている物の全部(一覧・番号・地図の印・線・次は)に、外した予定がないか
const nai = (s, x) => x.every(k => !s.n.includes(k) && !s.pins.some(p => p.includes(k)) && !s.next.includes(k) && !(s.basho.find(b => b[0] === k) && s.sen.includes(s.basho.find(b => b[0] === k)[1])));
const aru = (s, x) => x.every(k => s.n.includes(k) && (!s.basho.find(b => b[0] === k) || s.pins.some(p => p.includes(k))));
const hima = l => l.filter(x => ![KJ, FJ].includes(x));   // 時刻の決まった予定は、計算で入る所が動く(前から)。順番は時間なしの予定で比べる
const bango = s => onaji(s.no.map(Number).sort((a, b) => a - b), s.no.map((_, i) => i + 1));   // 抜け・だぶりがない(済んだ予定は下に出るので、並びは見ない)
// 点検(壊した版でも使う)
async function kiriAn(c) { await kiriShoki(c); await naraberu(c); await osu(c, 'ファミリー'); await c.tap('#njPlan'); await c.sleep(300); const an = await c.text('#njPre'); return { an, nai: !!an && FAMI.every(k => !an.includes(k)) && an.includes(KO) }; }
async function kiriKesu(c) {
  await kiriShoki(c); await naraberu(c); await osu(c, 'ファミリー'); const a = await c.ev(MIE);
  await c.box(gyo('玉川高島屋', '.nj-mid')); const b = await c.box(gyo('玉川高島屋', '.nj-mid')); await c.finger(b.x + 60, b.y, b.x - 50, b.y); await c.tap(gyo('玉川高島屋', '.nj-del')); await c.sleep(300); const m = await c.ev(MIE);
  await osu(c, 'ファミリー'); const z = await c.ev(MIE); return { hitotsu: onaji(hima(m.n), hima(a.n).filter(x => !x.includes('玉川高島屋'))) && m.n.length === a.n.length - 1, zenbu: onaji(z.all.slice().sort(), a.all.filter(x => !x.includes('玉川高島屋')).sort()), a: a.n, m: m.n, z: z.n };
}
async function kiriNarabi(c) {
  await kiriShoki(c); await naraberu(c); await osu(c, 'ファミリー'); await hipparu(c, '自由が丘デパート', 'カフェ 古桑庵'); await c.sleep(300); const m = await c.ev(MIE), d = await c.ev(DATA);
  await osu(c, 'ファミリー'); const z = await c.ev(MIE); await hiraku(c); await c.sleep(600); const r = await c.ev(MIE), o = (d.order[d.t] || []).map(x => String(x[0]));
  return { ugoita: m.n.indexOf('自由が丘デパート') < m.n.indexOf('カフェ 古桑庵'), kiroku: ['g:f9', 'g:f1'].every(k => o.includes(k)), mae: z.n[z.n.indexOf(FA) - 1] === '二子玉川公園を散歩', zenbu: z.n.length === 10, hiraku: r.n.length === 10 && onaji(hima(r.n), hima(z.n)), o, m: m.n, z: z.n, r: r.n };
}


// ---- 月と旅行の、個人・ファミリーの切りかえ(2026-12-25) ----
// 今月の月末に予定を置く。色を塗った個人の予定・種類(車)の色が付いた家族の予定・同じ「車」の個人の予定・2日続く家族の予定も入れる(色の組で分けると間違える形)
const TE = [['個人', '見本の会議'], ['個人', '赤く塗った個人の予定'], ['個人', 'オイル交換(自分)'], ['ファミリー', '家族で外食'], ['ファミリー', '車検の引き取り'], ['ファミリー', '2日続く家族の予定'], ['ほか', '読むだけの行事'], ['ほか', '月に行きたい場所']];
const teDe = k => TE.filter(x => x[0] === k).map(x => x[1]);
const SEED = (d, L) => `(() => { const o = JSON.parse(localStorage.getItem('mihon-cal')); for (const [cal, id, s, a, b, x] of ${J(L)}) o.ev[cal + '@mihon'].push({ id, summary: s, status: 'confirmed', start: a.length > 10 ? { dateTime: a + ':00+09:00' } : { date: a }, end: b.length > 10 ? { dateTime: b + ':00+09:00' } : { date: b }, ...x }); localStorage.setItem('mihon-cal', JSON.stringify(o)); return 0; })()`;
async function tukiShoki(c, q = '', nobasu = '') {
  await shoki(c); const t = (await c.ev(DATA)).t, ym = t.slice(0, 7), D = ym + (t.slice(8) === '20' ? '-21' : '-20'), A = await c.ev(`addDays(${J(D)}, 1)`), B = await c.ev(`addDays(${J(D)}, 2)`);
  // 今日と明日の見本は外し、決めた日だけにする(月末に動かしても件数が変わらないように)
  await c.ev(`(() => { const o = JSON.parse(localStorage.getItem('mihon-cal')); for (const k in o.ev) o.ev[k] = []; localStorage.setItem('mihon-cal', JSON.stringify(o)); localStorage.setItem('daily-plans', JSON.stringify({ ${J(D)}: [{ id: 5, name: '月に行きたい場所', time: '', after: '', memo: '', lat: null, lng: null, country: 'jp' }] })); ${nobasu} return 0; })()`);
  await c.ev(SEED(D, [['kojin', 'm1', '見本の会議', D + 'T10:00', D + 'T11:00', {}], ['kojin', 'm2', '赤く塗った個人の予定', A + 'T12:00', A + 'T13:00', { colorId: '11' }], ['kojin', 'm3', 'オイル交換(自分)', D + 'T13:00', D + 'T14:00', {}],
    ['family', 'm4', '家族で外食', D + 'T18:00', D + 'T19:00', {}], ['family', 'm5', '車検の引き取り', A + 'T15:00', A + 'T16:00', {}], ['family', 'm6', '2日続く家族の予定', D, B, {}], ['yomu', 'm7', '読むだけの行事', A + 'T09:00', A + 'T10:00', {}]]));
  await c.nav('index.html?mode=month&show=daily' + q); await c.until(`mState === 'on'`, 8000); await c.sleep(200); await c.ev(`mSize = '1'; mView = 'month'; mSel = ${J(D)}; monthRender(); 0`); return { D, A };
}
// マス・選んだ日・一覧・色のボタンに出ている予定を、画面の字から読む(D と A の2日)
const TUKI = d => `(() => { const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.offsetHeight > 0, na = ${J(TE.map(x => x[1]))}, keep = mSel;
  const masu = {}, hi = {}; for (const k of ${J([d.D, d.A])}) { masu[k] = mEvOn(k).map(x => x.t); mSel = k; monthRender(); hi[k] = [...document.querySelectorAll('#mPanel .m-row .n')].map(x => x.textContent); }
  mSel = keep; monthRender(); const w = document.querySelector('#mGrid'), chip = {}; for (const k of ${J([d.D, d.A])}) { const b = w.querySelector('[data-k="' + k + '"]'); chip[k] = { n: b.querySelectorAll('.m-chip').length + (+(b.querySelector('.m-more')?.textContent.replace(/\\D/g, '')) || 0), ji: b.innerText, lab: b.getAttribute('aria-label') }; }
  const v0 = mView; mView = 'list'; monthRender(); const ichi = [...document.querySelectorAll('#mListView .m-row .n')].map(x => x.textContent); mView = v0; monthRender();
  const b = [...document.querySelectorAll('#mKiri button')]; return { hi, chip, ichi, iro: [...document.querySelectorAll('#mLegend .m-lg')].map(x => [x.dataset.k, x.innerText.replace(/\\s+/g, ' ').trim()]), kiri: vis(document.querySelector('#mKiri')), on: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.c), ji: b.map(x => x.innerText.replace(/\\s+/g, ' ').trim()), off: vis(document.querySelector('#mKiri .off')) ? document.querySelector('#mKiri .off').innerText : '' }; })()`;
const mosu = async (c, k) => { await c.tap(`#mKiri [data-c="${k}"]`); await c.sleep(150); };
// 出ているはずの予定(名前)と、マス・選んだ日・一覧・色のボタンの件数が全部合うか
function tukiAu(s, d, hazu) {
  const hiAll = [...new Set(Object.values(s.hi).flat())].sort(), want = [...hazu].sort(), iro = s.iro.reduce((a, x) => a + +/(\d+)件/.exec(x[1])[1], 0);
  return { hi: onaji(hiAll, want), ichi: onaji([...new Set(s.ichi)].sort(), want), masu: [d.D, d.A].every(k => s.chip[k].n === s.hi[k].length && s.chip[k].lab.includes(`予定${s.hi[k].length}件`)), iro: iro === want.length };
}
const zen = x => Object.values(x).every(Boolean);
async function tukiKiri(c) {   // 両方 → 個人だけ → ファミリーだけ → 両方。わざと壊した版(部分11)でも使う
  const d = await tukiShoki(c), out = {}, KO = teDe('個人'), FA = teDe('ファミリー'), HO = teDe('ほか'); const go = async (k, h) => { const s = await c.ev(TUKI(d)); out[k] = { ...tukiAu(s, d, h), s }; delete out[k].s; out[k + 'S'] = s; };
  await go('ryouhou', [...KO, ...FA, ...HO]); await mosu(c, 'ファミリー'); await go('kojin', [...KO, ...HO]); await mosu(c, '個人'); await go('family', [...FA, ...HO]); await mosu(c, '個人'); await go('modosu', [...KO, ...FA, ...HO]); return out;
}
// 旅行: 韓国の日に、カレンダーの予定を置く。2つ目は行き先と同じ名前・同じ時刻(二重に出さない)、3つ目は同じ名前で違う時刻(出す)
const KAN = [['2026-10-30', 'day1', 13], ['2026-10-31', 'day2', 10], ['2026-11-01', 'day3', 11], ['2026-11-02', 'day4', 9]];
const tabiMado = async (c, p, day) => { await c.nav(`${p}?trip=2026-11-korea&day=${day}`); await c.until(`document.querySelectorAll('#cards .card').length > 3 && active >= 0`, 15000); await c.sleep(250); };
const tabiKesu = c => c.ev(`try { sessionStorage.removeItem('trip-cal-on'); } catch (e) {} 0`);   // 押したまま見本なしの画面(shoki の始め)を開くと、読みに行ってしまうので先に消す
async function tabiShoki(c, day = 'day2') {
  await tabiKesu(c); await shoki(c); const d = KAN[+day.slice(3) - 1][0];
  await c.ev(SEED(d, [['kojin', 't1', '個人の電話', d + 'T12:00', d + 'T12:30', { description: '予約番号 9999' }], ['kojin', 't2', '光化門を観光', d + 'T10:30', d + 'T11:30', {}], ['kojin', 't3', '北村韓屋村を観光', d + 'T09:00', d + 'T09:30', { colorId: '11' }], ['family', 't4', '家族の記念日', d, '2026-11-03', {}], ['family', 't5', '車検の引き取り', d + 'T21:00', d + 'T22:00', {}], ['yomu', 't6', '読むだけの行事', d + 'T15:00', d + 'T16:00', {}]]));
  await c.ev(`sessionStorage.removeItem('trip-cal-on'); 0`); await tabiMado(c, 'index.html', day);
}
// 旅行の行き先の側(カード・番号・地図の印と線・点・items)。押しても1つも変わらないはずの物
const TABI = `(() => { const pins = [], sen = []; map.eachLayer(l => { if (l instanceof L.Polyline) sen.push(JSON.stringify([l.getLatLngs(), l.options.dashArray, l.options.color])); else if (l.options && l.options.title) pins.push(l.options.title); }); const cs = [...document.querySelectorAll('#cards .card')];
  return { cards: cs.map(x => x.textContent.replace(/\\s+/g, ' ').trim()), mieru: cs.filter(x => x.offsetHeight > 0).length, pins, sen: sen.sort(), dots: document.querySelectorAll('#dots span').length, items: items.map(x => [x.no, x.time, x.name, x.type]), days: document.querySelector('#days').innerText, visits: localStorage.getItem('trip-visits'), extra: localStorage.getItem('trip-extra') }; })()`;
const TASU = `(() => { const b = [...document.querySelectorAll('#tpKiri button')], o = document.querySelector('#tpKiri .off'), g = document.querySelector('#gcalBar'); return { on: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.c), ji: b.map(x => x.innerText.replace(/\\s+/g, ' ').trim()), off: o.offsetHeight ? o.innerText : '', gyo: document.querySelector('#tpRows').offsetHeight ? [...document.querySelectorAll('#tpRows a')].map(a => a.innerText.replace(/\\s+/g, ' ').trim()) : [], obi: g.offsetHeight ? g.innerText : '' }; })()`;
const tosu = async (c, k) => { await c.tap(`#tpKiri [data-c="${k}"]`); await c.until(`tc.state !== 'reading'`, 5000); await c.sleep(150); };
async function tabiKiri(c) {   // わざと壊した版でも使う
  await tabiShoki(c); const a = await c.ev(TABI); await tosu(c, '個人'); const k = await c.ev(TASU), b = await c.ev(TABI); await tosu(c, 'ファミリー'); const r = await c.ev(TASU), e = await c.ev(TABI); await tosu(c, '個人'); const f = await c.ev(TASU); await tosu(c, 'ファミリー'); const z = await c.ev(TASU), g = await c.ev(TABI);
  return { k, r, f, z, tasita: k.gyo.length > 0, onaji: [b, e, g].every(x => onaji(a, x)), nokoru: [b, e].every(x => x.mieru === a.cards.length), kazu: a.cards.length };
}
const BUBUN = {
  async 1(c, T) {
    await T('開いた時', async () => {
      await shoki(c); const s = await c.ev(`({ n: ${NAMES}, h: document.querySelector('#cards').clientHeight, sw: document.documentElement.scrollWidth, tabs: document.querySelectorAll('#njTabs a').length, top: document.querySelector('#njTop').getBoundingClientRect().height, mode: [...document.querySelectorAll('.mode-tabs')].filter(e => e.offsetHeight).length })`);
      ok('8件が縦に並ぶ', s.n.length === 8, s.n); ok('横にはみ出さない', s.sw <= W, s.sw); ok('赤いボタンとカレンダーの帯は1行(60px 以下)', s.top <= 60, s.top); ok('下のタブは5つ・上のタブと二重にならない', s.tabs === 5 && s.mode === 0, s);
      ok('開いただけではカレンダーの時刻も予定も変わらない', (await c.ev(DATA)).plans[(await c.ev(DATA)).t].length === 6);
    });
    await T('3つの見せ方', async () => {
      const h = () => c.ev(`[document.querySelector('#map').offsetHeight, document.querySelector('#cards').offsetHeight]`);
      await c.tap('#njModes [data-m=map]'); let a = await h(); ok('地図だけ', a[0] > 300 && a[1] === 0, a); ok('地図だけの時も次の予定が出る', /次は/.test(await c.text('#njNext')));
      await c.tap('#njModes [data-m=list]'); a = await h(); ok('予定だけ', a[0] === 0 && a[1] > 300, a); await hiraku(c); ok('見せ方を覚えている', await c.ev(`document.body.dataset.nj`) === 'list');
      await c.tap('#njModes [data-m=both]'); a = await h(); ok('地図と予定', a[0] > 100 && a[1] > 100, a);
    });
    await T('並び替え', async () => {
      const r = await narabikae(c); ok('≡ で順番が変わる', r.ugoita, r); ok('並び替えで時刻は変わらない(端末の予定もカレンダーも)', r.jikan && r.plans); ok('並び替えでカレンダーに書かない', r.kaki === 0, r.kaki);
      await hiraku(c); await c.sleep(500); ok('開き直しても並べた順のまま', J(await c.ev(NAMES)) === J(r.n1)); 
      await hipparu(c, '自由が丘デパート', '二子玉川公園を散歩'); await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('「元に戻す」で前の順に戻る', J(await c.ev(NAMES)) === J(r.n1), await c.ev(NAMES));
      ok('時刻の決まった予定には ≡ が出ない', !await c.ev(`!!${gyo('イッツコム', '.nj-grip[role]').slice(3)}`));
    });
    await T('お任せ順', async () => {
      await shoki(c); const a = await c.ev(DATA), n0 = await c.ev(NAMES); await c.tap('#njPlan'); const t = await c.text('#njPre'); ok('案が出る(この順にするまで変えない)', /お任せ順の案/.test(t) && J(await c.ev(NAMES)) === J(n0), t);
      ok('カフェはランチの後と伝える', /カフェはランチの後/.test(t), t); await c.tap('#njPre .yes'); await c.sleep(400); const n1 = await c.ev(NAMES), b = await c.ev(DATA);
      ok('この順にすると並びが変わる', J(n1) !== J(n0) && n1.indexOf('ランチ(玉川2丁目あたり)') < n1.indexOf('カフェ 古桑庵'), n1); ok('お任せ順でも時刻は変わらない・書かない', jikoku(a) === jikoku(b) && b.kaki.length === a.kaki.length);
      await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('元に戻せる', J(await c.ev(NAMES)) === J(n0));
    });
    await T('条件のラベル', async () => {
      await ireru(c, '今日は電車中心で、15時までに帰りたい'); ok('条件がラベルになる', await c.ev(`document.querySelectorAll('.nj-label').length`) === 2, await c.text('#njLabels')); ok('ボタンが「この条件で」に変わる', /この条件で/.test(await c.text('#njPlan')));
      await c.tap('.nj-label'); ok('ラベルを押すと外れる', await c.ev(`document.querySelectorAll('.nj-label.off').length`) === 1); await hiraku(c); ok('開き直しても条件が残る', await c.ev(`document.querySelectorAll('.nj-label').length`) === 2);
    });
    await T('行を開く・行けた・滞在', async () => {
      await shoki(c); await akeru(c, 'ランチ'); const t = await c.text(gyo('ランチ')); for (const k of ['行けた', '保留', '経路', '電車', '地図', '前の予定から', '滞在', '場所を変える', '大きな1日の予定']) ok(`行の中に「${k}」がある`, t.includes(k), t);
      const m0 = (await c.text(gyo('ランチ', '.nj-mid'))).match(/滞在(\d+)分/)?.[1]; await oshi(c, 'ランチ', '＋15'); const m1 = (await c.text(gyo('ランチ', '.nj-mid'))).match(/滞在(\d+)分/)?.[1]; ok('滞在を15分ふやせる', +m1 === +m0 + 15, [m0, m1]);
      await oshi(c, 'ランチ', '行けた'); await c.sleep(300); ok('「行けた」で下へ移る', (await c.ev(NAMES)).at(-1).includes('ランチ') || (await c.ev(NAMES)).at(-2).includes('ランチ'), await c.ev(NAMES)); await akeru(c, 'ランチ'); await oshi(c, 'ランチ', '行けた'); await c.sleep(300); ok('もう一度押すと戻る', !/行けた/.test(await c.text(gyo('ランチ', '.nj-mid span'))));
      await akeru(c, '玉川高島屋'); await oshi(c, '玉川高島屋', '保留'); await c.sleep(300); ok('「保留」が付く', /保留/.test(await c.text(gyo('玉川高島屋', '.nj-mid'))), [await c.text(gyo('玉川高島屋')), (await c.ev(DATA)).visits]);
      await c.tap(`js:document.querySelector('.nj-mv .etc')`); ok('移動のくわしく(車・経路リンク)', /車・タクシー/.test(await c.text('.nj-mvmore')) && await c.ev(`document.querySelectorAll('.nj-mvmore a').length`) === 3);
      await c.tap('.nj-big'); ok('大きな1日の予定が開く', await c.until(`!document.querySelector('#planner').hidden`)); ok('大きな画面にも同じ件数', await c.ev(`document.querySelectorAll('#plRows .pl-sw').length`) >= 7); await c.tap('#plClose');
    });
    await T('消す・元に戻す', async () => {
      await shoki(c); const b = await c.box(gyo('二子玉川公園', '.nj-mid')); await c.finger(b.x + 60, b.y, b.x - 50, b.y); await c.tap(gyo('二子玉川公園', '.nj-del')); await c.sleep(200); ok('左へなぞって消す', !(await c.ev(NAMES)).some(x => x.includes('二子玉川公園')));
      await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('元に戻す', (await c.ev(NAMES)).some(x => x.includes('二子玉川公園')) && (await c.ev(DATA)).plans[(await c.ev(DATA)).t].length === 6);
      await akeru(c, '玉川高島屋'); await oshi(c, '玉川高島屋', '行けた'); await c.sleep(300); for (let i = 0; i < 6; i++) await c.ev(`(() => { const k = items.findIndex(x => !x.gcal); if (k >= 0) askDelete(k); })()`); await c.sleep(300); ok('「行けた」の後に続けて消しても止まらない(カレンダーの2件だけ残る)', (await c.ev(NAMES)).length === 2, await c.ev(NAMES));
    });
  },
  async 2(c, T) {
    await T('予定を入れる・候補・［違う］', async () => {
      await shoki(c); const a = await c.ev(DATA); await ireru(c, '五島美術館に行く'); let b = await c.ev(DATA), x = b.plans[b.t].at(-1); ok('入れた予定がこの端末に入る', b.plans[b.t].length === 7 && x.lat === 35.61243, x); ok('端末の予定の形は前の版と同じ', Object.keys(x).sort().join() === KATACHI, Object.keys(x)); ok('この端末だけに入れた時はカレンダーに書かない', b.kaki.length === a.kaki.length);
      ok('［違う］が出る', /違う/.test(await c.text(gyo('五島美術館', '.nj-place')))); await oshi(c, '五島美術館', '違う'); ok('候補が出る', await c.until(`!!${gyo('五島美術館', '.nj-cands').slice(3)}`)); await oshi(c, '五島美術館', '場所なしにする'); await c.sleep(300); b = await c.ev(DATA); ok('場所なしにできる', b.plans[b.t].at(-1).lat === null);
      await ireru(c, 'ブルーボトルに行く'); ok('似た店がある時は候補から選ぶ', await c.until(`document.querySelectorAll('.nj-cand').length >= 2`), await c.text('#cards')); await c.tap('.nj-cand'); await c.sleep(300); b = await c.ev(DATA); ok('選ぶと場所が入る', b.plans[b.t].at(-1).lat > 35, b.plans[b.t].at(-1));
      await ireru(c, '明日の14時に五島美術館'); b = await c.ev(DATA); ok('「明日の14時」は明日に入る', Object.entries(b.plans).some(([d, l]) => d > b.t && l.some(y => y.time === '14:00' && /五島/.test(y.name))), await c.text('#njBubble')); ok('その日を開くリンクが出る', await c.ev(`document.querySelectorAll('#njBubble a.to').length`) === 1);
    });
    await T('ストック', async () => {
      await shoki(c); await c.tap('#njStock'); ok('下の「まだ行けてない」から開く', await c.until(`!document.querySelector('#stockSheet').hidden`)); ok('合計・行けた・まだ の数', /合計/.test(await c.text('#njBig3'))); ok('しぼり込み(国・エリア・地区・ジャンル・状態・並び)が全部ある', await c.ev(`document.querySelectorAll('#stockSheet .stock-filters select').length`) === 6 && await c.ev(`!!document.querySelector('#stockMapBtn').offsetWidth`));
      await c.tap(`js:[...document.querySelectorAll('#stockList li')].find(b => b.textContent.includes('九品仏')).querySelector('.tx')`); await c.sleep(500); const b = await c.ev(DATA); ok('押すとこの日に入る', b.plans[b.t].some(x => /九品仏/.test(x.name)), b.plans[b.t].length); await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('元に戻せる', !(await c.ev(DATA)).plans[b.t].some(x => /九品仏/.test(x.name)));
      const m = `js:[...document.querySelectorAll('#stockList li')].find(l => l.textContent.includes('九品仏')).querySelector('.tgb')`; if (await c.ev(`!!${m.slice(3)}`)) { await c.tap(m); await c.sleep(300); ok('ストックの「まだ/完了」が入れかわる', Object.keys((await c.ev(DATA)).marks || {}).length === 1); } else ok('ストックの「まだ/完了」のボタン', false, await c.ev(`document.querySelector('#stockList li')?.innerHTML`));
    });
    await T('日付', async () => {
      await shoki(c); await c.tap('#njDate'); ok('日の一覧が出る(7日前〜3週間先)', await c.until(`!document.querySelector('#njDays').hidden`) && await c.ev(`document.querySelectorAll('#njDays .dl a').length`) === 29); ok('カレンダーから選ぶ欄がある', await c.ev(`!!document.querySelector('#njPick')`));
      await c.tap(`js:[...document.querySelectorAll('#njDays .dl a')].find(a => a.textContent.includes('明日'))`); await c.until(`document.querySelectorAll('#cards .nj-row').length > 5`, 9000); await c.sleep(500); const t = await c.text('#cards'); ok('明日が開く(端末の予定とカレンダーの予定)', /清澄庭園/.test(t) && /打ち合わせ/.test(t) && /明日/.test(await c.text('#njDate')), t); ok('明日は朝10時に出る前提', /朝10時/.test(await c.text('#njLead')));
      await c.tap('#njBack'); await c.sleep(800); ok('今日に戻る', await c.until(`/今日/.test(document.querySelector('#njDate')?.innerText)`));
      await c.tap('#njDate'); await c.tap(`js:[...document.querySelectorAll('#njDays .dl a')].find(a => a.textContent.includes('昨日'))`); await c.until(`/昨日/.test(document.querySelector('#njDate')?.innerText)`); await c.until(`document.querySelectorAll('#cards .nj-row').length === 3`); ok('過ぎた日は組み直しできない', await c.ev(`document.querySelector('#njPlan').disabled`)); 
    });
    await T('下のタブ', async () => {
      await shoki(c); await c.tap('#njTabs [data-t=stock]'); ok('ストック', await c.until(`!document.querySelector('#stockSheet').hidden`)); await c.tap(`js:document.querySelector('#stockSheet [data-act=close]')`);
      await c.tap('#njTabs [data-t=menu]'); ok('設定(便利メニュー・交通費・家・今までの画面)', await c.until(`!document.querySelector('#toolSheet').hidden`) && /交通費/.test(await c.text('#toolSheet')) && /今までの画面に戻す/.test(await c.text('#toolSheet')) && /家/.test(await c.text('#njSet')));
      await c.tap(`js:document.querySelector('#njSet [data-n=old]')`); await c.sleep(900); ok('今までの横カードの画面に戻せる', await c.until(`document.querySelectorAll('#cards .card').length > 5 && !document.body.classList.contains('nj')`)); 
      await c.tap('#toolBtn'); await c.tap(`js:document.querySelector('#njSet [data-n=old]')`); await c.sleep(900); ok('新しい画面にもう一度できる', await c.until(`document.body.classList.contains('nj')`));
      await c.tap('#njTabs [data-t=month]'); await c.sleep(600); ok('月', await c.until(`document.querySelectorAll('.m-day[data-k]').length > 27`) && await c.ev(`document.querySelectorAll('#njTabs a').length`) === 5);
      await c.tap('#mkDaily').catch(() => {}); await c.tap(`js:document.querySelector('.m-day.today')`); await c.sleep(400); const goD = await c.ev(`[...document.querySelectorAll('a, button')].filter(b => b.offsetWidth && /日常|この日/.test(b.textContent)).map(b => b.textContent.trim())`); ok('月の日を押すと、その日へ行ける', goD.length > 0, goD);
      await c.ev(`location.href = '?mode=trip'`); await c.sleep(900); ok('旅行の画面は今まで通りの横カード', await c.until(`document.querySelectorAll('#cards .card').length > 0`) && !await c.ev(`document.body.classList.contains('nj')`) && await c.ev(`document.querySelectorAll('#njTabs a').length`) === 5);
    });
  },
  async 3(c, T) {
    const asu = async () => { await shoki(c); const t = await c.ev(`addDays(todayStr(), 1)`); await hiraku(c, '?mode=daily&date=' + t); await c.until(`/打ち合わせ/.test(document.querySelector('#cards').innerText)`); await c.sleep(500); return t; };
    await T('個人⇔ファミリー', async () => { const t = await asu(); void t; await akeru(c, '打ち合わせ'); await c.tap(gyo('打ち合わせ', '[data-calswap]')); await c.sleep(600); const b = await c.ev(DATA); ok('札を押すとファミリーへ移る(写しの中)', b.cal['family@mihon'].some(x => x.id === 'k2') && !b.cal['kojin@mihon'].some(x => x.id === 'k2'), [b.kaki, await c.text('#toast'), await c.text(gyo('打ち合わせ'))]); ok('行の字も「ファミリー」に変わる', /ファミリー/.test(await c.text(gyo('打ち合わせ', '.nj-mid')))); ok('時刻は変わらない', J(b.cal['family@mihon'].find(x => x.id === 'k2').start).includes('15:00')); });
    await T('予定を直す窓', async () => {
      await asu(); await akeru(c, '髪を切る'); await oshi(c, '髪を切る', '名前・時刻・色を直す'); ok('直す窓が開く(名前・日にち・時刻・終日・色)', await c.until(`!document.querySelector('#evEdit').hidden`) && await c.ev(`document.querySelector('#eeName').value === '髪を切る' && document.querySelector('#eeTm').value === '11:00' && document.querySelectorAll('#eeCols button').length > 3`));
      await c.ev(`document.querySelector('#eeName').value = '髪を切る(直した)'; document.querySelector('#eeTm').value = '11:30'; 0`); await c.tap('#eeSave'); await c.sleep(1200); const e = (await c.ev(DATA)).cal['kojin@mihon'].find(x => x.id === 'k3'); ok('名前と時刻が写しに入る', e.summary === '髪を切る(直した)' && e.start.dateTime.includes('11:30'), e);
      await c.until(`document.querySelectorAll('#cards .nj-row').length > 5`); ok('画面にも出る', /直した/.test(await c.text('#cards')) , await c.text('#cards'));
    });
    await T('消す時の確かめ', async () => {
      await asu(); await c.ev(`askDelete(items.findIndex(x => x.name.includes('友だちとお茶')))`); ok('ゲストのいる共有の予定は聞いてから', await c.until(`!document.querySelector('#delSheet').hidden`) && /1人/.test(await c.text('#delBody')) && /奥さん/.test(await c.text('#delBody')), await c.text('#delBody')); await c.tap(`js:document.querySelector('#delSheet [data-act=close]')`); ok('やめると残る', (await c.ev(NAMES)).some(x => x.includes('友だちとお茶')));
      ok('読むだけの予定は消すも直すも出ない', await c.ev(`(() => { const k = ${gyo('会社の行事').slice(3)}; return !!k && !k.querySelector('.nj-del') && !k.querySelector('[data-n=edit]'); })()`)); ok('終日の予定も出る', (await c.ev(NAMES)).some(x => x.includes('燃えるごみ')));
    });
    await T('カレンダーに入れる', async () => {
      await shoki(c); await c.tap('#njTypeBtn'); const o = await c.ev(`[...document.querySelectorAll('#njCal option')].map(x => x.textContent)`); ok('入れ先に 個人・ファミリー・この端末だけ', o.join() === '個人,ファミリー,この端末だけ' || (o.includes('個人') && o.includes('ファミリー') && o.length === 3), o); ok('前に「この端末だけ」を選んだ端末では、そのまま', await c.ev(`document.querySelector('#njCal').value`) === ''); await shoki(c, undefined, null); await c.tap('#njTypeBtn'); ok('まだ何も選んでいない端末は、本体の欄と同じくファミリー', await c.ev(`document.querySelector('#njCal').value`) === 'family@mihon'); await shoki(c); await c.tap('#njTypeBtn');
      await c.ev(`(() => { const s = document.querySelector('#njCal'); s.value = 'family@mihon'; s.onchange({ target: s }); })()`); await ireru(c, '20時に五島美術館'); await c.sleep(500); const b = await c.ev(DATA); ok('ファミリーを選ぶと写しのファミリーに入る', b.cal['family@mihon'].some(x => /五島/.test(x.summary) && x.start.dateTime.includes('20:00')), b.kaki); ok('一覧にも出る', (await c.ev(NAMES)).some(x => /五島/.test(x)));
      await c.tap('#pAdd'); ok('赤い「予定を入れる」は今までの窓', await c.until(`!document.querySelector('#qaSheet').hidden`)); await c.tap('#qaClose'); await c.tap('#njTypeBtn'); await c.tap(`js:document.querySelector('#njType [data-n=findp]')`); ok('「場所をさがす」で今までの欄(ストックから足す も)', await c.ev(`!!document.querySelector('#dQuery').offsetWidth && !!document.querySelector('#stockBtn').offsetWidth`));
    });
    await T('書き込みを止めた版', async () => {
      await shoki(c); await hiraku(c, '?mode=daily&tomeru=1'); await c.until(`document.querySelectorAll('#cards .nj-row').length > 7`); const a = await c.ev(DATA); await akeru(c, 'ヒカリエ'); await c.tap(gyo('ヒカリエ', '[data-calswap]')); ok('押すと「カレンダーに書きません」と出る', await c.until(`/カレンダーに書きません/.test(document.body.innerText)`), [await c.text('#toast'), await c.text(gyo('ヒカリエ'))]); const b = await c.ev(DATA); ok('写しも変わらない', J(a.cal) === J(b.cal)); await c.tap('#njTypeBtn'); ok('入れ先は「この端末だけ」だけ', await c.ev(`document.querySelectorAll('#njCal option').length`) === 1);
      ok('止めた後もその予定は元のまま出る', /ファミリー/.test(await c.text(gyo('ヒカリエ', '.nj-mid'))));
    });
    await T('前の版との行き来', async () => {
      const r = await yukiki(c); ok('前の版の予定が全部出る', ['前の版のコーヒー', '前の版の散歩', '前の版の韓国の店', '場所なしの用事'].every(x => r.mieru.includes(x)), r.mieru); ok('並び替えできる', r.nar.indexOf('場所なしの用事') < r.nar.indexOf('前の版の散歩'), r.nar); ok('足せる・消して戻せる', r.tasu.some(x => /五島/.test(x)) && r.modo.includes('前の版の散歩'), r); ok('消した1件だけなくなる', r.kesu);
      ok('ほかの予定は項目も中身もそのまま', r.nokoru, r.L); ok('ほかの日もそのまま', r.hoka); ok('ストックの印もそのまま', r.marks); ok('「行けた」も前の版で読める', r.itta); ok('カレンダーの時刻もそのまま', r.cal); ok('前の版の画面にも残りが全部出る', ['前の版の散歩', '前の版の韓国の店', '場所なしの用事', '五島美術館'].every(x => r.mae.some(y => y.includes(x))), r.mae); ok('足した予定の形は前の版と同じ', r.atarasii === KATACHI, r.atarasii);
    });
  },
  async 4(c, T) {
    const mic = () => c.text('#njMic'), bub = () => c.text('#njBubble'), ran = () => c.ev(`!document.querySelector('#njType').hidden`), koe = () => c.ev(`JSON.parse(localStorage.getItem('nichijo-koe') || '[]').at(-1)`), hajime = async () => { await shoki(c); await c.ev(`window.__srs = 0`); await c.tap('#njMic'); await c.sleep(80); };
    await T('声(Safari)', async () => {
      await hajime(); ok('押すと「聞いています」', /聞いています/.test(await mic())); await c.ev(`__sr.onstart(); __say('15時までに帰りたい', false); 0`); ok('話している間の言葉が出る', /15時まで/.test(await bub())); await c.ev(`__say('15時までに帰りたい', true); 0`); await c.until(`document.querySelectorAll('.nj-label').length === 1`); ok('話すと条件になる', /帰/.test(await c.text('#njLabels')) && !/聞いています/.test(await mic()));
      ok('記録に話した言葉は残らない', !/帰りたい/.test(J(await koe())) && (await koe()).how === 'ok', await koe());
    });
    await T('声がすぐ終わる', async () => {
      await hajime(); const sugu = `__sr.onstart(); __sr.onerror({ error: 'aborted', message: '' }); __sr.onend(); 0`; await c.ev(sugu); await c.sleep(500); ok('1回だけ自分でやり直す', await c.ev(`window.__srs`) === 2 && /聞いています/.test(await mic())); await c.ev(sugu); await c.sleep(200); ok('2回目もだめなら案内と文字の欄', /キーボードのマイク/.test(await bub()) && await ran() && !/聞いています/.test(await mic()), await bub()); ok('起きた事が記録に残る', (await koe()).how === 'guide' && (await koe()).tries === 2, await koe());
      await hajime(); await c.ev(`__sr.onstart(); __sr.onerror({ error: 'not-allowed', message: '' }); __sr.onend(); 0`); await c.sleep(200); ok('許可がない時の案内', /マイクの許可がありません/.test(await bub()) && await ran(), await bub());
      await hajime(); await c.sleep(300); await c.tap('#njMic'); await c.sleep(300); ok('手で止めた時は案内なしで閉じる', !/聞いています/.test(await mic()) && await c.ev(`document.querySelector('#njBubble').hidden`));
      await shoki(c); await c.ev(`window.webkitSpeechRecognition = undefined; 0`); await c.tap('#njMic'); await c.sleep(200); ok('声の機能がないブラウザでも文字の欄へ', /対応していません/.test(await bub()) && await ran());
    });
    // アプリの中: 話しかける相手(window.webkit)を見本に差しかえる
    const app = async mode => { await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__app = ${J(mode)}; window.__ask = []; window.webkit = { messageHandlers: { trav: { postMessage(m) { window.__ask.push(m.path); if (m.path === 'speech') return window.__app === 'atarasii' ? new Promise(r => { window.__kaesu = r; }) : Promise.reject('gcal unsupported'); if (m.path === 'speechStop') { window.__kaesu && window.__kaesu({ text: '', problem: '' }); return Promise.resolve(true); } if (m.path === 'gauth') return Promise.resolve(null); if (m.path === 'reading') return Promise.resolve([]); return Promise.resolve({ items: [] }); } } } }; document.documentElement && document.documentElement.classList.add('in-app'); addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('in-app'));` }); await shoki6(); };
    const shoki6 = async () => { await c.nav('nama.html?mode=privacy'); await c.ev(`localStorage.clear(); 0`); await hiraku(c); await c.sleep(900); };
    await T('古いアプリの中', async () => {
      await app('furui'); ok('予定が出る', (await c.ev(NAMES)).length >= 6, await c.ev(NAMES)); ok('下のタブを二重に出さない', await c.ev(`document.querySelectorAll('#njTabs').length`) === 0); await c.tap('#njMic'); await c.sleep(400); ok('黙って止まらず文字の欄へ', /まだこのボタンで話せません/.test(await bub()) && await ran() && !/聞いています/.test(await mic()), await bub());
      await c.tap('#pAdd'); await c.sleep(300); ok('「予定を入れる」でアプリの書きこむ画面を開かない', !(await c.ev(`window.__ask`)).includes('add') && await c.ev(`!document.querySelector('#qaSheet').hidden`)); 
    });
    await T('新しいアプリの中', async () => {
      await app('atarasii'); await c.tap('#njMic'); await c.sleep(200); ok('アプリの聞き取りに頼む', /聞いています/.test(await mic()) && (await c.ev(`window.__ask`)).includes('speech')); await c.ev(`window.__kaesu({ text: '電車中心で回りたい', problem: '' }); 0`); await c.until(`document.querySelectorAll('.nj-label').length === 1`); ok('返った言葉が条件になる', await c.ev(`document.querySelectorAll('.nj-label').length`) === 1);
      await c.tap('#njMic'); await c.sleep(100); await c.ev(`window.__kaesu({ text: '', problem: 'マイクと音声の聞き取りの許可がありません。' }); 0`); await c.sleep(200); ok('許可がない時はわけと文字の欄', /許可がありません/.test(await bub()) && await ran());
      await c.tap('#njMic'); await c.sleep(300); await c.tap('#njMic'); await c.sleep(300); ok('もう一度押すと止まる', (await c.ev(`window.__ask`)).includes('speechStop') && !/聞いています/.test(await mic()));
      ok('アプリの中でも書き込みを頼まない', !(await c.ev(`window.__ask`)).includes('add'));
    });
  },
  // わざと壊した版を渡して、上と同じ点検が NG を出すかを見る
  async 5(c0, T) {
    const kowasu = async (k, f) => { const c = await C(BASE, W, H, k); try { return await f(c); } finally { if (!Object.keys(c.broke).length) ok('壊した版が渡っている', false); await c.close(); } };
    await T('壊す(a) 並び替えで時刻も変える', async () => { const r = await kowasu({ 'gamen.js': [["before = loadOrder()[d]; setOrder(arr);", "before = loadOrder()[d]; setOrder(arr); { const all = loadDaily(); (all[d] || []).forEach((x, i) => { x.time = toHM(660 + i * 60); }); saveDaily(all); }"]] }, narabikae); ok('時刻の点検が NG になる(順番は動いている)', r.ugoita && !r.jikan, r); });
    await T('壊す(b) カレンダーに書く', async () => {
      const r = await kowasu({ 'gamen.js': [["before = loadOrder()[d]; setOrder(arr);", "before = loadOrder()[d]; setOrder(arr); gapi('calendars/family%40mihon/events/f1', { method: 'PATCH', body: '{}' });"]] }, narabikae); ok('書き込みを1回呼ぶと、並び替えの点検が NG になる', r.kaki === 1, r.kaki);
      const s = await kowasu({ 'gamen.js': [["before = loadOrder()[d]; setOrder(arr);", "before = loadOrder()[d]; setOrder(arr); { const x = new XMLHttpRequest(); x.open('POST', 'https://www.googleapis.com/calendar/v3/calendars/family%40mihon/events'); x.send('{}'); }"]] }, async c => { await narabikae(c); return google(c).length; }); ok('元栓を通らずに Google へ送っても、通信の見張りが NG になる', s === 1, s);
    });
    await T('壊す(c) 前の版の項目を1つ落とす', async () => { const r = await kowasu({ 'index.html': [["localStorage.setItem(DAILY_KEY, JSON.stringify(v)); return true;", "localStorage.setItem(DAILY_KEY, JSON.stringify(v, (k, x) => k === 'memo' ? undefined : x)); return true;"]] }, yukiki); ok('前の版との行き来の点検が NG になる', !r.nokoru); });
  },
  // 前からある、出番の少ない機能: 次の便・今いる店・地図の長押し・外からの取り込み・着いたら自動で「行けた」
  6: async (c, T) => {
    await T('次の便と自動の「行けた」', async () => {
      await shoki(c); await c.ev(`(() => { const p = JSON.parse(localStorage.getItem('daily-plans')), t = new Date().toLocaleDateString('sv', { timeZone: 'Asia/Tokyo' }); p[t].push({ id: 9001, name: '東急バスで移動', time: '15:00', after: '', memo: '【時刻表】\\n乗り場: 3番\\n路線: 見本の線\\n14: 05 35\\n15: 10 40\\n16: 15\\n【/時刻表】', lat: 35.6243, lng: 139.6484, country: 'jp' }); localStorage.setItem('daily-plans', JSON.stringify(p)); })()`);
      await hiraku(c); await c.until(`document.querySelectorAll('#cards .nj-row').length > 8`, 6000); await c.sleep(800);
      ok('着いた所は自動で「行けた」', JSON.stringify((await c.ev(DATA)).visits || '').includes('done'), (await c.ev(DATA)).visits);
      await akeru(c, '東急バスで移動'); const t = await c.text(gyo('東急バスで移動')); ok('行の中に「次の便」が出る', /次の便/.test(t) && /15:10/.test(t), t); ok('出る時刻も出る(現在地が分かって3秒ほどで)', await c.until(`/に着くには/.test(${gyo('東急バスで移動').slice(3)}?.innerText || '')`, 6000));
    });
    await T('今ここから、今いる店を足す', async () => {
      await shoki(c); await c.ev(`(() => { const f = window.fetch; window.fetch = (u, o) => /searchNearby/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ places: [{ displayName: { text: '見本の喫茶' }, formattedAddress: '世田谷区玉川3丁目', location: { latitude: 35.6200, longitude: 139.6200 } }] }))) : f(u, o); me = [35.6200, 139.6200]; })()`);
      await c.tap('#nowBtn'); ok('近くの店が出る', await c.until(`[...document.querySelectorAll('.sheet, .sheet-wrap')].some(x => x.offsetHeight && /見本の喫茶/.test(x.innerText))`, 6000));
    });
    await T('地図の長押し', async () => {
      await shoki(c); await akeru(c, 'カフェ 古桑庵'); await oshi(c, 'カフェ 古桑庵', '大きな1日の予定'); await c.until(`!!plMap`, 6000); await c.sleep(600);
      await c.ev(`plMap.fire('contextmenu', { latlng: plMap.getCenter() }); 0`); ok('「ここを足す」が出る', await c.until(`/ここを足す/.test(document.querySelector('.drop-pop')?.innerText || '')`, 4000)); ok('「場所をここにする」も出る', /場所をここにする/.test(await c.text('.drop-pop')));
    });
    await T('外からの取り込み', async () => {
      await shoki(c); const h = await c.ev(`btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([{ date: new Date().toLocaleDateString('sv', { timeZone: 'Asia/Tokyo' }), name: '取り込んだ店', time: '17:30', memo: '', lat: 35.61, lng: 139.63 }])))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')`);
      await hiraku(c, '?mode=daily&x=1#add=' + h); ok('取り込んだ予定が一覧に出る', await c.until(`${NAMES}.includes('取り込んだ店')`, 6000), await c.ev(NAMES)); ok('カレンダーには書かない', !(await c.ev(DATA)).kaki.length);
    });
  },
  // 個人・ファミリーの切りかえ
  7: async (c, T) => {
    await T('ボタンの形', async () => {
      await kiriShoki(c); await naraberu(c); const s = await c.ev(MIE); ok('はじめは両方オン・件数が出る', onaji(s.on, ['個人', 'ファミリー']) && /個人 2$/.test(s.ji[0]) && /ファミリー 2$/.test(s.ji[1]) && s.ji.every(x => x.includes('✓')) && !s.off, s);
      ok('両方の時は全部出る', s.n.length === 10 && aru(s, [...KOJIN, ...FAMI]) && bango(s), s);
      const k = await c.ev(`(() => { const r = q => document.querySelector(q).getBoundingClientRect(), b = [...document.querySelectorAll('#njKiri button')], g = document.querySelector('#gcalBar'); return { h: r('#njKiri').height, sw: document.documentElement.scrollWidth, haba: b.every(x => x.scrollWidth <= x.clientWidth + 1), ichi: r('#njKiri').top >= r('#njTop').bottom - 1 && r('#njKiri').bottom <= r('#cards').top + 1, iro: b.map(x => getComputedStyle(x).backgroundColor), y: b.map(x => x.getBoundingClientRect().top), cards: r('#cards').height, obi: g && g.offsetHeight > 0 }; })()`);
      ok('一覧のすぐ上に1行(50px 以下)で、字が切れない', k.h <= 50 && k.haba && k.ichi && k.sw <= W && k.y[0] === k.y[1], k); ok('色は札と同じ', onaji(k.iro, ['rgb(26, 115, 232)', 'rgb(47, 158, 68)']), k.iro); ok('一覧は前(幅393で220px)と同じくらいの高さ・カレンダーの帯も残る', k.cards >= 210 && k.obi, k);
    });
    await T('片方だけの時に出る物', async () => {
      await kiriShoki(c); await naraberu(c); const a = await c.ev(MIE); await osu(c, 'ファミリー'); let s = await c.ev(MIE);
      ok('個人だけ: 一覧・地図の印と線・次は、に家族の予定がない', nai(s, FAMI) && aru(s, KOJIN) && s.n.length === 8 && bango(s), s); ok('端末だけの予定はそのまま', NARABI.filter(x => ![KO, FA].includes(x)).every(x => s.n.includes(x)), s.n);
      ok('外している事と、重なりを1行で見せる', /ファミリーの予定2件を外しています/.test(s.off), s.off); ok('✓ が消える', !s.ji[1].includes('✓') && s.ji[0].includes('✓'), s.ji); ok('帰宅の見込みが変わる', /帰宅の見込み/.test(s.home) && s.home !== a.home, [a.home, s.home]);
      await c.tap('#njModes [data-m=map]'); await c.sleep(200); ok('「地図だけ」でも外している事が出る', /ファミリーの予定2件を外しています/.test(await c.text('#njNext')), await c.text('#njNext')); await c.tap('#njModes [data-m=both]');
      await osu(c, '個人'); s = await c.ev(MIE); ok('最後の1つを押すと、もう片方に切りかわる(両方は消えない)', onaji(s.on, ['ファミリー']) && nai(s, KOJIN) && aru(s, FAMI) && s.n.length === 8 && bango(s), s); ok('16:00 の予定と重なる時は時刻も出る形', /個人の予定2件を外しています/.test(s.off), s.off);
      await c.tap('#njPlan'); await c.sleep(300); const t = await c.text('#njPre'); ok('ファミリーだけのお任せ順に個人の予定が入らない', KOJIN.every(k => !t.includes(k)) && t.includes(FA), t); await c.ev(`document.querySelector('#njPlan').scrollIntoView(); 0`);
      await hiraku(c); await c.sleep(600); await osu(c, '個人'); s = await c.ev(MIE); ok('両方に戻すと、元の順で全部ある', s.n.length === 10 && onaji(hima(s.n), hima(a.n)) && bango(s) && !s.off, [a.n, s.n]); ok('帰宅の見込みも元に戻る', s.home === a.home, [a.home, s.home]);
    });
    await T('重なりの知らせ', async () => {
      await kiriShoki(c); await c.ev(`(() => { const o = JSON.parse(localStorage.getItem('mihon-cal')); const e = o.ev['family@mihon'].find(x => x.id === 'f1'); e.start.dateTime = o.day + 'T12:00:00+09:00'; e.end.dateTime = o.day + 'T13:00:00+09:00'; localStorage.setItem('mihon-cal', JSON.stringify(o)); return 0; })()`);
      await hiraku(c); await c.sleep(700); await osu(c, 'ファミリー'); const s = await c.ev(MIE); ok('外した予定の時刻が出る', /12:00 の予定と重なりそう/.test(s.off), s.off);
      const w = await c.ev(`document.querySelector('#njKiri').getBoundingClientRect().height`); ok('知らせが付いても低いまま(90px 以下)', w <= 90, w); await c.tap('#njPlan'); await c.sleep(300); ok('お任せ順の案にも出る', /12:00 の予定と重なりそう/.test(await c.text('#njPre')), await c.text('#njPre'));
    });
    await T('お任せ順', async () => {
      const r = await kiriAn(c); ok('外した予定が案に入らない', r.nai, r.an); await c.tap('#njPre .yes'); await c.sleep(400); const m = await c.ev(MIE); await osu(c, 'ファミリー'); const z = await c.ev(MIE); ok('この順にしても、外した予定が残っている', z.n.length === 10 && aru(z, FAMI) && onaji(hima(z.n).filter(x => !FAMI.includes(x)), hima(m.n)), [m.n, z.n]);
    });
    await T('片方だけの時の操作', async () => {
      const k = await kiriKesu(c); ok('消す: 押した予定だけが消える', k.hitotsu, k); ok('消す: 両方に戻すと、ほかは全部ある', k.zenbu, k);
      await osu(c, '個人'); await kesu(c, 'カフェ 古桑庵'); await c.sleep(100); await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('消した後の「元に戻す」で戻る', (await c.ev(MIE)).n.includes('カフェ 古桑庵'));
      const r = await kiriNarabi(c); ok('並び替え: 動かせる', r.ugoita, r); ok('並び替え: 外した予定の順番も記録に残る', r.kiroku, r.o); ok('並び替え: 両方に戻すと、外した予定が元の場所にある', r.mae && r.zenbu, r); ok('並び替え: 開き直しても同じ', r.hiraku, r);
      await osu(c, 'ファミリー'); const a = await c.ev(MIE); await hipparu(c, KO, '二子玉川公園'); const u = await c.ev(MIE); ok('並び替え: いちばん上へも動かせる', u.n[0] === KO, [a.n, u.n]); await c.tap('#undoBars .undo-bar:last-child button'); await c.sleep(300); ok('並び替えの「元に戻す」', onaji((await c.ev(MIE)).n, a.n)); await osu(c, 'ファミリー'); ok('そのあと両方に戻しても、元の順のまま', onaji(hima((await c.ev(MIE)).n), hima(r.r)), [(await c.ev(MIE)).n, r.r]);
      await osu(c, 'ファミリー'); await akeru(c, 'カフェ 古桑庵'); ok('開く: 押した行が開く', await c.ev(`[...document.querySelectorAll('#cards .nj-open .nj-mid b')].map(b => b.textContent).join()`) === 'カフェ 古桑庵'); await oshi(c, 'カフェ 古桑庵', '行けた'); await c.sleep(300);
      ok('行けた: 押した予定だけに付く', await c.ev(`items.filter(x => visitOf(x)).map(x => x.name).filter(x => !x.includes('コーヒー')).join()`) === 'カフェ 古桑庵', await c.ev(`items.filter(x => visitOf(x)).map(x => x.name)`));
    });
    await T('自動の「行けた」と大きな画面', async () => {
      await kiriShoki(c, 'ファミリー', true); await c.sleep(600); ok('外している予定には、着いても自動の「行けた」が付かない', !await c.ev(`!!visitOf(items.find(x => x.name === ${J(FA)}))`)); await kiriShoki(c, '', true); ok('出している時は付く(この点検が効いている)', await c.until(`!!visitOf(items.find(x => x.name === ${J(FA)}))`, 4000));
      await kiriShoki(c); await naraberu(c); await osu(c, 'ファミリー'); await akeru(c, 'カフェ 古桑庵'); await oshi(c, 'カフェ 古桑庵', '大きな1日の予定'); await c.until(`!!plMap`, 6000); await c.sleep(500); const t = await c.text('#plRows'); ok('大きな画面にも外した予定が出ない・外している事が出る', FAMI.every(k => !t.includes(k)) && t.includes(KO) && /ファミリーの予定2件を外しています/.test(t), t);
      const h = await c.ev(`(() => { const i = items.findIndex(x => x.name === '自由が丘デパート'), t = items.findIndex(x => x.name === 'カフェ 古桑庵'); NJ.dropAt(i, t); return items.map(x => x.name); })()`); ok('大きな画面で並べても、外した予定が残る', h.length === 10 && h.indexOf('自由が丘デパート') < h.indexOf('カフェ 古桑庵') && h[h.indexOf(FA) - 1] === '二子玉川公園を散歩', h);
    });
    await T('日ごとに覚える', async () => {
      await kiriShoki(c); await osu(c, '個人'); const t = (await c.ev(DATA)).t, a = await c.ev(`addDays(${J(t)}, 1)`); await hiraku(c, '', await c.ev(`dailyHref(${J(a)}).replace(/^.*\\//, '')`)); await c.until(`${NAMES}.length > 6`, 6000); await c.sleep(300); ok('別の日は両方オンから', (await c.ev(MIE)).on.length === 2 && await c.ev(`data.date`) === a, await c.ev(MIE));
      await hiraku(c); await c.sleep(600); ok('戻ると選んだ形のまま', onaji((await c.ev(MIE)).on, ['ファミリー'])); const v = (await c.ev(DATA)).view; ok('覚えるのは日ごとの1項目だけ', v.days[t].off === '個人' && !(v.days[a] || {}).off, v.days);
      await osu(c, '個人'); ok('両方に戻すと項目も消える', !('off' in (await c.ev(DATA)).view.days[t]));
    });
    await T('足す・移す', async () => {
      await kiriShoki(c); await osu(c, 'ファミリー'); const t = (await c.ev(DATA)).t; await c.ev(`gcalAdd(${J(t)}, { name: '家族に足した', lat: null, lng: null }, 'family@mihon', {}).then(() => 0)`); ok('外したカレンダーに足すと、自動で出す方に戻る', !(await c.ev(DATA)).view.days[t].off); await hiraku(c); await c.sleep(600); let s = await c.ev(MIE); ok('足した予定が見える', s.n.includes('家族に足した') && s.on.length === 2, s.n);
      await osu(c, 'ファミリー'); await c.ev(`gcalAdd(${J(t)}, { name: '個人に足した', lat: null, lng: null }, 'kojin@mihon', {}).then(() => 0)`); ok('出している方に足した時は、選んだ形のまま', (await c.ev(DATA)).view.days[t].off === 'ファミリー');
      await kiriShoki(c); await naraberu(c); await osu(c, 'ファミリー'); await c.ev(`swapCal(items.findIndex(x => x.name === ${J(KO)})).then(() => 0)`); await c.sleep(300); s = await c.ev(MIE); ok('個人 → ファミリーに移すと、件数と一覧がすぐ合う', /個人 1$/.test(s.ji[0]) && /ファミリー 3$/.test(s.ji[1]) && nai(s, [KO, ...FAMI]) && /3件/.test(s.off) && bango(s), s);
    });
    await T('変えない物', async () => {
      await kiriShoki(c); await naraberu(c); const a = await c.ev(DATA); await osu(c, 'ファミリー'); await osu(c, '個人'); await osu(c, '個人'); const b = await c.ev(DATA); ok('切りかえでは予定・順番・店の印・カレンダーが変わらない・書かない', ['plans', 'order', 'marks', 'cal'].every(k => onaji(a[k], b[k])) && b.kaki.length === a.kaki.length, [a.order, b.order]);
    });
  },
  // 切りかえを、わざと壊した版で見る
  8: async (c0, T) => {
    const kowasu = async (k, f) => { const c = await C(BASE, W, H, k); try { return await f(c); } finally { if (!Object.keys(c.broke).length) ok('壊した版が渡っている', false); await c.close(); } };
    await T('壊す(a) お任せ順だけ外した予定も入れる', async () => { const r = await kowasu({ 'gamen.js': [["const preItems = () => seen().map(ji)", "const preItems = () => items.map(ji)"]] }, kiriAn); ok('お任せ順の点検が NG になる(案は出ている)', r.an.includes(KO) && !r.nai, r.an); });
    await T('壊す(b) 番号を絞ったあとの並びで消す', async () => { const r = await kowasu({ 'gamen.js': [["askDelete(items.indexOf(byId(d.id)))", "askDelete(seen().indexOf(byId(d.id)))"]] }, kiriKesu); ok('消す点検が NG になる', !r.hitotsu && !r.zenbu, r); });
    await T('壊す(c) 並び替えで外した予定の順を捨てる', async () => { const r = await kowasu({ 'gamen.js': [["items.forEach((h, k) => { if (!hid(h)) return; let p", "items.forEach((h, k) => { return; let p"]] }, kiriNarabi); ok('並び替えの点検が NG になる(動いてはいる)', r.ugoita && !r.kiroku, r); });
  },
  // 月の切りかえ
  9: async (c, T) => {
    await T('月: 両方・個人だけ・ファミリーだけ', async () => {
      const o = await tukiKiri(c), s = o.ryouhouS; ok('はじめは両方オン・件数が出る', onaji(s.on, ['個人', 'ファミリー']) && s.ji[0] === '✓ 個人 3' && s.ji[1] === '✓ ファミリー 3' && !s.off, s.ji);
      for (const [k, t] of [['ryouhou', '両方'], ['kojin', '個人だけ'], ['family', 'ファミリーだけ'], ['modosu', '両方に戻す']]) ok(`${t}: マス・選んだ日・一覧・色のボタンの件数が合う(色つき・種類の色・2日続く予定も)`, zen(o[k]), [o[k], o[k + 'S']]);
      ok('外している件数を1行で出す', o.kojinS.off === 'ファミリーの予定3件を外しています' && o.familyS.off === '個人の予定3件を外しています' && !o.modosuS.off, [o.kojinS.off, o.familyS.off]); ok('最後の1つを押すと、もう片方に切りかわる', onaji(o.kojinS.on, ['個人']) && onaji(o.familyS.on, ['ファミリー']));
    });
    await T('月: 形と並び', async () => {
      const d = await tukiShoki(c), k = await c.ev(`(() => { const r = q => document.querySelector(q).getBoundingClientRect(), b = [...document.querySelectorAll('#mKiri button')]; return { h: r('#mKiri').height, y: b.map(x => x.getBoundingClientRect().top), bh: r('#mKiri button').height, haba: b.every(x => x.scrollWidth <= x.clientWidth + 1), sw: document.documentElement.scrollWidth, ichi: r('#mKiri').top >= r('#mAdd').bottom && r('#mKiri').bottom <= r('#mLegend').top, iro: b.map(x => getComputedStyle(x).backgroundColor) }; })()`);
      ok('赤い「予定を入れる」と色のボタンの間に1列・字が切れない', k.h <= 50 && k.bh === 38 && k.haba && k.ichi && k.sw <= W && k.y[0] === k.y[1], k); ok('色は日常のボタンと同じ', onaji(k.iro, ['rgb(26, 115, 232)', 'rgb(47, 158, 68)']), k.iro);
      // マス・色のボタンの見た目は前のまま: 前の版と同じ予定で、字と大きさを比べる
      const KATA = `(() => { const q = s => [...document.querySelectorAll(s)].map(x => { const r = x.getBoundingClientRect(), g = getComputedStyle(x); return [x.innerText, Math.round(r.width), Math.round(r.height), g.fontSize, g.backgroundColor, g.color]; }); return [q('#mGrid > *'), q('#mGrid .m-chip'), q('#mLegend .m-lg'), q('#mPanel'), q('#mAdd')]; })()`;
      const ima = await c.ev(KATA); await c.nav('mae.html?mode=month&show=daily'); await c.until(`mState === 'on'`, 8000); await c.sleep(200); await c.ev(`mSize = '1'; mView = 'month'; mSel = ${J(d.D)}; monthRender(); 0`); ok('両方オンの時、マス・札・色のボタン・選んだ日は前の版と同じ(字・大きさ・色)', onaji(ima, await c.ev(KATA)));
    });
    await T('月: 色のボタンとの組み合わせ', async () => {
      const d = await tukiShoki(c); await c.ev(`document.querySelector('#mLegend').scrollIntoView(); 0`); await c.tap(`#mLegend [data-k="kind-車"]`); await c.sleep(150); let s = await c.ev(TUKI(d)); ok('車の色だけ外す: 個人と家族の車の予定が両方消える', !s.ichi.includes('車検の引き取り') && !s.ichi.includes('オイル交換(自分)') && s.ichi.includes('家族で外食'), s.ichi);
      await mosu(c, 'ファミリー'); s = await c.ev(TUKI(d)); ok('さらにファミリーを外す: 両方の条件で絞る', onaji([...new Set(s.ichi)].sort(), ['見本の会議', '赤く塗った個人の予定', ...teDe('ほか')].sort()), s.ichi); ok('色のボタンの「車」は、出ている方(個人)の1件だけになる', s.iro.some(x => x[0] === 'kind-車' && /1件/.test(x[1])), s.iro);
      await c.tap(`#mLegend [data-k="kind-車"]`); await c.sleep(150); s = await c.ev(TUKI(d)); ok('車の色を戻す: 個人の車だけ戻る', s.ichi.includes('オイル交換(自分)') && !s.ichi.includes('車検の引き取り'), s.ichi);
    });
    await T('月: 出さない所・覚え方', async () => {
      let d = await tukiShoki(c); await mosu(c, 'ファミリー'); await c.tap('#mkTrip'); await c.sleep(200); let s = await c.ev(TUKI(d)); ok('月の中で「旅行」にすると、ボタンも1行も出ない', !s.kiri && !s.off); await c.tap('#mkDaily'); await c.sleep(200); s = await c.ev(TUKI(d)); ok('日常に戻すと、選んだ形のまま', s.kiri && onaji(s.on, ['個人']), s.on);
      await c.tap('#mNext'); await c.until(`mState === 'on'`, 5000); await c.tap('#mPrev'); await c.until(`mState === 'on'`, 5000); await c.sleep(150); ok('月を送っても、選んだ形のまま', onaji((await c.ev(TUKI(d))).on, ['個人']));
      const L = await c.ev(`JSON.stringify([...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(k => /kiri|trip-cal/.test(k)))`); ok('端末には覚えない', L === '[]' && !(await c.ev(DATA)).view.days, L);
      await c.nav('index.html?mode=month&show=daily'); await c.until(`mState === 'on'`, 8000); ok('次に開くと両方オン', (await c.ev(TUKI(d))).on.length === 2);
      d = await tukiShoki(c, '&embed=add'); await c.ev(`mCalOff = 'ファミリー'; monthRender(); 0`); s = await c.ev(TUKI(d)); ok('アプリに埋めこんだ月には出ない・予定も消えない', !s.kiri && s.hi[d.D].includes('家族で外食'), [s.kiri, s.hi]);
      d = await tukiShoki(c, '', `{ const p = JSON.parse(localStorage.getItem('daily-plans')); p[Object.keys(p)[0]].push({ id: 6, name: '家族で外食', time: '', after: '', memo: '', lat: null, lng: null, country: 'jp' }); localStorage.setItem('daily-plans', JSON.stringify(p)); }`); s = await c.ev(TUKI(d)); const n0 = s.hi[d.D].filter(x => x === '家族で外食').length; await mosu(c, 'ファミリー'); s = await c.ev(TUKI(d)); ok('同じ名前の「行きたい場所」は、家族の予定を外しても残る', n0 === 1 && s.hi[d.D].filter(x => x === '家族で外食').length === 1, [n0, s.hi]);
      await c.ev(`(() => { const o = JSON.parse(localStorage.getItem('month-cache')); for (const k in o) o[k].ev.forEach(e => delete e.cl); localStorage.setItem('month-cache', JSON.stringify(o)); mData = mCacheAll()[mYM(mY, mM)]; mCalOff = 'ファミリー'; monthRender(); return 0; })()`); s = await c.ev(TUKI(d)); ok('札のない古い覚えは、消さずに全部出す', s.hi[d.A].includes('車検の引き取り'), s.hi);
    });
  },
  // 旅行に足す
  10: async (c, T) => {
    await T('旅行: 押す前は前の版と同じ(韓国の全部の日)', async () => {
      await shoki(c); for (const [d, day, n] of KAN) { await tabiMado(c, 'mae.html', day); const a = await c.ev(TABI); await tabiMado(c, 'index.html', day); const b = await c.ev(TABI), t = await c.ev(TASU); ok(`${d}: カード${n}件・番号・印・線・日付の列が同じ`, a.cards.length === n && b.mieru === n && onaji(a, b), [a.cards.length, b.cards.length, a.pins, b.pins]); ok(`${d}: はじめは両方オフ・行も帯も出ない`, !t.on.length && !t.gyo.length && !t.obi && !t.off && onaji(t.ji, ['個人', 'ファミリー']), t); }
      ok('押すまでカレンダーを読みに行かない', await c.ev(`tc.ev === null`));
    });
    await T('旅行: 押すと足され、もう一度で消える', async () => {
      const r = await tabiKiri(c); ok('個人を押す: 時刻の順・札・どの番号のあと', onaji(r.k.gyo, ['09:00 個人 北村韓屋村を観光 ①の前', '12:00 個人 個人の電話 ②のあと']) && onaji(r.k.on, ['個人']), r.k); ok('同じ名前・同じ時刻の行き先は二重に出さない(件数にも入れない)', r.k.ji[0] === '✓ 個人 2', r.k.ji);
      ok('ファミリーも押す: 両方が時刻の順(終日が先)', onaji(r.r.gyo, ['終日 ファミリー 家族の記念日', '09:00 個人 北村韓屋村を観光 ①の前', '12:00 個人 個人の電話 ②のあと', '21:00 ファミリー 車検の引き取り ⑤のあと']), r.r); ok('個人をもう一度: 個人だけ消える', r.f.gyo.length === 2 && r.f.gyo.every(x => /ファミリー/.test(x)), r.f); ok('ファミリーをもう一度: 両方オフにできる', !r.z.gyo.length && !r.z.on.length && !r.z.off, r.z);
      ok('行き先・番号・地図の印と線・点・items・「行けた」は、押しても1つも変わらない', r.onaji && r.nokoru && r.kazu === 10, r.kazu); ok('読むだけのカレンダー・説明欄は出ない', !/読むだけ|9999/.test(J(r)));
    });
    await T('旅行: 形', async () => {
      await tabiShoki(c); await tosu(c, '個人'); await tosu(c, 'ファミリー'); const k = await c.ev(`(() => { const r = q => document.querySelector(q).getBoundingClientRect(), g = [...document.querySelectorAll('#tpRows a')], b = [...document.querySelectorAll('#tpKiri button')]; return { sw: document.documentElement.scrollWidth, haba: b.every(x => x.scrollWidth <= x.clientWidth + 1), g: g.map(x => [x.offsetHeight, x.scrollWidth <= x.clientWidth + 1]), cards: r('#cards').height, soko: r('#cards').bottom <= innerHeight + 1, jun: r('#tpKiri').bottom <= r('#tpRows').top + 1 && r('#tpRows').bottom <= r('#cards').top }; })()`);
      ok('横にはみ出さない・行は38px・カードの上', k.sw <= W && k.haba && k.g.every(x => x[0] === 38 + 1 || x[0] === 38 && x[1]) && k.jun && k.soko, k); ok('4件足しても、カードが140px 以上残る', k.cards >= 140, k.cards);
    });
    await T('旅行: 覚え方と、押した先', async () => {
      await tabiShoki(c); await tosu(c, 'ファミリー'); await c.tap(`js:[...document.querySelectorAll('#days a')].find(a => /day=day3/.test(a.href))`); await c.until(`typeof tc !== 'undefined' && DAY === 'day3' && tc.state === 'on'`, 9000); await c.sleep(200); let s = await c.ev(TASU); ok('日を変えても、選んだ形のまま(旅行の日ごとではない)', onaji(s.on, ['ファミリー']) && s.gyo.length === 1 && /終日 ファミリー 家族の記念日/.test(s.gyo[0]), s);
      await tosu(c, '個人'); s = await c.ev(TASU); ok('足す予定がない日は、そう言う', /この日に足す個人の予定はありません/.test(s.off), s); ok('端末にずっとは覚えない(閉じたら両方オフ)', await c.ev(`!Object.keys(localStorage).includes('trip-cal-on') && !!sessionStorage.getItem('trip-cal-on')`)); ok('日常の選び方は変わらない', !(await c.ev(DATA)).view.days);
      await tabiMado(c, 'index.html', 'day2'); await c.until(`tc.state === 'on'`, 5000); await c.sleep(200); await c.tap(`js:[...document.querySelectorAll('#tpRows a')].find(a => a.textContent.includes('個人の電話'))`); ok('行を押すと、日常のその日が開く', await c.until(`typeof data !== 'undefined' && DAILY && data.date === '2026-10-31'`, 9000), await c.ev('location.href'));
    });
    await T('旅行: つながっていない時・読めない時', async () => {
      await tabiShoki(c); await c.ev(`window.__go = []; gcalConnect = s => { __go.push([s, sessionStorage.getItem('trip-pick'), location.search]); }; localStorage.removeItem('gcal-token'); 0`); await tosu(c, '個人'); let s = await c.ev(TASU); ok('押したら、今ある「つなぐ」の案内が出る', /カレンダーとつなぐ/.test(s.obi) && /つなぐと/.test(s.off) && !s.gyo.length, s);
      await c.tap('#gcalBar'); const g = await c.ev('__go'); ok('案内を押すとつなぎに行き、旅行のこの日へ戻る', g.length === 1 && g[0][0] === false && g[0][1] === '2026-11-korea|day2' && /trip=2026-11-korea&day=day2/.test(g[0][2]), g); await tosu(c, '個人'); s = await c.ev(TASU); ok('もう一度押すと案内も消える', !s.obi && !s.off, s);
      await c.ev(`localStorage.setItem('gcal-token', JSON.stringify({ v: 'mihon', exp: Date.now() + 36e5 })); window.__f = window.fetch; window.fetch = (u, o) => /events\\?/.test(String(u)) ? Promise.resolve(new Response('{}', { status: 500 })) : __f(u, o); 0`); await tosu(c, '個人'); s = await c.ev(TASU); ok('読めない時も、黙らずに言う', /読めませんでした/.test(s.obi), s); await c.ev(`window.fetch = __f; 0`); await c.tap('#gcalBar'); await c.until(`tc.state === 'on'`, 5000); await c.sleep(150); s = await c.ev(TASU); ok('その帯を押すと読み直す', s.gyo.length === 2 && !s.obi, s);
    });
    await T('日常には出ない', async () => { await tabiKesu(c); await shoki(c); ok('日常の画面に「足す予定」は出ない', await c.ev(`!document.querySelector('#tpKiri').offsetHeight && !document.querySelector('#tpRows').offsetHeight`)); });
  },
  // 月と旅行を、わざと壊した版で見る
  11: async (c0, T) => {
    const kowasu = async (k, f) => { const c = await C(BASE, W, H, k); try { return await f(c); } finally { if (!Object.keys(c.broke).length) ok('壊した版が渡っている', false); await c.close(); } };
    await T('壊す(a) 月を色の組で分ける', async () => { const o = await kowasu({ 'index.html': [["mKiriOn() && ev.cl === mCalOff;", "mKiriOn() && ev.k === 'k' + { '個人': 'kojin@mihon', 'ファミリー': 'family@mihon' }[mCalOff];"]] }, tukiKiri); ok('月の点検が NG になる(両方の時は合っている・ふつうの色の予定は消えている)', zen(o.ryouhou) && !o.kojin.hi && !o.kojin.ichi && !o.family.hi && !o.kojinS.ichi.includes('家族で外食'), o.kojin); });
    await T('壊す(b) 旅行で行き先まで隠す', async () => { const r = await kowasu({ 'index.html': [["  bar.hidden = !ng;\n", "  bar.hidden = !ng; document.querySelectorAll('#cards .card').forEach(x => { x.style.display = tc.on.size ? 'none' : ''; });\n"]] }, tabiKiri); ok('旅行の点検が NG になる(予定は足されている)', r.tasita && !r.nokoru && !r.onaji, r); });
    await T('壊す(c) 足した予定を items に混ぜる', async () => { const r = await kowasu({ 'index.html': [["tc.at = Date.now(); tc.state = 'on';", "tc.at = Date.now(); tc.state = 'on'; items.push(...tc.ev.map(e => ({ name: e.name, time: e.tm + ' ', memo: '', lat: null, lng: null }))); renderCards();"]] }, tabiKiri); ok('旅行の点検が NG になる(予定は足されている)', r.tasita && !r.onaji, r); });
  },
};
(async () => {
  const c = await C(BASE, W, H), T = async (t, f) => { console.log(`— ${t}`); try { await f(); } catch (e) { ok(`${t}: 途中で止まった`, false, String(e.message || e)); } };
  try {
    await BUBUN[BU](c, T);
    ok('ページのエラーが0件', !c.errs.length, c.errs); ok('Google への書き込みの通信が0件', !google(c).length, google(c)); ok('外へ出た通信に Google カレンダーがない', !c.reqs.some(r => /googleapis\.com\/calendar/.test(r[1])), c.reqs.filter(r => /googleapis\.com\/calendar/.test(r[1])));
  } finally { await c.close(); }
  console.log(`${ng ? 'NG あり' : '全部 OK'}: 部分${BU} 幅${W} ${n - ng}/${n}`); setTimeout(() => process.exit(ng ? 1 : 0), 700);
})().catch(e => { console.log('NG  ' + e.stack); process.exit(1); });
