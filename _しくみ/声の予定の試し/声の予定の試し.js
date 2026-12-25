// 「声の予定」の試しのページを作る(2026-12-23 Takuさん): ①入れ先は基本ファミリー ②札をタップで 個人⇔ファミリー(二重に残さない)③場所を Google マップと同じに探して住所まで
// 使い方: node 声の予定の試し.js <index.html> <出す html>(試す.py から動く)
// 本物の Google には行かない: カレンダーは中の作り物、場所検索は 12/23 に本物から返ってきた答えの写し(「エア東京」のままでは目当てが出ない所も同じ)
const fs = require('fs');
const [, , src, out] = process.argv;
let html = fs.readFileSync(src, 'utf8');
html = html.replace('<head>', `<head><base href="/"><script>window.__errs=[];addEventListener('error',e=>__errs.push(e.message));try{localStorage.clear();localStorage.setItem('daily-view','{"old":true}');}catch(e){}</script>`);
const post = `<script>
setTimeout(async () => {
  const log = []; const ok = (n, c, i) => log.push((c ? 'OK  ' : 'NG  ') + n + (i ? ' … ' + i : ''));
  const wait = async f => { for (let k = 0; k < 60; k++) { if (f()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
  const step = async (n, f) => { try { await f(); } catch (e) { ok(n + '(エラー)', false, e.message); } };
  // ---- 作り物の場所検索 ----
  const P = (name, addr, lat, lng, kind = '店舗') => ({ name, addr, lat, lng, kind, country: 'jp' });
  const AER = P('Aer TOKYO', '東京都千代田区丸の内２丁目４−１ 3F 309', 35.6812, 139.7638);
  const TCAT = P('東京シティエアターミナル (T-CAT)', '東京都中央区日本橋箱崎町４２−１', 35.6822, 139.7871, 'ショッピング モール');
  const DENT = ['たまプラーザファミリー歯科', 'はらかわ歯科たまプラーザ', 'あざみ野フォレスト歯科'].map((n, k) => P(n, '神奈川県横浜市青葉区美しが丘１丁目' + (k + 1), 35.577 + k * .004, 139.558, '歯科医院'));
  const PLACES = { 'エア東京': [TCAT], 'AI東京': [P("AI TOKYO men's 渋谷", '東京都渋谷区渋谷１丁目１４−１５', 35.6603, 139.7030)], 'エアー東京': [TCAT, AER], 'Aer TOKYO': [AER],
    '日本橋三越': [P('日本橋三越本店', '東京都中央区日本橋室町１丁目４−１', 35.6856, 139.7735, 'デパート')], '歯医者': DENT, 'ぽぺぷ堂': [] };
  let asked = 0;
  findPlacesGoogle = async q => { asked++; return (PLACES[q] || []).map(x => ({ ...x })); };
  { const old = findPlaces; findPlaces = Object.assign(async () => [], old); }
  homeCenter = () => [35.577, 139.558];
  // ---- 作り物の Google カレンダー ----
  const cal = { me: new Map(), fam: new Map() }; let mode = 'ok', n = 0;
  const L = [{ id: 'me', label: '個人', primary: true, canWrite: true, shared: false }, { id: 'fam', label: 'ファミリー', primary: false, canWrite: true, shared: true }];
  gcalToken = () => 'x'; gcalCalendars = async () => L; gcalCals = L;
  gapi = async (path, opt = {}) => {
    const [p] = path.split('?'), a = p.split('/').map(decodeURIComponent), m = opt.method || 'GET', c = cal[a[1]], id = a[3];
    if (a[4] === 'move') {
      const to = cal[new URLSearchParams(path.split('?')[1]).get('destination')], e = c.get(id);
      if (mode === 'fail') throw new Error('gcal 403');
      if (mode !== 'dup') c.delete(id);
      const e2 = { ...e, id: mode === 'newid' ? id + 'N' : id }; to.set(e2.id, e2); return { ...e2 };
    }
    if (m === 'POST') { const e = { ...JSON.parse(opt.body), id: 'n' + (++n) }; c.set(e.id, e); return e; }
    if (m === 'PATCH') { Object.assign(c.get(id), JSON.parse(opt.body)); return c.get(id); }
    if (id) { if (!c.has(id)) throw new Error('gcal 404'); return c.get(id); }
    return { items: [...c.values()] };
  };
  let said = ''; toast = t => { said = t; };
  DAILY = true; document.body.classList.add('daily'); data = data || {}; data.date = todayStr();

  // ---- ③ 場所さがし ----
  await step('場所さがし', async () => {
    const f = (q, o) => travFindPlace(q, { near: [35.577, 139.558], ...o });
    for (const q of ['エア東京', 'AI東京', 'エアー東京']) {
      const r = await f(q, { title: true });
      ok('「' + q + '」→ Aer TOKYO(丸の内２丁目４−１)に決まる', r.state === 'one' && r.list[0].name === 'Aer TOKYO' && /丸の内２丁目４−１/.test(r.list[0].addr), r.state + ' ' + r.list.map(x => x.name).join(' / '));
    }
    const m = await f('日本橋三越'); ok('「日本橋三越」→ 本店の住所まで', m.state === 'one' && /日本橋室町/.test(m.list[0].addr));
    const d = await f('歯医者', { title: true }); ok('「歯医者」→ 決めつけず候補を3つまで', d.state === 'many' && d.list.length === 3, d.state + ' ' + d.list.length);
    const z = await f('ぽぺぷ堂'); ok('ない店 → 見つからない+Google マップの検索の住所', z.state === 'none' && z.url.startsWith('https://www.google.com/maps/search/?api=1&query='));
    asked = 0; await f('会議', { title: true }); ok('「会議」は探さない(回数をつかわない)', asked === 0);
  });

  // ---- ①③ 入れる枠(Safari 版) ----
  const say = async t => { $('#qaText').value = t; await qaRead(); await new Promise(r => setTimeout(r, 0)); };
  const y = todayStr().slice(0, 4);
  await step('入れる枠', async () => {
    await say('12月26日 日本橋三越 11時');
    ok('「12月26日 日本橋三越 11時」→ ファミリー', $('#qaCal').value === 'fam', $('#qaCal').value);
    ok('  時刻は 11:00・日は 12/26', $('#qaTime').value === '11:00' && /-12-26$/.test($('#qaDate').value), $('#qaDate').value + ' ' + $('#qaTime').value);
    ok('  枠に住所が出る', /日本橋室町/.test($('#qaWhere').textContent), $('#qaWhere').textContent);
    await qaSave();
    const e = [...cal.fam.values()].find(x => x.summary === '日本橋三越');
    ok('  入った予定: ファミリーに1つ・個人には無い・場所に住所', !!e && !cal.me.size && /日本橋三越本店 東京都中央区日本橋室町/.test(e.location), e && e.location);
    ok('  場所が名前と住所に分かれて読める', !!e && splitPlace(e.location).name === '日本橋三越本店' && /日本橋室町/.test(splitPlace(e.location).addr));
    await say('個人で 12月26日 歯医者 15時'); ok('「個人で 12月26日 歯医者 15時」→ 個人・名前は「歯医者」', $('#qaCal').value === 'me' && $('#qaTitle').value === '歯医者', $('#qaCal').value + ' ' + $('#qaTitle').value);
    ok('  候補が3つ出る(決めつけない)', document.querySelectorAll('#qaWhere [data-qapick]').length === 3);
    for (const t of ['僕だけ 明日 散髪 10時', '自分のカレンダーに 明日 散髪 10時']) { await say(t); ok('「' + t + '」→ 個人・名前は「散髪」', $('#qaCal').value === 'me' && $('#qaTitle').value === '散髪', $('#qaTitle').value); }
    await say('明日 個人面談 10時'); ok('「個人面談」はファミリーのまま', $('#qaCal').value === 'fam' && $('#qaTitle').value === '個人面談');
    await say('エア東京 13時'); ok('「エア東京 13時」→ 住所に 丸の内２丁目４−１', /丸の内２丁目４−１/.test($('#qaWhere').textContent), $('#qaWhere').textContent);
    document.querySelector('#qaBig [data-qacal]').click(); ok('入れる前の札をタップ → 個人', $('#qaCal').value === 'me');
    document.querySelector('#qaBig [data-qacal]').click(); ok('もう一度 → ファミリー', $('#qaCal').value === 'fam');
  });

  // ---- ②③ カード ----
  const ev = (id, name, q, extra = {}) => ({ gcal: true, id: 'g:' + id, eventId: id, calId: 'me', cal: '個人', name, googleQuery: q, lat: null, lng: null, time: '23:58', canWrite: true, host: true, guests: 0, pp: {}, link: 'https://calendar.google.com/', ...extra });
  const show = l => { items = l; items.forEach((it, k) => it.no = k + 1); allDays = [{ data: { date: data.date, items } }]; renderCards(); };
  const card = i => document.querySelector('#cards .card[data-i="' + i + '"]');
  await step('カードの住所', async () => {
    show([ev('a', '日本橋三越', '日本橋三越', { lat: 35.6856, lng: 139.7735, pinFixed: true }), ev('b', '打ち合わせ', '歯医者'), ev('c', '買い物', 'ぽぺぷ堂')]);
    ok('名前だけの場所: 枠が空にならない(すぐに名前か「調べています」)', !!card(0).querySelector('.place-line') && card(0).querySelector('.place-line').textContent.length > 8);
    await wait(() => ![...document.querySelectorAll('[data-addrfill]')].some(x => /調べています/.test(x.textContent)));
    ok('  場所の下の枠に住所が出る', /日本橋室町/.test(card(0).querySelector('.place-line').textContent), card(0).querySelector('.place-line').textContent);
    ok('  割れる時は候補を押して選べる', card(1).querySelectorAll('[data-addrpick]').length === 3);
    ok('  見つからない時は知らせと Google マップ', /見つかりませんでした/.test(card(2).querySelector('.place-line').textContent) && !!card(2).querySelector('.place-line a[href*="google.com/maps/search"]'));
  });
  await step('札', async () => {
    const seed = () => { cal.me.clear(); cal.fam.clear(); cal.me.set('s', { id: 's', summary: '散髪', extendedProperties: { private: { visit: 'done' } } }); };
    const badge = () => card(0).querySelector('[data-calswap]');
    seed(); show([ev('s', '散髪', '', { pp: { visit: 'done' } }), ev('t', '次', '', { after: 'g:s' })]);
    ok('札はボタン・青(個人)', !!badge() && badge().classList.contains('me') && /個人/.test(badge().textContent));
    badge().click(); await wait(() => /ファミリー/.test(badge().textContent));
    ok('札をタップ → ファミリー(緑)', badge().classList.contains('fam') && /ファミリー/.test(badge().textContent), badge().textContent);
    ok('  予定もファミリーへ・元の個人には残らない', cal.fam.has('s') && !cal.me.has('s') && items[0].calId === 'fam');
    ok('  「行けた」の印は残る', cal.fam.get('s').extendedProperties.private.visit === 'done');
    badge().click(); await wait(() => /個人/.test(badge().textContent));
    ok('もう一度 → 個人へ戻る・ファミリーには残らない', cal.me.has('s') && !cal.fam.has('s') && items[0].cal === '個人');
    mode = 'newid'; badge().click(); await wait(() => /ファミリー/.test(badge().textContent));
    ok('id が変わっても付いていく(前後の順の印も)', items[0].eventId === 'sN' && items[1].after === 'g:sN' && !cal.me.size);
    mode = 'dup'; seed(); show([ev('s', '散髪', '')]); badge().click(); await wait(() => /ファミリー/.test(badge().textContent));
    ok('わざと元に残すと「残っています」と知らせる(成功と言わない)', /残っています/.test(said), said);
    mode = 'fail'; seed(); show([ev('s', '散髪', '')]); said = ''; badge().click(); await wait(() => said);
    ok('移せなかった時は元のまま・そう知らせる', /移せませんでした/.test(said) && /個人/.test(badge().textContent) && cal.me.has('s') && !cal.fam.size, said);
    mode = 'ok'; seed(); show([ev('s', '散髪', '', { repeat: true })]); said = ''; badge().click(); await wait(() => said);
    ok('くり返しの予定は移さず、わけを知らせる', /くり返し/.test(said) && cal.me.has('s'), said);
    show([ev('s', '散髪', '', { canWrite: false })]); ok('書けない予定の札はボタンにしない', !badge() && !!card(0).querySelector('.badge.me'));
  });
  if (__errs.length) log.push('(ページのエラー ' + __errs.join(' / ') + ')');
  await fetch('/__result', { method: 'POST', body: log.join('\\n') });   // 試す.py が受け取る
}, 3000);
</script>`;
html = html.replace(/<\/body>\s*<\/html>\s*$/, () => post + '</body></html>');
if (!html.includes('/__result')) html += post;
fs.writeFileSync(out, html);
