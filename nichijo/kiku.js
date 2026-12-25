// 話した言葉・打った言葉を読む(ルールだけ。外の AI は呼ばない)。1つの入口で「予定」と「お任せの条件」の両方を読み分ける
(function (root) {
  'use strict';
  const Jun = root.Jun || require('./order.js').Jun;
  let base = '';                                     // 見本の「今日」。画面から入れる
  const todayStr = () => base || new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const toHM = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  // ▼ ここから index.html の写し(MINE_RE・qaParse)。直す時は index.html を直してから写し直す
const MINE_RE = /(?:個人|プライベート)(?:的に|用に|だけ)?(?:の?カレンダー|の予定)?(?:で|に|の|は)|(?:自分|僕|ぼく|俺|おれ|私|わたし)(?:だけの?|の)(?:カレンダー|予定)(?:で|に|は)?|(?:自分|僕|ぼく|俺|おれ|私|わたし)だけ(?:で|に|の|は)?|(?:自分|僕|ぼく|俺|おれ|私|わたし)用(?:で|に)?|(?:^|[\s　、。])(?:個人|自分|プライベート)(?:で|に|は)?(?=$|[\s　、。\d０-９])/g;
const wantsMine = t => !/(?:ファミリー|家族)の?(?:カレンダー)?に/.test(t) && new RegExp(MINE_RE.source).test(t);
function qaParse(raw, baseDay) {
  let s = String(raw || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/：/g, ':').replace(/[　、。]/g, ' ');
  for (const p of ['トラベラーに予定を入れて', '予定を入れて', '予定を追加', 'ファミリーカレンダーに', 'ファミリー カレンダーに', '家族のカレンダーに', 'ファミリーに', 'ファミリーで']) s = s.split(p).join(' ');
  s = s.replace(MINE_RE, ' ');
  const take = re => { const m = s.match(re); if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return m; };
  const today = todayStr(), y0 = +today.slice(0, 4), md = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let day = baseDay || today, g;
  if (take(/明後日|あさって/)) day = addDays(today, 2);
  else if (take(/明日|あした|あす/)) day = addDays(today, 1);
  else if (take(/今日|きょう|本日/)) day = today;
  else if ((g = take(/(\d{1,2})\s*(?:月|\/)\s*(\d{1,2})\s*日?/))) { day = md(y0, +g[1], +g[2]); if (day < today) day = md(y0 + 1, +g[1], +g[2]); }
  else if ((g = take(/(来週|今週)?\s*の?\s*([日月火水木金土])曜日?/))) {
    const wi = '日月火水木金土'.indexOf(g[2]), tw = new Date(today + 'T00:00:00').getDay();
    let add = (wi - tw + 7) % 7;
    if (g[1] === '来週') { const toMon = (1 - tw + 7) % 7 || 7; add = toMon + (wi + 6) % 7; }
    day = addDays(today, add);
  } else if ((g = take(/(\d{1,2})日/)) && +g[1] >= 1 && +g[1] <= 31) {
    const m0 = +today.slice(5, 7); day = md(y0, m0, +g[1]);
    if (day < today) day = m0 === 12 ? md(y0 + 1, 1, +g[1]) : md(y0, m0 + 1, +g[1]);
  }
  const T = '(午前|午後|朝|昼|夕方|夜)?\\s*(\\d{1,2})\\s*(?:時(?!間)|:)\\s*(半|\\d{1,2})?\\s*分?';
  const hm = (part, h, m) => { h = +h; m = m === '半' ? 30 : +(m || 0); if (['午後', '夕方', '夜'].includes(part) && h < 12) h += 12; if (part === '昼' && h < 6) h += 12; return toHM(Math.min(h, 23) * 60 + Math.min(m, 59)); };
  let time = '', end = '';
  if ((g = take(new RegExp(T + '\\s*(?:から|〜|~|-|ー)\\s*' + T)))) { time = hm(g[1], g[2], g[3]); end = hm(g[4] || g[1], g[5], g[6]); if (end <= time) end = ''; }
  else if ((g = take(new RegExp(T + '\\s*(?:から|〜|~)?')))) time = hm(g[1], g[2], g[3]);
  if ((g = take(/(\d{1,2})\s*時間/)) && time) end = toHM(Math.min(toMin(time) + 60 * +g[1], 23 * 60 + 59));
  const trim = w => {
    w = w.trim();
    for (const p of ['予定を入れて', '予定入れて', 'を入れて', '入れて', 'の予定', '予定']) if (w.endsWith(p) && w.length > p.length) w = w.slice(0, -p.length);
    for (const p of ['に', 'で', 'は', 'の', 'を', 'から']) if (w.endsWith(p) && w.length > p.length + 1) w = w.slice(0, -p.length);
    return w === '予定を入れて' || w === '入れて' ? '' : w;
  };
  let words = s.split(/\s+/).map(trim).filter(w => w && !['の', 'に', 'で', 'は', 'を', 'から', 'まで', 'へ'].includes(w));
  let title = '', place = '';
  const i = words.findIndex(w => { const k = w.indexOf('で'); return k > 0 && k < w.length - 1 && !['個人', '自分', '家族', 'みんな', '二人', 'ふたり', '一人', 'ひとり', '車', '電車'].some(x => w.slice(0, k).endsWith(x)); });
  if (i >= 0) {
    const w = words[i], k = w.indexOf('で'); place = w.slice(0, k); title = trim(w.slice(k + 1)); words.splice(i, 1);
    if (!title && words.length) title = words.shift();
    if (words.length) title += ' ' + words.join(' ');
  } else if (words.length >= 2) { title = words.slice(0, -1).join(' '); place = words[words.length - 1]; }   // 場所は最後の言葉(「フィット 点検 あざみ野」。2026-12-11)
  else if (words.length) title = words[0];
  place = place.replace('場所は', '').trim();
  return { day, time, end, title: title || '予定', place };
}
  // ▲ ここまで写し
  const KIND = { 'ランチ': 'lunch', 'お昼ごはん': 'lunch', '昼ごはん': 'lunch', '昼食': 'lunch', 'お昼': 'lunch', 'カフェ': 'cafe', 'お茶': 'cafe', '喫茶': 'cafe', '買い物': 'shop', 'ショッピング': 'shop' };
  const KIND_NAME = { lunch: 'ランチ', cafe: 'カフェ', shop: '買い物' };
  const kindOf = n => /ランチ|昼ごはん|昼食|お昼/.test(n) ? 'lunch' : /カフェ|cafe|coffee|コーヒー|珈琲|喫茶|スタバ|スターバックス|お茶/i.test(n) ? 'cafe' : /買い物|ショッピング|デパート|ストア|モール|ヒカリエ|高島屋|アウトレット|百貨店/.test(n) ? 'shop' : 'other';
  // 場所の要らない予定(来てもらう・家でする)。候補を出さず、並び替えにも入れない
  const noPlaceName = n => /(来る|くる|来ます|来訪|届く|届きます|宅配|受け取り|受取|工事|立ち会い|立会|電話|オンライン|リモート|zoom|掃除|洗濯|編集|投稿|配信|締め切り|〆切|休み|誕生日)/i.test(n);
  const zen = s => String(s || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/：/g, ':');
  // 文字の数は変えない(条件の位置を元の文の何文字目かで返すため)
  const kan = s => s.replace(/一(?=万歩)/g, '1').replace(/[一二三四五六七八九](?=時間)/g, c => '一二三四五六七八九'.indexOf(c) + 1);
  const JP = '午前|午後|夕方|夜|昼';
  const DUR = '(?:(\\d+)\\s*時間\\s*(半)?(?:(\\d+)\\s*分)?|(\\d+|三十|四十五|四十|二十)\\s*分|(半)時間)';
  const NUM = { '二十': 20, '三十': 30, '四十': 40, '四十五': 45 };
  const durMin = g => g[4] ? 30 : g[3] ? NUM[g[3]] || +g[3] : +g[0] * 60 + (g[1] ? 30 : 0) + (+g[2] || 0);
  function kiku(raw, day, nowMin) {
    const conds = [], events = []; let rec = false, at = null, said = null;   // said = 話の中で言った日(「明日は電車中心で」)。言わなければ null
    const add = c => { const k = conds.findIndex(x => x.type === c.type && x.kind === c.kind); if (k >= 0) conds.splice(k, 1); conds.push({ ...c, day: said, from: at[0], to: at[1] }); };   // from〜to = 元の文(raw)の何文字目から何文字目の前まで
    const rest = [];
    for (const pm of kan(zen(raw)).matchAll(/[^。\n]+/g)) {
      const dd = qaParse(pm[0], '-').day; if (dd !== '-') said = dd;
      let s = pm[0], hit = 0; const off = pm.index;   // off = この文が元の文の何文字目からか
      const cut = (re, f) => { const m = s.match(re); if (!m) return; const lead = m[0].match(/^\s*/)[0].length, tail = m[0].match(/\s*$/)[0].length;
        at = [off + m.index + lead, off + m.index + m[0].length - tail];
        if (f(m) === false) return; hit++; s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length); };
      cut(new RegExp(`(${JP})?\\s*(\\d{1,2})\\s*(?:時|:)\\s*(半|\\d{1,2})?\\s*分?\\s*(?:まで|前|ごろ|頃)\\s*に?は?\\s*(?:家に|自宅に)?\\s*(?:帰り|帰る|帰宅|戻り|戻る|帰っ|戻っ)(?:たい|ます|する|して)?`), m => {
        let h = +m[2]; if (/午後|夕方|夜/.test(m[1] || '') && h < 12) h += 12; else if (!m[1] && h < 12 && h * 60 <= Math.max(nowMin || 0, 540)) h += 12;
        const min = h * 60 + (m[3] === '半' ? 30 : +(m[3] || 0)); add({ type: 'back', min, label: `${Jun.toHM(min)}までに帰宅` });
      });
      cut(/(?:あまり|あんまり|なるべく)?\s*(?:歩きたくない|歩かない(?:で|ように)?|歩くのは?(?:いや|嫌|つらい|少なめ)|歩きは?少なめ)|(?:電車|バス|乗り物)(?:を)?(?:中心|メイン|多め)|(?:電車|乗り物)で(?:まわ|回)りたい/, () => add({ type: 'move', v: 'less', label: '電車中心' }));
      cut(/(?:\d+万|\d*千|\d{4,5})\s*歩(?:く|き|以上)?\s*(?:歩き)?(?:たい)?|歩き(?:を)?(?:中心|メイン|多め)|(?:たくさん|いっぱい|なるべく)?\s*歩きたい/, m => add({ type: 'move', v: 'more', label: /歩/.test(m[0]) && /\d/.test(m[0]) ? `歩き中心(${m[0].match(/[\d万千]+/)[0]}歩)` : '歩き中心' }));
      const clock = /\d{1,2}\s*(?:時(?!間)|:\d)/.test(s);    // 「13時からカフェ1時間」は条件でなく予定
      if (!clock) for (let k = 0; k < 3; k++) cut(new RegExp(`(${Object.keys(KIND).join('|')})\\s*(?:の時間|の滞在)?\\s*(?:は|を|に|で)?\\s*${DUR}(?:くらい|ぐらい|ほど)?`), m => {
        const min = durMin(m.slice(2)); if (!min || min > 360) return false;
        const kind = KIND[m[1]]; add({ type: 'stay', kind, min, label: `${KIND_NAME[kind]} ${min}分` });
      });
      cut(/(?:どこか)?\s*(?:おすすめ|オススメ|お勧め)(?:の(?:店|所|ところ|場所|カフェ|ランチ))?(?:を|は)?(?:教えて|出して|ある|ない)?/, () => { rec = true; });
      if (hit) {   // 条件を抜いた残りが、つなぎの言葉だけなら捨てる
        let b = '';
        const FILL = /今日は?|きょうは?|明後日は?|あさっては?|明日は?|あしたは?|お任せ|おまかせ|任せる|(?:組んで|並べて|回って|まわって|お願い(?:します)?|ください|ほしい|にして|にしたい|したい|たいです|たい|です|ます|から|ので|けど|それと|あと|あとは|で|は|に|を|が|と|も|の|、|,|\s)/g;
        b = s.replace(FILL, ''); s = b.length >= 2 ? s : '';
      }
      if (s.replace(/[、,\s]/g, '')) rest.push([s, said]);
    }
    for (const [s, d0] of rest) {
      const r = qaParse(s, d0 || day); let { title, place, end } = r;
      const dm = !end && s.match(new RegExp(DUR)); let stay = 0;
      if (dm && !/時間後|分後/.test(s)) { stay = durMin(dm.slice(1)); if (stay > 360) stay = 0; }
      const clean = t => t.replace(/^(?:に|は|から|、)+(?=\S{2})/, '').replace(new RegExp('(?:で|は|を)?\\s*' + DUR), '').replace(/(?:に|へ)?(?:行く|行きたい|行って|寄る|寄りたい)$/, '').replace(/(?:を)?(?:足して|追加して|追加|入れて)$/, '').trim();
      title = clean(title) || title; place = clean(place);
      if (r.time && !r.end && stay) end = toHM(Math.min(toMin(r.time) + stay, 1439));
      // 予定とも条件とも読めない言葉(「えーと」「早めに帰りたい」など)は、予定にしない → 画面が「条件は見つかりませんでした」と出す
      if (!r.time && !place && (/(たい|たいです|にして|して|ください|お願い(します)?|かな|ですか|[?？])$/.test(title) || /^(え[ーっ]?と|えっとー?|あのー?|うーん|んー?|はい|うん|そうだね|ありがとう|テスト)$/.test(title) || title === '予定')) continue;
      events.push({ day: r.day, time: r.time, end, stay: r.time ? 0 : stay, name: title === '予定' && place ? place : title, place, kind: kindOf(`${title} ${place}`), noPlace: noPlaceName(title) && !place });
    }
    return { conds: conds.sort((a, b) => a.from - b.from), events, rec };
  }

  // 光らせる場所の点検: その位置の文字だけをもう一度読んでも、同じ条件になるか。頭と終わりに余りの字があってもだめ
  function posOk(raw, c, nowMin) {
    const t = String(raw).slice(c.from, c.to), again = kiku(t, todayStr(), nowMin).conds;
    return c.to > c.from && again.length === 1 && again[0].label === c.label && again[0].from === 0 && again[0].to === t.length;
  }

  // ---- 場所さがし(見本の候補表 + ストック + 無料の地図)。自動で決めるのは「名前がほぼ同じ候補が1つだけ」の時 ----
  const nfk = t => String(t || '').normalize('NFKC').toLowerCase().replace(/[\s・\-‐ー()()「」、。,.]/g, '');
  const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  function same(a, b) {   // 0〜1。1 = 同じ
    a = nfk(a); b = nfk(b); if (!a || !b) return 0; if (a === b) return 1;
    const x = pairs(a), y = pairs(b); let n = 0; x.forEach((v, k) => { n += Math.min(v, y.get(k) || 0); });
    return 2 * n / Math.max(1, a.length + b.length - 2);
  }
  const PREF_RE = /^(北海道|東京都|京都府|大阪府|.{2,3}県)/;
  // index.html の placeNameSure と同じ考え: 住所・番地・座標の文字は「場所の名前」とみなさない
  const nameSure = p => { const n = String(p.name || '').normalize('NFKC').trim(); return n.length >= 2 && p.lat != null && !PREF_RE.test(n) && !/^\d|丁目|番地|\d+-\d+|^[-\d.,\s]+$/.test(n); };
  const GENERIC = /^(ランチ|昼ごはん|お昼|昼食|カフェ|お茶|喫茶店?|買い物|ショッピング|散歩|予定|用事|ディナー|夕ごはん|ごはん)$/;
  function rank(q, lists, me) {
    const out = [], nq = nfk(q);
    for (const [src, list] of lists) for (const c of list) {
      const names = [c.name, ...(c.y || [])], s = Math.max(...names.map(n => same(q, n)));
      const part = nq.length >= 2 && names.some(n => nfk(n).includes(nq) || (nfk(n).length >= 3 && nq.includes(nfk(n))));
      if (s < 0.45 && !part && src !== 'chizu') continue;
      out.push({ ...c, src, s, d: me && c.lat != null ? Jun.meters(me, c) : Infinity });
    }
    out.sort((a, b) => (b.s >= .8) - (a.s >= .8) || a.d - b.d || b.s - a.s);
    const uniq = out.filter((c, i) => out.findIndex(o => o.lat != null && c.lat != null ? Jun.meters(o, c) < 120 && same(o.name, c.name) > .5 : nfk(o.name) === nfk(c.name)) === i);
    const sure = uniq.filter(c => c.s >= 0.8 && nameSure(c));
    return { list: uniq.slice(0, 6), one: sure.length === 1 && !GENERIC.test(q.trim()) ? sure[0] : null };
  }
  root.Kiku = { kiku, posOk, qaParse, kindOf, noPlaceName, rank, same, nameSure, GENERIC, addDays, setToday: d => { base = d; } };
})(typeof module === 'object' && module.exports ? module.exports : window);
