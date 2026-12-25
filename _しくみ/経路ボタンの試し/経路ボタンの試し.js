// どの予定カードにも、今いる所からの 🚗 経路・🚇 電車・地図が「スクロールしないで見える所」にあるかを、実際に描いて確かめる試しのページを作る
// (2026-12-18 Takuさん「1軒目を飛ばして2軒目に今いる所から行きたいのに、2枚目には前の予定からしか出ない」)
// 文字の一致だけの点検では、ボタンがカードの下(高さの決まったカードの中のスクロールの先)に押し出されたのを見落としたため、描いて位置を見る
// 使い方: node 経路ボタンの試し.js <index.html> <出す html>(試す.sh から動く)
const fs = require('fs');
const [, , src, out] = process.argv;
let html = fs.readFileSync(src, 'utf8');
const pre = `<base href="/"><script>window.__errs=[];addEventListener('error',e=>__errs.push(e.message));
try{localStorage.removeItem('trip-visits');}catch(e){}</script>`;
html = html.replace('<head>', '<head>' + pre);
html = html.replace('<head>', `<head><script>try{localStorage.setItem('daily-view','{"old":true}')}catch(e){}</script>`);   // 今までの横カードの画面で見る(縦の一覧は 日常画面の試し が見る)
const post = `<script>
setTimeout(async () => {
  const log = []; const ok = (n, c, i) => log.push((c ? 'OK  ' : 'NG  ') + n + (i ? ' … ' + i : ''));
  try {
    // 12/19 松本の日常の予定(1軒目・2軒目・3軒目と、座標のない場所の文字だけの予定。長いメモの予定も)
    const ev = (id, name, q, lat, lng, time, extra = {}) => ({ gcal: true, id, eventId: id, name, googleQuery: q, lat, lng, time, canWrite: true, cal: 'ファミリー', ...extra });
    DAILY = true; document.body.classList.add('daily');
    data = data || {}; data.date = '2026-12-19';
    items = [
      ev('e1', 'ツルヤ 新なぎさ店', 'ツルヤ なぎさ店 〒390-0841 長野県松本市渚1-7-1', 36.2360, 137.9500, '10:00'),
      ev('e2', 'タイムズ アルピコプラザ', '長野県松本市深志1-3', 36.2307, 137.9660, '11:00', { arrive: '10:50' }),
      ev('e3', 'おきな堂', '時代遅れの洋食屋 おきな堂 長野県松本市中央2-4-10', 36.2335, 137.9700, '12:00', { memo: 'ハヤシライス。混むので早めに。駐車場はない' }),
      ev('e4', '松本城', '松本城', null, null, '14:00')];
    items.forEach((it, k) => it.no = k + 1);
    renderCards();
    const cards = [...document.querySelectorAll('#cards .card')];
    ok('カードが4枚', cards.length === 4, cards.length);
    cards.forEach((c, k) => {
      const it = items[+c.dataset.i], nm = it.name;
      const drv = c.querySelector('a[data-dir="driving"]'), trn = c.querySelector('a[data-dir="transit"]');
      const mapA = [...c.querySelectorAll('.btns a')].find(a => a.textContent.trim() === '地図');
      // カードの中をスクロールしないで見えるか(カードの見える高さの中に、ボタンの下のふちが入る)
      const cr = c.getBoundingClientRect();
      const seen = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= cr.top && r.bottom <= cr.top + c.clientHeight; };
      ok(nm + ': 🚗 経路(今いる所から)がスクロールなしで見える', seen(drv) && !/origin=/.test(drv.href), drv ? Math.round(drv.getBoundingClientRect().bottom - cr.top) + 'px / カードの高さ ' + c.clientHeight + 'px' : 'ボタンなし');
      ok(nm + ': 🚇 電車(今いる所から)がスクロールなしで見える', seen(trn) && !/origin=/.test(trn.href));
      ok(nm + ': 地図がある', seen(mapA));
      const prev = [...c.querySelectorAll('a')].filter(a => /前の予定から/.test(a.textContent));
      if (k > 0 && it.lat != null) {
        ok(nm + ': 「前の予定から」も残っている(両方並ぶ)', prev.length === 2);
        if (prev.length && drv) ok(nm + ': 今いる所からが「前の予定から」より上', drv.getBoundingClientRect().top < prev[0].getBoundingClientRect().top);
      }
    });
    me = [36.23, 137.96];
    try { updateGoTimes(); } catch (e) { log.push('NG  updateGoTimes ' + e.message); }
    document.querySelectorAll('#cards .card').forEach(c => ok(items[+c.dataset.i].name + ': 現在地が分かった後も経路ボタン', !!c.querySelector('a[data-dir="driving"]')));
  } catch (e) { log.push('NG  エラー ' + e.message + ' ' + (e.stack || '').split('\\n')[1]); }
  if (__errs.length) log.push('(ページのエラー ' + __errs.join(' / ') + ')');
  document.body.insertAdjacentHTML('beforeend', '<pre id="mt">RESULT\\n' + log.join('\\n') + '\\nEND</pre>');
}, 3000);
</script>`;
html = html.replace(/<\/body>\s*<\/html>\s*$/, post + '</body></html>');
if (!html.includes('id="mt"')) html += post;
fs.writeFileSync(out, html);
