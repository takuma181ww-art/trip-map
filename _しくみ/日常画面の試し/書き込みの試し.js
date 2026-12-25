// カレンダーへの書き込みを、にせの Google(通信の差しかえ)で1つずつ確かめる(2026-12-25)。本物の Google には1回も届かない
// 見本なしの今の版(nama.html)を開くので、公開ページと同じ通り道(元栓 CAL_WRITE → gapi → fetch)を通る。送り先のカレンダー・method・中身・回数を、通信の側で見る
// 動かし方: 試す.py の部分 k1〜k6。1つだけ: BASE=http://127.0.0.1:9145/ node 書き込みの試し.js <k1〜k6> <幅>
const C = require('./chrome.js'), BASE = process.env.BASE || 'http://127.0.0.1:9145/', BU = process.argv[2] || 'k1', W = +process.argv[3] || 393, H = { 744: 1133, 1133: 744 }[W] || (W > 400 ? 932 : 852), J = JSON.stringify;
let ng = 0, n = 0; const ok = (t, c, x) => { n++; if (!c) ng++; console.log(`${c ? 'OK' : 'NG'}  ${t}${!c && x !== undefined ? '  … ' + (typeof x === 'string' ? x : J(x)).slice(0, 600) : ''}`); };
const T0 = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), hi = k => new Date(Date.parse(T0 + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10), D = hi(1);   // 明日の予定で見る(今の時刻で結果が変わらないように)
const OK_ = 'okusan@nise', KO = 'kojin@nise', FA = 'family@nise', YO = 'yomu@nise', G = 'https://www.googleapis.com/calendar/v3/';
const AOYAMA = { name: 'ブルーボトルコーヒー 青山', addr: '東京都港区南青山3丁目13-14', lat: 35.66526, lng: 139.71384 };

// ---- にせの Google ----
function nise(katachi = '') {
  const e = (id, s, a, b, x = {}) => ({ id, status: 'confirmed', summary: s, start: a ? { dateTime: `${D}T${a}:00+09:00` } : { date: D }, end: b ? { dateTime: `${D}T${b}:00+09:00` } : { date: hi(2) }, ...x }), at = (lat, lng, x = {}) => ({ extendedProperties: { private: { lat: String(lat), lng: String(lng), exact: '1', ...x } } });
  const db = { [KO]: [e('p1', '銀行に寄る', '', '', { location: '銀行', ...at(35.612, 139.63) }), e('p2', '髪を切る', '11:00', '12:00', { description: '前からのメモ' }), e('p3', '歯医者', '15:00', '16:00', { location: '歯医者', ...at(35.61, 139.64), colorId: '5' })],
    [FA]: [e('q1', '家族で買い出し', '', '', { location: '店', ...at(35.615, 139.632) }), e('q2', '家族の夕ごはん', '18:00', '19:00', { location: '食堂', ...at(35.614, 139.633) })], [YO]: [e('r1', '読むだけの行事', '09:00', '09:30')] };
  const cals = [{ id: KO, summary: '自分', primary: true, accessRole: 'owner' }, { id: FA, summary: 'ファミリー', accessRole: 'writer' }, { id: YO, summary: '会社', accessRole: 'reader' }];
  // 奥さんの端末の形: 本人=メインが奥さん本人 / 家族がメイン=既定が「ファミリー」 / 家族だけ=「個人」がない
  if (katachi) { db[OK_] = [e('w1', '本人の用事', '13:00', '13:30')]; delete db[KO]; delete db[YO]; const o = { id: OK_, summary: 'わたし', accessRole: 'owner' }, f = cals[1]; cals.length = 0; cals.push(...{ honnin: [{ ...o, primary: true }, f], kazokuMain: [{ ...f, primary: true, accessRole: 'owner' }, o], kazokuDake: [{ ...f, primary: true, accessRole: 'owner' }] }[katachi]); }
  const kaki = [], yomi = [], g = { db, kaki, yomi, fail: null, soto: [] }, js = (o, code = 200) => ({ code, body: o === null ? '' : J(o) });
  g.handler = r => {
    if (r.url.startsWith('https://accounts.google.com')) { g.soto.push(r.url); return { code: 200, body: 'nise', type: 'text/html' }; }
    if (/places\.googleapis\.com/.test(r.url)) return js({ places: [{ displayName: { text: AOYAMA.name }, formattedAddress: AOYAMA.addr, location: { latitude: AOYAMA.lat, longitude: AOYAMA.lng } }] });
    if (!r.url.startsWith(G)) return null;
    if (r.method === 'OPTIONS') return js({});
    const [p, qs] = r.url.slice(G.length).split('?'), a = p.split('/').map(decodeURIComponent), q = new URLSearchParams(qs || ''), m = r.method, L = db[a[1]], body = r.postData ? JSON.parse(r.postData) : {};
    if (m === 'GET') {
      yomi.push(a.join('/')); if (a[0] === 'users') return js({ items: cals }); if (!L) return js({ items: [] });
      if (a[3]) { const x = L.find(y => y.id === a[3]); return x ? js(x) : js({}, 404); }
      const f = Date.parse(q.get('timeMin')), t = Date.parse(q.get('timeMax')), ms = x => Date.parse(x.dateTime || x.date + 'T00:00:00+09:00'); return js({ items: L.filter(x => ms(x.start) < t && ms(x.end) > f) });
    }
    kaki.push({ m, cal: a[1], id: a[3] || '', move: a[4] === 'move' ? q.get('destination') : '', q: qs || '', body, tooshi: r.headers.Authorization });
    if (g.fail === 'kire') return { kireta: 1 }; if (g.fail) return js({ error: {} }, g.fail);
    if (!a[3]) { const x = { id: 'n' + kaki.length, status: 'confirmed', ...body }; L.push(x); return js(x); }
    const i = L.findIndex(x => x.id === a[3]); if (i < 0) return js({}, 404);
    if (a[4] === 'move') { const [x] = L.splice(i, 1); db[q.get('destination')].push(x); return js(x); }
    if (m === 'DELETE') { L.splice(i, 1); return js(null, 204); }
    const x = L[i], pp = { ...(x.extendedProperties?.private || {}), ...(body.extendedProperties?.private || {}) }; Object.assign(x, body, { extendedProperties: { private: pp } }); return js(x);
  };
  return g;
}

// ---- 動かす道具 ----
const NAMES = `[...document.querySelectorAll('#cards .nj-mid b')].map(b => b.textContent)`;
const Q = `nama.html?mode=daily&date=${D}`;
const hiraku = async (c, q = Q) => { await c.nav(q); const r = await c.until(`document.querySelectorAll('#cards .nj-row').length > 0 && !!document.querySelector('#njPlan')`, 20000); await c.ev(`window.__al = []; window.alert = m => { __al.push(m); }; 0`); await c.sleep(250); return r; };
async function shoki(c, mae = '') {   // はじめから: 端末もカレンダーも元の形
  const g = nise(); c.google = g.handler; await c.nav('manifest.json'); await c.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('gcal-token', JSON.stringify({ v: 'nise', exp: Date.now() + 36e5 * 5 })); ${mae}; 0`);
  await hiraku(c); await c.until(`document.querySelectorAll('#cards .nj-row').length === 6`, 5000); return g;
}
const gyo = (name, sel = '') => `js:[...document.querySelectorAll('#cards .card')].find(k => k.querySelector('.nj-mid b')?.textContent.includes(${J(name)}))${sel ? `?.querySelector(${J(sel)})` : ''}`;
const akeru = async (c, name) => { if (!await c.ev(`${gyo(name).slice(3)}?.classList.contains('nj-open')`)) await c.tap(gyo(name, '.nj-mid')); };
const okure = async (c, g, k = 1) => { for (let i = 0; i < 80 && g.kaki.length < k; i++) await c.sleep(60); await c.sleep(450); return g.kaki; };   // 届くのを待ち、2回目が来ないかも少し待つ
const kaku = k => k.map(x => [x.m, x.cal, x.id, x.move].filter(Boolean).join(' '));
const zenbu = c => c.ev(`document.body.innerText + ' ' + (document.querySelector('#toast')?.textContent || '') + ' ' + (window.__al || []).join(' ')`);
const DEKITA = /を入れました|入れました:|直しました|へ移しました|行き先にしました|を足しました/;
async function ireru(c, cal, t) {   // 日常の画面の「文字で入れる」
  if (await c.ev(`document.querySelector('#njType').hidden`)) await c.tap('#njTypeBtn');
  await c.ev(`(() => { const s = document.querySelector('#njCal'); s.value = ${J(cal)}; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()`);
  await c.tap('#njText'); await c.type(t); await c.tap('#njForm button'); await c.until(`!/さがしています/.test(document.querySelector('#njBubble').innerText)`, 12000);
}
const naosu = async (c, name) => { await akeru(c, name); await c.tap(gyo(name, '[data-n=edit]')); await c.until(`!document.querySelector('#evEdit').hidden`); };
const ireteoku = (c, s, v) => c.ev(`(() => { const e = document.querySelector(${J(s)}); e.value = ${J(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()`);
const basho = async (c, name) => { await akeru(c, name); await c.tap(gyo(name, '[data-n=wrong]')); await c.tap(`js:[...document.querySelectorAll('#foundList li')].find(b => b.offsetWidth && b.textContent.includes('ブルーボトル'))`); await c.tap('.place-ok [data-po=yes]'); };
const visit = async (c, name, s) => { await akeru(c, name); await c.tap(gyo(name, `[data-visit$=":${s}"]`)); };
const kesuNazoru = async (c, name) => { await c.box(gyo(name, '.nj-mid')); const b = await c.box(gyo(name, '.nj-mid')); await c.finger(b.x + 60, b.y, b.x - 50, b.y); await c.tap(gyo(name, '.nj-del')); };
const hazusu = async (c, k) => { await c.tap(`#njKiri [data-c="${k}"]`); await c.sleep(200); };
const qaIreru = async (c, cal, t) => { await c.ev(`qaOpen(); 0`); await ireteoku(c, '#qaText', t); await c.tap('#qaRead'); await c.until(`!document.querySelector('#qaConfirm').hidden && !/探しています/.test(document.querySelector('#qaWhere').textContent)`); if (await c.ev(`!!document.querySelector('#qaWhere [data-qapick]')`)) await c.tap('#qaWhere [data-qapick]'); if (cal) await ireteoku(c, '#qaCal', cal); await c.tap('#qaSave'); };

// わざと壊した版でも同じ点検を使う
async function tenkenIreru(c) {   // 個人とファミリーに1件ずつ
  const out = {};
  for (const [k, cal] of [['kojin', KO], ['family', FA]]) { const g = await shoki(c); await ireru(c, cal, '20時に集まり'); const L = await okure(c, g), x = L[0]; out[k] = L.length === 1 && x.m === 'POST' && x.cal === cal && !x.id && /集まり/.test(x.body.summary) && x.body.start.dateTime === `${D}T20:00:00+09:00`; out[k + 'K'] = kaku(L); out[k + 'M'] = await c.text('#njBubble'); out[k + 'N'] = await c.ev(NAMES); }
  return out;
}
async function tenkenMihon(c) {   // 見本(index.html)で書く操作をして、本物の宛先への書き込みが出ないか
  c.google = null; const mae = c.reqs.length; await c.nav('manifest.json'); await c.ev(`localStorage.clear(); sessionStorage.clear(); 0`); await c.nav('index.html?mode=daily'); await c.until(`document.querySelectorAll('#cards .nj-row').length > 7`, 20000); await c.sleep(300);
  await ireru(c, 'kojin@mihon', '20時に集まり').catch(() => {}); await c.sleep(300); await c.ev(`swapCal(items.findIndex(x => x.name.includes('ヒカリエ'))).then(() => 0)`); await c.sleep(300);
  const r = await c.ev(`({ more: window.__moreta || [], utsushi: (window.__calWrites || []).length, haitta: Object.values(JSON.parse(localStorage.getItem('mihon-cal')).ev).flat().some(x => /集まり/.test(x.summary)) })`); r.soto = c.reqs.slice(mae).filter(x => /googleapis\.com\/calendar/.test(x[1])); return r;
}

// ---- 奥さんの使い方と、アプリの中 ----
// アプリの橋のにせ物。furui = 奥さんの今のアプリ(e114db2: gauth・add・speech・move を知らない) / atarashii = 今のアプリ・Google 未ログイン / token = 今のアプリ・ログイン済み
const HASHI = k => `window.__ask = []; window.webkit = { messageHandlers: { trav: { postMessage: async m => { __ask.push(m.path); const K = '${k}', no = e => { throw new Error(e); };
  if (m.path === 'gauth') return K === 'furui' ? no('notFound') : K === 'token' ? { ready: true, token: 'nise', exp: Date.now() + 36e5, email: 'x@nise' } : { ready: true };
  if (m.path === 'add') return K === 'furui' ? no('notFound') : { ok: true }; if (/^(speech|connect|glogin|place|timetable)/.test(m.path)) return no('notFound');
  if (K === 'furui' && /\\/move/.test(m.path)) return no('notFound');
  const r = await fetch('${G}' + m.path, { method: m.method || 'GET', headers: { Authorization: 'Bearer hashi' }, ...(m.body ? { body: m.body } : {}) }); if (!r.ok) no('gcal ' + r.status); return r.status === 204 ? {} : r.json(); } } } };`;
async function okusan(c, k, o = {}) { const g = nise(k); c.google = g.handler; await c.nav('manifest.json'); await c.ev(`localStorage.clear(); sessionStorage.clear(); ${o.mitsunagi ? '' : "localStorage.setItem('gcal-token', JSON.stringify({ v: 'nise', exp: Date.now() + 36e5 * 5 }))"}; 0`); await c.nav(Q); await c.until(`!!document.querySelector('#njPlan') && (${o.mitsunagi ? 'true' : "document.querySelectorAll('#cards .nj-row').length > 1"})`, 15000); await c.ev(`window.__al = []; window.alert = m => { __al.push(m); }; 0`); await c.sleep(300); return g; }
async function hitotori(c, g, k, naka) {   // 奥さんが何も選ばずに使う時の入り先
  const n0 = await c.ev(NAMES), f = await c.text(gyo('家族の夕ごはん', '.nj-mid')); ok(`家族の予定が「ファミリー」と出る`, /ファミリー/.test(f) && !/個人/.test(f), f); ok('タクの個人の予定は出ない', !n0.some(x => /髪を切る|銀行|歯医者/.test(x)), n0);
  await c.tap('#njTypeBtn'); await c.tap('#njText'); await c.type('20時に集まり'); await c.tap('#njForm button'); let L = await okure(c, g); ok('文字で入れる: 何も選ばなければファミリーに1回', J(kaku(L)) === J([`POST ${FA}`]), kaku(L));
  await c.ev(`document.querySelector('#njText').blur(); 0`); const p = k === 'honnin' ? OK_ : k === 'kazokuMain' ? FA : FA; await c.tap('#njTypeBtn'); await c.tap('#njText'); await c.type('個人に21時に電話'); await c.tap('#njForm button'); L = await okure(c, g, 2); ok('「個人に…」は本人のメインのカレンダーへ(なければ止まらず入る)', kaku(L)[1] === `POST ${p}` && L.length === 2, kaku(L));
  await visit(c, '家族の夕ごはん', 'done'); L = await okure(c, g, 3); ok('行けたも、その予定に1回', kaku(L)[2] === `PATCH ${FA} q2` && L.length === 3, kaku(L)); if (!naka) { await qaIreru(c, '', '明日 19時 食事 青山'); L = await okure(c, g, 4); ok('赤いボタンもファミリーに1回', kaku(L)[3] === `POST ${FA}` && L.length === 4, kaku(L)); await c.sleep(900); }
}
// 画面の幅の点検: 横にはみ出さない・見えているボタンが全部押せる(上に別の物が重なっていない)・ボタンどうしが重ならない
const HABA = `(() => { const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && +s.opacity > .05; }, na = e => (e.id || e.getAttribute('class') || e.tagName) + ':' + (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 14).replace(/\\n/g, ' ');
  const out = { yoko: document.documentElement.scrollWidth - innerWidth, mita: 0, osenai: [], hamidashi: [] };
  // 窓(画面いっぱいの覆い)が開いている時は、その窓の中だけ見る。画面の外の物は、人がするように送って真ん中へ出してから見る
  const mado = [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).position === 'fixed' && vis(e) && getComputedStyle(e).pointerEvents !== 'none' && e.getBoundingClientRect().width >= innerWidth - 1 && e.getBoundingClientRect().height >= innerHeight * .85).at(-1), ne = !mado ? document : mado.querySelector('button, input') ? mado : mado.parentElement;
  const L = [...ne.querySelectorAll('button, a[href], select, input:not([type=hidden]), summary')].filter(e => vis(e) && !e.disabled && !e.closest('.leaflet-control-attribution, .leaflet-marker-pane') && !e.matches('.nj-del')), y0 = scrollY;   // .nj-del は行を横にずらすと出るボタン
  for (const e of L) { let r, t; out.mita++; for (const block of ['center', 'end', 'start']) { e.scrollIntoView({ block, inline: 'center', behavior: 'instant' }); r = e.getBoundingClientRect(); t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (t && (e.contains(t) || t.contains(e))) break; }   
    if (r.left < -1 || r.right > innerWidth + 1) out.hamidashi.push(na(e) + ' ' + Math.round(r.left) + '〜' + Math.round(r.right)); else if (!t || !(e.contains(t) || t.contains(e) || t.closest('label')?.contains(e))) out.osenai.push(na(e) + ' ← ' + (t ? na(t) : 'なし')); }
  scrollTo({ top: y0, behavior: 'instant' }); return out; })()`;

const BUBUN = {
  async k7(c, T) {
    for (const [k, t] of [['honnin', 'メインが奥さん本人'], ['kazokuMain', '「ファミリー」がメイン'], ['kazokuDake', '「個人」のカレンダーがない']]) await T(`奥さんの端末: ${t}`, async () => { const g = await okusan(c, k); ok('開いただけでは0件', !g.kaki.length, kaku(g.kaki)); await hazusu(c, 'ファミリー'); await hazusu(c, 'ファミリー'); await hitotori(c, g, k);
      await c.nav('nama.html?mode=month'); ok('月も開ける', await c.until(`mState === 'on'`)); await c.nav('nama.html?trip=2026-11-korea&day=day2'); ok('旅行も開ける', await c.until(`document.querySelectorAll('#cards .card').length > 3`)); await c.nav('nama.html?mode=daily&stock=1'); await c.sleep(700); ok('ストックの鍵がなくても日常が出る', await c.until(`!!document.querySelector('#njPlan')`)); });
    await T('声だけで入れる(文字の欄を開いたことがない端末)', async () => { const g = await okusan(c, 'honnin'); await c.tap('#njMic'); await c.until(`!!window.__sr`); await c.ev(`__sr.onstart && __sr.onstart(); __say('20時に集まり', true); 0`); let L = await okure(c, g); ok('ファミリーに1回だけ', J(kaku(L)) === J([`POST ${FA}`]), kaku(L)); await c.sleep(600); await c.tap('#njMic'); await c.sleep(150); await c.ev(`__sr.onstart && __sr.onstart(); __say('個人に21時に電話', true); 0`); L = await okure(c, g, 2); ok('「個人に…」は個人に1回だけ', kaku(L)[1] === `POST ${OK_}` && L.length === 2, kaku(L)); });
    await T('場所の候補を選ぶ(カレンダーに入れた予定)', async () => { const g = await okusan(c, 'honnin'); await c.tap('#njTypeBtn'); await c.tap('#njText'); await c.type('コーヒーを飲む'); await c.tap('#njForm button'); await okure(c, g); await c.sleep(800); const aru = await c.ev(`!!document.querySelector('.nj-cand')`); ok('候補が出る', aru, await c.ev(NAMES)); if (aru) { await c.tap('.nj-cand'); ok('確かめを押すまで書かない', g.kaki.length === 1, kaku(g.kaki)); await c.tap('.place-ok [data-po=yes]'); const L = await okure(c, g, 2); ok('同じ予定に場所を1回書く', L.length === 2 && L[1].m === 'PATCH' && L[1].cal === FA && L[1].id === 'n1' && L[1].body.extendedProperties.private.lat === String(AOYAMA.lat), L[1]); } });
    await T('Google とつながっていない(はじめての Safari)', async () => { const g = await okusan(c, 'honnin', { mitsunagi: 1 }); ok('「つなぐ」が出る', /Google カレンダーとつなぐ/.test(await c.text('#gcalBar')), await c.text('#gcalBar')); await c.tap('#njTypeBtn'); await c.tap('#njText'); await c.type('20時に集まり'); await c.tap('#njForm button'); await c.sleep(900); ok('端末に入り、Google へは0件', !g.kaki.length && (await c.ev(NAMES)).some(x => /集まり/.test(x)), [kaku(g.kaki), await c.ev(NAMES)]); await c.ev('qaOpen(); 0'); await ireteoku(c, '#qaText', '明日 20時 会食'); await c.tap('#qaRead'); await c.sleep(900); await c.tap('#qaSave'); await c.sleep(300); const s = await zenbu(c); ok('赤いボタンは「つながっていません」と言い、できたと言わない', /つながっていません/.test(s) && !g.kaki.length && !/カレンダーに入れました/.test(s), s.slice(-200)); });
  },
  async k9(c, T) {
    const id = {}; for (const k of ['furui', 'atarashii', 'token']) await T(`アプリの中(${{ furui: '奥さんの今のアプリ', atarashii: '新しいアプリ・Google 未ログイン', token: '新しいアプリ・ログイン済み' }[k]})`, async () => {
      if (id.v) await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id.v }); id.v = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source: HASHI(k) })).identifier;
      const g = await okusan(c, 'honnin', { mitsunagi: 1 }); ok('予定が出る', await c.until(`document.querySelectorAll('#cards .nj-row').length === 3`, 6000), await c.ev(NAMES)); ok('開いただけでは0件', !g.kaki.length); await hitotori(c, g, 'honnin', 1); const n1 = g.kaki.length;
      await c.ev('qaOpen(); 0'); await c.sleep(300); const s = await zenbu(c), a = await c.ev('__ask.includes("add")'); ok('赤いボタンはアプリの画面を呼ぶ(古いアプリでは行き先を言う)', a && g.kaki.length === n1 && (k !== 'furui' || /下の「入れる」から入れてください/.test(s)), s.slice(-160));
      await naosu(c, '本人の用事'); await ireteoku(c, '#eeName', '本人の用事2'); await c.tap('#eeSave'); let L = await okure(c, g, n1 + 1); ok('名前を直す: その予定へ1回', kaku(L)[n1] === `PATCH ${OK_} w1` && L.length === n1 + 1, kaku(L)); await c.sleep(900); await c.until(`document.querySelectorAll('#cards .nj-row').length === 5`, 6000);
      await akeru(c, '本人の用事2'); if (await c.ev(`!!(${gyo('本人の用事2', '[data-calswap]').slice(3)})`)) { await c.tap(gyo('本人の用事2', '[data-calswap]')); L = await okure(c, g, n1 + 2); const z = await zenbu(c); if (k === 'furui') ok('古いアプリでは移せないと言い、予定は元のまま', L.length === n1 + 1 && /移せませんでした/.test(z) && g.db[OK_].some(x => x.id === 'w1'), [kaku(L), z.slice(-160)]); else ok('ファミリーへ移す', kaku(L)[n1 + 1] === `POST ${OK_} w1 ${FA}`, kaku(L)); } else ok('移すボタンがある', false);
    });
  },
  async k8(c, T) {
    const miru = async t => { await c.sleep(400); const r = await c.ev(HABA); ok(`${t}: はみ出し・重なりがない`, r.yoko <= 0 && r.mita >= 2 && !r.osenai.length && !r.hamidashi.length, r); if (process.env.GA) await c.shot(`${process.env.GA}/${W}_${t}.png`); };
    await T('日常', async () => { await shoki(c); await miru('日常'); for (const m of ['map', 'list', 'both']) { await c.tap(`#njModes [data-m=${m}]`); await miru('日常_' + m); } await akeru(c, '髪を切る'); await miru('日常_開いた行'); await c.tap('#njDate'); await miru('日常_日付'); await c.tap('#njDays .dl a[aria-current], #njDays .dl a'); await c.until(`!!document.querySelector('#njPlan')`); await shoki(c); await c.tap('#njTypeBtn'); await miru('日常_文字の欄'); await c.tap('#njTypeBtn'); await c.tap('#njPlan'); await c.until(`!!document.querySelector('#njPre [data-n=yes]')`); await miru('日常_お任せ順'); await c.tap('#njPre .act button:not(.yes)'); await c.tap('#pAdd'); await c.sleep(300); await miru('日常_入れる窓'); await c.ev('qaClose(); 0'); await c.tap('#toolBtn'); await miru('日常_道具'); });
    await T('下のタブで月・旅行・ストックへ', async () => { await shoki(c); await c.tap('#njTabs a:nth-child(3)'); ok('月が開く', await c.until(`typeof mState !== 'undefined' && mState === 'on'`, 9000)); await miru('月'); await c.tap('#mKiri button'); await miru('月_個人を外す'); await c.tap('#mKiri button'); await c.tap('#njTabs a:nth-child(1)'); ok('旅行が開く', await c.until(`!!document.querySelector('#njTabs') && document.readyState === 'complete' && !/mode=(month|daily)/.test(location.search)`, 9000)); await c.sleep(500); await miru('旅行'); await c.nav('nama.html?trip=2026-11-korea&day=day2'); await c.until(`document.querySelectorAll('#cards .card').length > 3`); await miru('旅行_2日目'); });
    await T('ストック(見本の店)', async () => { c.google = null; await c.nav('manifest.json'); await c.ev('localStorage.clear(); sessionStorage.clear(); 0'); await c.nav('index.html?mode=daily'); await c.until(`document.querySelectorAll('#cards .nj-row').length > 7 && !!document.querySelector('#njTabs a:nth-child(4)')`, 20000); await c.tap('#njTabs a:nth-child(4)'); ok('ストックが開く', await c.until(`!document.querySelector('#stockSheet').hidden`, 9000)); await c.sleep(400); await miru('ストック'); });
  },
  async k1(c, T) {
    await T('書かない操作', async () => {
      const g = await shoki(c); ok('6件とも出る', (await c.ev(NAMES)).length === 6, await c.ev(NAMES)); await c.sleep(600); ok('開いただけでは0件', !g.kaki.length && g.yomi.length > 3, kaku(g.kaki));
      for (const k of ['個人', '個人', 'ファミリー', 'ファミリー', '個人', 'ファミリー']) await hazusu(c, k); await c.sleep(300); ok('［個人］［ファミリー］を押しても0件', !g.kaki.length, kaku(g.kaki));
      const g2 = await shoki(c), a = await c.ev(NAMES); await c.tap('#njModes [data-m=list]'); await c.sleep(250); const p = s => c.box(gyo(s, '.nj-grip[role]')), x = await p('家族で買い出し'), y = await p('銀行に寄る'), z = await p('家族で買い出し'); await c.finger(z.x, z.y, z.x, y.y + (y.y < z.y ? -25 : 25)); await c.sleep(300); const b = await c.ev(NAMES); ok('並び替えできて0件', J(a) !== J(b) && !g2.kaki.length, [a, b, kaku(g2.kaki), x]); await c.until(`!document.querySelector('#undoBars .undo-bar')`, 9000);   // 「元に戻す」の帯(6秒)が下のボタンに重なるので、消えてから押す
      await c.tap('#njPlan'); ok('お任せ順の案が出る', await c.until(`!!document.querySelector('#njPre [data-n=yes]')`)); await c.tap('#njPre [data-n=yes]'); await c.sleep(600); ok('お任せ順にしても0件', !g2.kaki.length, kaku(g2.kaki));
      await c.tap(`js:[...document.querySelectorAll('.nj-big[data-n=big]')].find(b => b.offsetWidth)`); await c.until(`!document.querySelector('#planner').hidden`); await c.sleep(400); await c.tap('#plClose'); await c.sleep(900); ok('大きな画面を開いて閉じても0件', !g2.kaki.length, kaku(g2.kaki));
      await c.nav('nama.html?mode=month'); await c.until(`mState === 'on'`); await c.sleep(300); await c.nav(`nama.html?trip=2026-11-korea&day=day2`); await c.until(`document.querySelectorAll('#cards .card').length > 3`); await c.sleep(300); ok('月と旅行を開いても0件', !g2.kaki.length, kaku(g2.kaki));
    });
    await T('予定を入れる(日常の欄)', async () => {
      const r = await tenkenIreru(c); ok('個人に1回だけ・時刻も合う', r.kojin, r); ok('ファミリーに1回だけ・時刻も合う', r.family, r); ok('一覧に1件だけ出る', r.kojinN.filter(x => /集まり/.test(x)).length === 1 && r.familyN.filter(x => /集まり/.test(x)).length === 1, r);
      const g = await shoki(c); await ireru(c, '', '20時に集まり'); await c.sleep(600); ok('「この端末だけ」は0件', !g.kaki.length && (await c.ev(NAMES)).some(x => /集まり/.test(x)), kaku(g.kaki));
      const h = await shoki(c); await hazusu(c, 'ファミリー'); await ireru(c, FA, '20時に集まり'); await okure(c, h); ok('外したファミリーに入れると、1回だけ・出す方に戻る', J(kaku(h.kaki)) === J([`POST ${FA}`]) && (await c.ev(NAMES)).some(x => /集まり/.test(x)), [kaku(h.kaki), await c.ev(NAMES)]);
    });
  },
  async k2(c, T) {
    await T('赤い「予定を入れる」', async () => {
      for (const [n, cal] of [['個人', KO], ['ファミリー', FA]]) { const g = await shoki(c); await qaIreru(c, cal, '明日 20時 会食 青山'); const L = await okure(c, g); await c.sleep(900); await c.until(`document.querySelectorAll('#cards .nj-row').length === 7`, 8000); const x = L[0] || {}; ok(`${n}に1回だけ・場所と2時間前の知らせも`, J(kaku(L)) === J([`POST ${cal}`]) && x.body.start.dateTime === `${D}T20:00:00+09:00` && x.body.location.includes('ブルーボトル') && x.body.reminders.overrides[0].minutes === 120, L); ok('読み直した画面に出る', (await c.ev(NAMES)).some(y => /会食/.test(y)), await c.ev(NAMES)); }
    });
    await T('大きな画面から足す', async () => {
      const g = await shoki(c); await c.ev(`openPlanner(null); 0`); await ireteoku(c, '#plCal', FA); await ireteoku(c, '#plTime', '13:00'); await ireteoku(c, '#plQ', 'ブルーボトル'); await c.ev(`document.querySelector('#plAdd').requestSubmit(); 0`); await c.tap('[data-pladd="0"]'); ok('確かめを押すまでは0件', !g.kaki.length); await c.tap('.place-ok [data-po=yes]'); const L = await okure(c, g); ok('ファミリーに1回だけ・位置も', J(kaku(L)) === J([`POST ${FA}`]) && L[0].body.extendedProperties.private.lat === String(AOYAMA.lat) && L[0].body.start.dateTime === `${D}T13:00:00+09:00`, L);
    });
    await T('名前・時刻・色を直す', async () => {
      let g = await shoki(c); await naosu(c, '髪を切る'); await ireteoku(c, '#eeName', '髪を切る(直した)'); await c.tap('#eeSave'); let L = await okure(c, g); ok('名前だけを、個人の同じ予定へ1回', J(kaku(L)) === J([`PATCH ${KO} p2`]) && J(L[0].body) === J({ summary: '髪を切る(直した)' }), L); await c.until(`document.querySelectorAll('#cards .nj-row').length === 6`); ok('画面も新しい名前', (await c.ev(NAMES)).includes('髪を切る(直した)'));
      g = await shoki(c); await naosu(c, '家族の夕ごはん'); await ireteoku(c, '#eeTm', '18:30'); await ireteoku(c, '#eeTe', '20:00'); await c.tap('#eeSave'); L = await okure(c, g); ok('時刻だけを、ファミリーの同じ予定へ1回', J(kaku(L)) === J([`PATCH ${FA} q2`]) && Object.keys(L[0].body).sort().join() === 'end,start' && L[0].body.start.dateTime === `${D}T18:30:00+09:00` && L[0].body.end.dateTime === `${D}T20:00:00+09:00`, L);
      g = await shoki(c); await naosu(c, '歯医者'); await c.tap('#eeCols [data-c="11"]'); await c.tap('#eeSave'); L = await okure(c, g); ok('色だけを1回', J(kaku(L)) === J([`PATCH ${KO} p3`]) && J(L[0].body) === J({ colorId: '11' }), L);
      g = await shoki(c); await naosu(c, '歯医者'); await c.tap('#eeSave'); await c.sleep(600); ok('何も変えずに保存したら0件', !g.kaki.length, kaku(g.kaki));
    });
  },
  async k3(c, T) {
    await T('場所を決める', async () => {
      const g = await shoki(c); await akeru(c, '髪を切る'); await c.tap(gyo('髪を切る', '[data-n=wrong]')); await c.tap(`js:[...document.querySelectorAll('#foundList li')].find(b => b.offsetWidth && b.textContent.includes('ブルーボトル'))`); ok('確かめを押すまでは0件', !g.kaki.length); await c.tap('.place-ok [data-po=yes]'); const L = await okure(c, g), b = L[0]?.body || {}; ok('同じ予定へ場所と位置を1回', J(kaku(L)) === J([`PATCH ${KO} p2`]) && b.location === `${AOYAMA.name} ${AOYAMA.addr}` && b.extendedProperties.private.lng === String(AOYAMA.lng) && !b.start && !('description' in b), L); ok('新しい予定は作られない', g.db[KO].length === 3);
    });
    await T('個人 ⇔ ファミリーを移す', async () => {
      let g = await shoki(c); await akeru(c, '歯医者'); await c.tap(gyo('歯医者', '[data-calswap]')); let L = await okure(c, g); ok('個人 → ファミリー。移すのは1回だけ', J(kaku(L)) === J([`POST ${KO} p3 ${FA}`]) && g.db[FA].some(x => x.id === 'p3') && !g.db[KO].some(x => x.id === 'p3'), kaku(L)); ok('「移しました」と出る', /ファミリーへ移しました/.test(await zenbu(c)));
      await akeru(c, '歯医者'); await c.tap(gyo('歯医者', '[data-calswap]')); L = await okure(c, g, 2); ok('もう一度押すと個人へ戻る', J(kaku(L)[1]) === J(`POST ${FA} p3 ${KO}`) && L.length === 2 && g.db[KO].some(x => x.id === 'p3'), kaku(L));
      g = await shoki(c); await akeru(c, '家族の夕ごはん'); await c.tap(gyo('家族の夕ごはん', '[data-calswap]')); L = await okure(c, g); ok('ファミリー → 個人', J(kaku(L)) === J([`POST ${FA} q2 ${KO}`]), kaku(L));
    });
    await T('行けた・保留', async () => {
      const g = await shoki(c); await visit(c, '髪を切る', 'done'); let L = await okure(c, g), b = L[0]?.body || {}; ok('行けた: 同じ予定へ印を1回・前のメモは残る', J(kaku(L)) === J([`PATCH ${KO} p2`]) && b.extendedProperties.private.visit === 'done' && b.description === `前からのメモ\n【トラベラー】行けた(${D})` && !b.start && !b.summary, L);
      await visit(c, '髪を切る', 'done'); L = await okure(c, g, 2); b = L[1]?.body || {}; ok('もう一度押すと印を消す(1回)', L.length === 2 && b.extendedProperties.private.visit === '' && b.description === '前からのメモ', L[1]);
      await visit(c, '家族で買い出し', 'skip'); L = await okure(c, g, 3); ok('保留: ファミリーの同じ予定へ1回', L.length === 3 && kaku(L)[2] === `PATCH ${FA} q1` && L[2].body.extendedProperties.private.visit === 'skip', kaku(L)); await hiraku(c); await c.sleep(700); ok('開き直しても、もう送らない', g.kaki.length === 3, kaku(g.kaki));
    });
    await T('前に押した印の送り直し(今までの動き)', async () => {
      const g = await shoki(c, `localStorage.setItem('trip-visits', JSON.stringify({ x: 1 }))`); const id = await c.ev(`visitId(data.date, items.find(x => x.eventId === 'p3'))`); await c.ev(`localStorage.setItem('trip-visits', JSON.stringify({ [${J(id)}]: { s: 'done', t: '15:10', auto: false } })); 0`); await hiraku(c); const L = await okure(c, g); ok('送っていない印だけを、その予定へ1回送る', J(kaku(L)) === J([`PATCH ${KO} p3`]) && L[0].body.extendedProperties.private.visit === 'done' && Object.keys(L[0].body).sort().join() === 'description,extendedProperties', L); await hiraku(c); await c.sleep(700); ok('次に開いた時は0件', g.kaki.length === 1, kaku(g.kaki));
    });
  },
  async k4(c, T) {
    await T('消す', async () => {
      let g = await shoki(c); await kesuNazoru(c, '髪を切る'); await c.sleep(500); ok('個人: すぐは消さず「元に戻す」を出す', !g.kaki.length && await c.ev(`!!document.querySelector('#undoBars .undo-bar')`) && !(await c.ev(NAMES)).includes('髪を切る')); await c.tap('#undoBars .undo-bar button'); await c.sleep(6000); ok('元に戻すと0件・一覧に戻る', !g.kaki.length && (await c.ev(NAMES)).includes('髪を切る'), kaku(g.kaki));
      await kesuNazoru(c, '髪を切る'); await c.sleep(5500); let L = await okure(c, g); ok('待つと、その1件だけ1回消す', J(kaku(L)) === J([`DELETE ${KO} p2`]) && g.db[KO].length === 2, kaku(L));
      g = await shoki(c); await kesuNazoru(c, '家族の夕ごはん'); ok('ファミリー: 確かめの窓が出る', await c.until(`!document.querySelector('#delSheet').hidden`) && /奥さんのカレンダーからも消えます/.test(await c.text('#delBody'))); await c.sleep(300); ok('押すまで0件', !g.kaki.length); await c.tap(`js:document.querySelector('#delSheet [data-act=close]')`); await c.sleep(300); ok('やめると0件・残る', !g.kaki.length && (await c.ev(NAMES)).includes('家族の夕ごはん'));
      await kesuNazoru(c, '家族の夕ごはん'); await c.until(`!document.querySelector('#delSheet').hidden`); await c.tap('#delGo'); L = await okure(c, g); ok('「消す」で、その1件だけ1回', J(kaku(L)) === J([`DELETE ${FA} q2`]) && g.db[FA].length === 1, kaku(L));
      g = await shoki(c); await kesuNazoru(c, '髪を切る'); await c.sleep(200); await c.nav('manifest.json'); await okure(c, g); ok('待っている間にページを離れても、多くて1回・ほかの予定は無事', g.kaki.length <= 1 && g.db[KO].filter(x => x.id !== 'p2').length === 2 && g.db[FA].length === 2, kaku(g.kaki));
    });
    await T('片方を外したまま直す・消す', async () => {
      let g = await shoki(c); await hazusu(c, 'ファミリー'); ok('家族の予定が見えない', !(await c.ev(NAMES)).some(x => /家族/.test(x))); await naosu(c, '歯医者'); await ireteoku(c, '#eeName', '歯医者(直した)'); await c.tap('#eeSave'); let L = await okure(c, g); ok('見えている予定だけを直す', J(kaku(L)) === J([`PATCH ${KO} p3`]), kaku(L));
      g = await shoki(c); await hazusu(c, 'ファミリー'); await kesuNazoru(c, '歯医者'); await c.sleep(5500); L = await okure(c, g); ok('見えている予定だけを消す', J(kaku(L)) === J([`DELETE ${KO} p3`]) && g.db[FA].length === 2, kaku(L));
      g = await shoki(c); await hazusu(c, '個人'); await visit(c, '家族の夕ごはん', 'done'); L = await okure(c, g); ok('個人を外して行けた: 家族のその予定だけ', J(kaku(L)) === J([`PATCH ${FA} q2`]), kaku(L)); await kesuNazoru(c, '家族で買い出し'); await c.until(`!document.querySelector('#delSheet').hidden`); await c.tap('#delGo'); L = await okure(c, g, 2); ok('個人を外して消す: 家族のその予定だけ', kaku(L)[1] === `DELETE ${FA} q1` && L.length === 2 && g.db[KO].length === 3, kaku(L));
    });
  },
  async k5(c, T) {
    const MOTO = g => J(g.db);
    for (const f of [401, 500, 'kire']) await T(`書けなかった時(${f === 'kire' ? '通信切れ' : f})`, async () => {
      const yaru = async (t, op, iu) => { const g = await shoki(c), m = MOTO(g); g.fail = f; await op(g); await okure(c, g); await c.sleep(150); const s = await zenbu(c); ok(`${t}: 「できた」と出さず、書けなかったと言う`, g.kaki.length === 1 && !DEKITA.test(s) && iu.test(s) && MOTO(g) === m, [kaku(g.kaki), (s.match(DEKITA) || [''])[0], s.slice(-260)]); return g; };
      await yaru('入れる(日常の欄)', () => ireru(c, KO, '20時に集まり'), /入れられませんでした/); ok('入っていない予定を一覧に出さない', !(await c.ev(NAMES)).some(x => /集まり/.test(x)));
      await yaru('入れる(赤いボタン)', () => qaIreru(c, FA, '明日 20時 会食 青山'), /つながりが切れました|入れられませんでした/);
      await yaru('直す', async () => { await naosu(c, '髪を切る'); await ireteoku(c, '#eeName', '別の名前'); await c.tap('#eeSave'); }, /つながりが切れました|書けませんでした/);
      await yaru('場所を決める', () => basho(c, '髪を切る'), /つながりが切れました|書けませんでした/);
      await yaru('移す', async () => { await akeru(c, '歯医者'); await c.tap(gyo('歯医者', '[data-calswap]')); }, /つながりが切れました|移せませんでした/);
      await yaru('消す', async () => { await kesuNazoru(c, '家族の夕ごはん'); await c.until(`!document.querySelector('#delSheet').hidden`); await c.tap('#delGo'); }, /消せませんでした/); ok('消せなかった予定は一覧に戻る', (await c.ev(NAMES)).includes('家族の夕ごはん'), await c.ev(NAMES));
      const g = await shoki(c); g.fail = f; await visit(c, '髪を切る', 'done'); await okure(c, g); ok('行けた: 端末に「まだ送っていない」と覚える', g.kaki.length === 1 && await c.ev(`(() => { const v = Object.values(JSON.parse(localStorage.getItem('trip-visits'))); return v.length === 1 && v[0].s === 'done' && v[0].p !== 'done'; })()`), kaku(g.kaki));
      g.fail = null; await c.ev(`localStorage.setItem('gcal-token', JSON.stringify({ v: 'nise', exp: Date.now() + 36e5 })); 0`); await hiraku(c); await okure(c, g, 2); ok('次に開いた時に1回だけ送り直す', g.kaki.length === 2 && kaku(g.kaki)[1] === `PATCH ${KO} p2` && g.db[KO].find(x => x.id === 'p2').extendedProperties.private.visit === 'done', kaku(g.kaki));
    });
  },
  async k6(c, T) {
    const kowasu = async (k, f) => { const d = await C(BASE, W, H, k); try { const r = await f(d); r.kowashita = Object.keys(d.broke).length > 0; return r; } finally { await d.close(); } };
    await T('見本から本物へ書かない', async () => { const r = await tenkenMihon(c); ok('見本で入れる・移すは写しに入り、本物の宛先へは0件', r.haitta && r.utsushi >= 2 && !r.more.length && !r.soto.length, r); ok('アプリの中で見本を開いても、iPhone の入れる画面は開かない形', await c.ev(`/IN_APP && CAL_WRITE && !window\\.__calCopy/.test(qaOpen.toString())`)); });
    await T('壊す(a) 元栓を false に戻す', async () => { const r = await kowasu({ 'nama.html': [['const CAL_WRITE = true;', 'const CAL_WRITE = false;']] }, async d => { try { return await tenkenIreru(d); } catch (e) { return { tomatta: String(e.message) }; } }); ok('「予定を入れる」の点検が NG になる', r.kowashita && !r.kojin && !r.family, r); });
    await T('壊す(b) 見本の写しを外す', async () => { const r = await kowasu({ 'index.html': [['W.__calCopy = async', 'W.__hazushita = async']] }, tenkenMihon); ok('本物の宛先への書き込みが見つかる', r.kowashita && r.more.length > 0, r); });
    await T('壊す(c) 送り先を逆にする', async () => { const r = await kowasu({ 'nama.html': [['const r = await gapi(`calendars/${encodeURIComponent(calId)}/events`', 'const r = await gapi(`calendars/${encodeURIComponent(gcalCals.find(x => x.canWrite && x.id !== calId).id)}/events`']] }, tenkenIreru); ok('「予定を入れる」の点検が NG になる(1回ずつ、逆の所へ届いている)', r.kowashita && !r.kojin && !r.family && r.kojinK[0] === `POST ${FA}` && r.familyK[0] === `POST ${KO}`, r); });
  },
};
(async () => {
  const c = await C(BASE, W, H), T = async (t, f) => { console.log(`— ${t}`); try { await f(); } catch (e) { ok(`${t}: 途中で止まった`, false, String(e.message || e)); } };
  try { await BUBUN[BU](c, T); ok('ページのエラーが0件', !c.errs.length, c.errs); } finally { await c.close(); }
  console.log(`${ng ? 'NG あり' : '全部 OK'}: 書き込み${BU} 幅${W} ${n - ng}/${n}`); setTimeout(() => process.exit(ng ? 1 : 0), 700);
})().catch(e => { console.log('NG  ' + e.stack); process.exit(1); });
