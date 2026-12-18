// 「前に行った所」の候補: 出す・出さないの決まりと、スワイプ・長押しで消す・元に戻すを確かめる試しのページを作る(2026-12-18)
// 使い方: node cand_check.js <index.html> <出す html>
const fs = require('fs');
const [, , src, out] = process.argv;
let html = fs.readFileSync(src, 'utf8');
const pre = `<base href="/"><script>window.__errs=[];addEventListener('error',e=>__errs.push(e.message));
try{localStorage.removeItem('cand-hidden');}catch(e){}</script>`;
html = html.replace('<head>', '<head>' + pre);
const post = `<script>
setTimeout(async () => {
  const log = []; const ok = (n, c, i) => log.push((c ? 'OK  ' : 'NG  ') + n + (i ? ' … ' + i : ''));
  const sleep = t => new Promise(r => setTimeout(r, t));
  try {
    // 12/19 の松本の予定(カレンダーと同じ場所の文字)。印は地図で見つかった形(pinFixed なし)
    const ev = (id, name, q, lat, lng, extra = {}) => ({ gcal: true, id, eventId: id, name, googleQuery: q, lat, lng, time: '11:00', canWrite: true, ...extra });
    const alpico = ev('e1', 'タイムズ アルピコプラザ(駐車)', '長野県松本市深志1-3', 36.2307, 137.9660);
    const okina = ev('e2', 'おきな堂(ランチ)', '時代遅れの洋食屋 おきな堂 長野県松本市中央2-4-10', 36.2335, 137.9700);
    const bijutsu = ev('e3', '美術館', '松本市美術館', 36.2357, 137.9770);
    const approx = ev('e4', '駐車', '長野県松本市深志1-3', 36.2307, 137.9660, { approxPin: true });
    const tsuruya = ev('e5', 'ツルヤ 新なぎさ店', 'ツルヤ なぎさ店 〒390-0841 長野県松本市渚1-7-1', 36.2360, 137.9500);
    const hotel = ev('e6', 'たびのホテルlit 松本 チェックイン', 'たびのホテルlit 松本, 長野県松本市', 36.2310, 137.9640);
    ok('アルピコ(番地まで)は候補を聞かない', !asksPlace(alpico) && placeSure(alpico));
    ok('おきな堂(番地まで)は候補を聞かない', !asksPlace(okina));
    ok('ツルヤ(〒つき)は候補を聞かない', !asksPlace(tsuruya));
    ok('美術館(名前だけ)は今まで通り聞く', asksPlace(bijutsu) && checksPlace(bijutsu));
    ok('ホテル(市まで・番地なし)は今まで通り聞く', asksPlace(hotel));
    ok('おおよその印は聞く', asksPlace(approx));
    ok('場所のない予定は今まで通り聞く', asksPlace({ gcal: true, name: 'ランチ', lat: null }));
    // 前に行った所: ラゾーナ川崎(駐車)と、松本の別の駐車場・美術館の近く
    gcalCals = [{ id: 'x' }];
    me = [35.5900, 139.6600];   // ふだんいる所(川崎のあたり)
    pastPlaces.list = [
      { d: '2026-11-25', n: 'ラゾーナ 駐車', l: 'ラゾーナ川崎西口立体駐車場 神奈川県川崎市幸区堀川町72-1', id: 'p1', lat: 35.5330, lng: 139.6960 },
      { d: '2026-11-20', n: '美術館 駐車', l: '松本市美術館駐車場 長野県松本市中央4-2-22', id: 'p2', lat: 36.2365, lng: 137.9790 },
      { d: '2026-10-01', n: '美術館', l: '川崎市市民ミュージアム 神奈川県川崎市中原区等々力1-2', id: 'p3', lat: 35.5880, lng: 139.6520 }];
    items = [alpico, okina, bijutsu, approx];
    data = data || {}; data.date = '2026-12-19';
    const c4 = await placeCands(approx);
    ok('おおよその「駐車」: ラゾーナ川崎(川崎)は出ない', !c4.some(r => /ラゾーナ/.test(r.name)), c4.map(r => r.name).join(' / ') || '(なし)');
    const c3 = await placeCands(bijutsu);
    ok('美術館: 川崎の美術館は出ない・松本の美術館駐車場は出る', !c3.some(r => /川崎/.test(r.name)) && c3.some(r => /松本市美術館駐車場/.test(r.name)), c3.map(r => r.name).join(' / ') || '(なし)');
    // ふだんの日(近くの予定だけ)は前と同じに出る
    items = [{ gcal: true, id: 'd1', eventId: 'd1', name: 'ラゾーナ 駐車', lat: null, lng: null, time: '10:00' }, ev('d2', 'ランチ', '神奈川県川崎市幸区堀川町72-1', 35.5330, 139.6960)];
    const cd = await histPlaces('ラゾーナ 駐車', { date: '2026-12-19', anchors: dayAnchors(items[0]) });
    ok('ふだんの日: 近くのラゾーナは今まで通り出る', cd.some(r => /ラゾーナ/.test(r.name)), cd.map(r => r.name).join(' / '));

    // カードの箱で: スワイプ・長押しで消す・元に戻す
    items = [alpico, okina, bijutsu, approx];
    const host = document.createElement('div'); host.className = 'card'; host.dataset.i = '2';
    host.innerHTML = askPlaceHtml(bijutsu, 2); document.body.appendChild(host);
    const box = host.querySelector('[data-ask]');
    box._found = c3.concat([{ name: 'テストの所', lat: 36.24, lng: 137.98, country: 'jp', addr: '松本市' }]);
    drawAskList(box);
    const n0 = box.querySelectorAll('.cand-sw').length;
    ok('候補の行に削除ボタンの包み', n0 >= 2 && box.querySelectorAll('[data-canddel]').length === n0, n0 + '行');
    ok('「スワイプか長押しで消せます」の一言', !!box.querySelector('.cand-tip'));
    // 左にスワイプ
    const row = box.querySelector('.cand-sw:last-child > :last-child') || box.querySelectorAll('.cand-sw')[n0 - 1].lastElementChild;
    const r0 = row.getBoundingClientRect(), y = r0.top + 10, x = r0.right - 20;
    const pe = (type, el, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: cx, clientY: y, isPrimary: true }));
    pe('pointerdown', row, x); pe('pointermove', row, x - 30); pe('pointermove', row, x - 80); pe('pointermove', row, x - 100); pe('pointerup', row, x - 100);
    const sw = row.parentElement;
    ok('左にスワイプで「削除」が出る', sw.classList.contains('open') && getComputedStyle(sw.querySelector('.cand-del')).visibility === 'visible');
    await sleep(500);
    const name0 = box._found[n0 - 1].name;
    sw.querySelector('.cand-del').click();
    await sleep(50);
    ok('「削除」で候補が消える', box.querySelectorAll('.cand-sw').length === n0 - 1 && !box._found.some(r => r.name === name0));
    ok('消した候補を覚える', candHidden(bijutsu, { lat: 36.24, lng: 137.98 }));
    const bar = document.querySelector('#undoBars .undo-bar');
    ok('「元に戻す」が出る', !!bar && /元に戻す/.test(bar.textContent));
    bar.querySelector('button').click(); await sleep(50);
    ok('元に戻すで候補が戻る・覚えを外す', box.querySelectorAll('.cand-sw').length === n0 && !candHidden(bijutsu, { lat: 36.24, lng: 137.98 }));
    // 長押し
    const first = box.querySelector('.cand-sw').lastElementChild, rf = first.getBoundingClientRect();
    first.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'touch', clientX: rf.left + 30, clientY: rf.top + 10, isPrimary: true }));
    await sleep(700);
    const dlg = document.querySelector('.place-ok');
    ok('長押しで「この候補を消しますか?」', !!dlg && /この候補を消しますか/.test(dlg.textContent));
    ok('長押しでは予定を直す窓は出ない', document.querySelector('#evEdit')?.hidden !== false);
    first.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'touch', clientX: rf.left + 30, clientY: rf.top + 10 }));
    first.click();   // 離した時の「押した」
    await sleep(50);
    ok('離した時の「押した」で窓は閉じない・行き先も変わらない', !!document.querySelector('.place-ok'));
    const firstName = box._found[0].name;
    document.querySelector('.place-ok [data-po="yes"]').click(); await sleep(50);
    ok('「消す」で消える', !box._found.some(r => r.name === firstName), firstName);
    const again = await placeCands(bijutsu);
    ok('次に探しても消した候補は出ない', !again.some(r => r.name === firstName), again.map(r => r.name).join(' / ') || '(なし)');
    // 消して何も残らない「印のある予定」の箱は隠れる
    box._found = []; drawAskList(box);
    ok('候補がなくなった箱は隠れる', box.hidden === true);
    // 大きな画面の行
    plCands = { 2: c3.slice() };
    const ph = plRowHtml(bijutsu, 2);
    ok('大きな画面の候補にも削除の包み', /data-canddel="p2:0"/.test(ph) && /data-plcand="2:0"/.test(ph));
    ok('合っている予定(アルピコ)の行に候補の箱は出ない', !/pl-cands/.test(plRowHtml(alpico, 0)));
  } catch (e) { log.push('NG  エラー ' + e.message + ' ' + (e.stack || '').split('\\n')[1]); }
  if (__errs.length) log.push('NG  ページのエラー ' + __errs.join(' / '));
  document.body.insertAdjacentHTML('beforeend', '<pre id="mt">RESULT\\n' + log.join('\\n') + '\\nEND</pre>');
}, 3000);
</script>`;
html = html.replace(/<\/body>\s*<\/html>\s*$/, post + '</body></html>');
if (!html.includes('id="mt"')) html += post;
fs.writeFileSync(out, html);
console.log('作った', out);
