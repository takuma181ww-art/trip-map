// 旅行と日常の予定カードが「同じボタンを持ち、下までスクロールでき、行けたボタンがいつも見える」かを、実際に描いて確かめる試しのページを作る
// (2026-12-19 Takuさん「日常タブのカードは『もう出る時間です』の先が切れて見えない。行けたボタンも旅行タブと同じに」)
// アプリの日常はカードの上に「＋予定を入れる」などがあり、カードの高さが 230pt ほどしかない。Chrome の大きな窓では切れが見えないので、カードを同じ低さにして見る
// 使い方: node カードの試し.js <index.html> <出す html>(試す.py から動く)
const fs = require('fs');
const [, , src, out] = process.argv;
let html = fs.readFileSync(src, 'utf8');
const pre = `<base href="/"><script>window.__errs=[];addEventListener('error',e=>__errs.push(e.message));
try{localStorage.removeItem('trip-visits');}catch(e){}</script>
<style>#cards .card{height:230px!important;max-height:230px!important;}</style>`;
html = html.replace('<head>', '<head>' + pre);
html = html.replace('<head>', `<head><script>try{localStorage.setItem('daily-view','{"old":true}')}catch(e){}</script>`);   // 今までの横カードの画面で見る(縦の一覧は 日常画面の試し が見る)
const post = `<script>
setTimeout(async () => {
  const log = []; const ok = (n, c, i) => log.push((c ? 'OK  ' : 'NG  ') + n + (i ? ' … ' + i : ''));
  const kinds = {};
  const kindOf = el => el.dataset.dir ? 'dir:' + el.dataset.dir : el.dataset.visit ? 'visit:' + el.dataset.visit.split(':')[1] : (el.textContent.trim() === '地図' ? '地図' : null);
  const run = (mode) => {
    const daily = mode === 'daily';
    DAILY = daily; document.body.classList.toggle('daily', daily);
    data = data || {}; data.date = daily ? todayStr() : '2026-12-19';
    const ev = (id, name, q, lat, lng, time, extra = {}) => ({ gcal: daily, id, eventId: id, name, googleQuery: q, lat, lng, time, canWrite: true, cal: 'ファミリー', link: 'https://calendar.google.com/', ...extra });
    // 日常は「今の時刻の前の予定(過ぎた)・あとの予定」を作る。旅行は日付が今日ではないので過ぎたものはない
    const t = new Date(), past = '00:01', later = '23:58';
    items = [
      ev('e1', 'ツルヤ 新なぎさ店', 'ツルヤ なぎさ店 長野県松本市渚1-7-1', 36.2360, 137.9500, past),
      ev('e2', 'タイムズ アルピコプラザ', '長野県松本市深志1-3', 36.2307, 137.9660, later, { arrive: '23:50', memo: '駐車場の入口は北側。長いメモが入るとカードの下まで伸びる。もう一度書く。さらに一行。さらにもう一行。' }),
      ev('e3', 'おきな堂', '時代遅れの洋食屋 おきな堂 長野県松本市中央2-4-10', 36.2335, 137.9700, '23:59', { memo: 'ハヤシライス。混むので早めに。駐車場はない' })];
    items.forEach((it, k) => it.no = k + 1); allDays = [{ data: { date: data.date, items } }];
    me = [36.2340, 137.9690];   // おきな堂から歩いて数分の所
    renderCards();
    try { updateGoTimes(); } catch (e) { log.push('NG  ' + mode + ' updateGoTimes ' + e.message); }
    const cards = [...document.querySelectorAll('#cards .card')];
    ok(mode + ': カードが3枚', cards.length === 3, cards.length);
    kinds[mode] = new Set();
    cards.forEach(c => {
      const it = items[+c.dataset.i], nm = mode + ' ' + it.name;
      c.querySelectorAll('a,button').forEach(el => { const k = kindOf(el); if (k) kinds[mode].add(k); });
      const cr = c.getBoundingClientRect();
      const seen = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= cr.top - 1 && r.bottom <= cr.top + c.clientHeight + 1; };
      const done = c.querySelector('[data-visit$=":done"]'), skip = c.querySelector('[data-visit$=":skip"]');
      ok(nm + ': ✓ 行けた がスクロールなしで見える', seen(done), done ? Math.round(done.getBoundingClientRect().bottom - cr.top) + 'px / ' + c.clientHeight + 'px' : 'ボタンなし');
      ok(nm + ': ' + (daily ? '保留' : '行けなかった') + ' がスクロールなしで見える', seen(skip));
      ok(nm + ': 🚗 経路がある(消さない)', !!c.querySelector('a[data-dir="driving"]'));
      ok(nm + ': 🚇 電車と地図がある', !!c.querySelector('a[data-dir="transit"]') && [...c.querySelectorAll('.btns a')].some(a => a.textContent.trim() === '地図'));
      // 一番下まで送った時、最後の部品がカードの中に入るか(下が切れない)
      c.scrollTop = c.scrollHeight;
      const last = [...c.children].filter(x => x.getBoundingClientRect().height > 0).pop();
      const lb = last.getBoundingClientRect().bottom, bottom = c.getBoundingClientRect().top + c.clientHeight;
      ok(nm + ': 下まで送ると最後まで見える', lb <= bottom + 1, Math.round(lb - bottom) + 'px はみ出し');
      c.dispatchEvent(new Event('scroll'));
      ok(nm + ': 下まで送ったら「下に続き」の印が消える', !c.classList.contains('more'));
      c.scrollTop = 0; c.dispatchEvent(new Event('scroll'));
      if (c.scrollHeight - c.clientHeight > 6) ok(nm + ': 続きがあれば「下に続き」の印', c.classList.contains('more'));
    });
    // 近い所は 🚶 徒歩がいちばん目立つボタン、🚗 経路も残る
    const okiC = cards.find(c => items[+c.dataset.i].name === 'おきな堂');
    const w = okiC.querySelector('a[data-dir="walking"]');
    ok(mode + ' おきな堂(近い): 🚶 徒歩が出て、いちばん目立つ', !!w && !w.hidden && w.classList.contains('btn-main'));
    ok(mode + ' おきな堂(近い): 🚗 経路も残る', !!okiC.querySelector('a[data-dir="driving"]'));
    const farC = cards.find(c => items[+c.dataset.i].name === 'ツルヤ 新なぎさ店');
    const w2 = farC.querySelector('a[data-dir="walking"]');
    ok(mode + ' ツルヤ(遠い): 🚗 経路がいちばん目立つ・徒歩は出さない', (!w2 || w2.hidden) && farC.querySelector('a[data-dir="driving"]').classList.contains('btn-main'));
    if (daily) {
      // 過ぎた予定は「行けた?」で聞き、並びは次の予定から(過ぎたものは後ろ)
      const pc = cards.find(c => items[+c.dataset.i].name === 'ツルヤ 新なぎさ店');
      ok('daily 過ぎた予定: 「行けた?」と聞く', !!pc.querySelector('.visit-q'));
      ok('daily 過ぎた予定: 「もう出る時間です」は出さない', !/もう出る時間/.test(pc.textContent));
      ok('daily 並び: 次の予定から(過ぎた予定は後ろ)', items[+cards[0].dataset.i].name !== 'ツルヤ 新なぎさ店', cards.map(c => items[+c.dataset.i].name).join(' → '));
    }
    // 行けたを押すと上の数に出る
    const before = (document.querySelector('#visitBar') || {}).textContent || '';
    const db = document.querySelector('#cards .card [data-visit$=":done"]');
    db.click();
    const after = (document.querySelector('#visitBar') || {}).textContent || '';
    ok(mode + ': ✓ 行けた を押すと上の「行けた」の数が増える', /行けた\\s*1/.test(after), before.trim() + ' → ' + after.trim());
    try { localStorage.removeItem('trip-visits'); } catch (e) {}
  };
  try {
    run('trip');
    run('daily');
    const a = [...kinds.trip].sort().join(','), b = [...kinds.daily].sort().join(',');
    ok('旅行と日常で同じ種類のボタン', a === b, '旅行[' + a + '] 日常[' + b + ']');
    log.push('BUTTONS trip ' + a);
    log.push('BUTTONS daily ' + b);
  } catch (e) { log.push('NG  エラー ' + e.message + ' ' + (e.stack || '').split('\\n')[1]); }
  if (__errs.length) log.push('(ページのエラー ' + __errs.join(' / ') + ')');
  document.body.insertAdjacentHTML('beforeend', '<pre id="mt">RESULT\\n' + log.join('\\n') + '\\nEND</pre>');
}, 3000);
</script>`;
html = html.replace(/<\/body>\s*<\/html>\s*$/, post + '</body></html>');
if (!html.includes('id="mt"')) html += post;
fs.writeFileSync(out, html);
