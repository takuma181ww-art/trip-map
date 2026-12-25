// 並び順と聞き取りの試し。動かし方: node _しくみ/日常画面の試し/計算の試し.js(1つでも NG なら終わりの番号が1)
const fs = require('fs'), path = require('path');
const { Jun } = require('../../nichijo/order.js'), { Kiku } = require('../../nichijo/kiku.js'), { Mihon } = require('./計算の見本.js');
let ng = 0; const ok = (n, c, x) => { if (!c) ng++; console.log(`${c ? 'OK' : 'NG'}  ${n}${x !== undefined ? '  … ' + x : ''}`); };
const M = k => { const m = Mihon.MIHON[k]; return [m.items, { now: m.now, me: m.me, home: m.home }]; };
const names = r => r.items.map(x => x.name.slice(0, 7)).join(' → ');
const C = (text, now = 630) => Kiku.kiku(text, '2026-12-25', now).conds;

console.log('— 決まり(カフェはランチの後)');
{ const [it, o] = M('cafe');
  const raw = Jun.plan(it, { ...o, nearestOnly: true }), off = Jun.plan(it, { ...o, rules: { meal: false, area: true } }), on = Jun.plan(it, o);
  ok('わざと壊す: 近い順だけだと カフェが先に来る(見つけられる)', raw.problems.cafeFirst, names(raw));
  ok('わざと壊す: 計算から食事の決まりだけ外しても カフェが先に来る', off.problems.cafeFirst, names(off));
  ok('決まりを入れると カフェはランチの後', !on.problems.cafeFirst, names(on)); }
console.log('— 決まり(エリアを片付けてから次へ)');
{ const [it, o] = M('oufuku');
  const off = Jun.plan(it, { ...o, nearestOnly: true }), on = Jun.plan(it, o);
  ok('わざと壊す: 近い順だけだと 行ったり来たりする(見つけられる)', off.problems.backAndForth > 0, `${names(off)}(${off.problems.backAndForth}回)`);
  ok('決まりを入れると 往復0回', on.problems.backAndForth === 0, names(on)); }
console.log('— ふつうの1日');
{ const [it, o] = M('futsuu'), before = JSON.stringify(it), r = Jun.plan(it, o);
  console.log('    ' + r.steps.map(s => `${Jun.toHM(s.start)} ${s.it.name}`).join(' / ') + ` / 帰宅 ${Jun.toHM(r.back)}・乗り物${r.rides}回`);
  ok('元の並びは変えない(案を返すだけ)', JSON.stringify(it) === before);
  ok('8件そろっている', new Set(r.items.map(x => x.id)).size === 8);
  ok('済みは1番目のまま・計算に入らない', r.items[0].id === 'a1' && !r.steps.some(s => s.id === 'a1'));
  const itz = r.steps.find(s => s.id === 'a6'); ok('時刻の決まった予定は 16:00 のまま', itz.start === 960);
  ok('時刻の決まった予定に遅れない', r.late === 0);
  const L = r.steps.find(s => s.it.kind === 'lunch'); ok('ランチは 11:00〜14:30 の中', L.start >= 660 && L.end <= 870, Jun.toHM(L.start));
  ok('カフェはランチの後・往復なし', !r.problems.cafeFirst && !r.problems.backAndForth);
  ok('番号の表示は元の番号', r.from.length === 7 && !r.from.includes(1), r.from.join('→'));
  for (let i = 0; i < 40; i++) { const mix = it.map(x => [Math.sin(i * 7.3 + x.id.charCodeAt(1) * 3.1), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); const q = Jun.look(mix, o), t = q.steps.findIndex(s => s.id === 'a6');
    if (q.steps[t].start !== 960 || q.steps.slice(0, t).some(s => s.start > 960)) { ok('手で並べ替えても 16:00 の位置から動かない', false, i); break; } if (i === 39) ok('手で40通りに並べ替えても 16:00 の位置から動かない', true); }
  const t = Jun.plan(it, { ...o, conds: C('今日は電車中心で、15時までに帰りたい。ランチは1時間') });
  ok('15時までに収まらない → 外す店を言える', !t.fits && t.drop.length > 0, `帰宅 ${Jun.toHM(t.back)}・外す ${t.drop.length}件で ${t.dropBack && Jun.toHM(t.dropBack)}`);
  const t2 = Jun.plan(it.map(x => t.drop.includes(x.id) ? { ...x, status: 'skip' } : x), { ...o, conds: C('15時までに帰りたい。電車中心') }); ok('外すと本当に収まる', t2.back <= 900, Jun.toHM(t2.back));
  const less = Jun.plan(it, { ...o, conds: C('歩きたくない') }), more = Jun.plan(it, { ...o, conds: C('1万歩歩きたい') });
  ok('歩きたくない → 歩きの区間は長くても8分', less.steps.every(s => !s.leg || s.leg.mode !== 'walk' || s.leg.walk <= 8));
  ok('歩き中心 → 乗り物が増えない', more.rides <= r.rides, `${r.rides}回 → ${more.rides}回`); }
{ const [it, o] = M('futsuu'), many = []; for (let i = 0; i < 14; i++) many.push({ ...it[2 + (i % 3) * 2], id: 'z' + i, lat: 35.6 + (i * 37 % 11) / 200, lng: 139.62 + (i * 53 % 13) / 180, time: '', noPlace: false });
  const t = Date.now(), r = Jun.plan(many, o), ms = Date.now() - t; ok('14件でも すぐ終わる(2秒まで)', ms < 2000 && r.items.length === 14, ms + 'ms');
  ok('0件でも止まらない', Jun.plan([], o).items.length === 0); ok('現在地なしでも止まらない', Jun.plan(it, { ...o, me: null, home: null }).back === null); }

console.log('— 聞き取り');
const K = (t, f) => { const r = Kiku.kiku(t, '2026-12-25', 630); ok(t, f(r), r.conds.map(c => c.label).concat(r.events.map(e => `${e.day.slice(5)} ${e.time || '時刻なし'} ${e.name}`)).join(' / ') || (r.rec ? 'おすすめ' : '')); };
Kiku.setToday('2026-12-25');
K('明日の11時半、エア東京', r => r.events[0].day === '2026-12-26' && r.events[0].time === '11:30' && r.events[0].name === 'エア東京' && !r.conds.length);
K('今日は電車中心で、15時までに帰りたい。ランチは1時間', r => r.conds.length === 3 && !r.events.length);
K('今日は電車中心で15時までに帰りたいランチは1時間', r => r.conds.length === 3 && !r.events.length);
K('3時までに帰りたい', r => r.conds[0].min === 900);
K('今日は1万歩歩きたい', r => r.conds[0].v === 'more' && !r.events.length);
K('16時にイッツコムが来る', r => r.events[0].time === '16:00' && r.events[0].name === 'イッツコムが来る' && r.events[0].noPlace);
K('13時からカフェ1時間', r => !r.conds.length && r.events[0].end === '14:00');
K('カフェを足して15時までに帰りたい', r => r.conds.length === 1 && r.events[0].name === 'カフェ');
K('日本橋で打ち合わせ 15時', r => r.events[0].place === '日本橋' && r.events[0].time === '15:00');
for (const t of ['えーと', '早めに帰りたい', 'いい感じにして']) K(t, r => !r.conds.length && !r.events.length);
K('五島美術館に行きたい', r => r.events[0].name === '五島美術館');
console.log('— 言った日');
{ const V = '2026-12-28', k = t => Kiku.kiku(t, V, 600), c = k('明日は電車中心で'), e = k('明日の11時半、エア東京'), n = k('スタバに行きたい');
  ok('「明日」は見ている日でなく本当の今日から', e.events[0].day === '2026-12-26'); ok('日を言わない予定は見ている日', n.events[0].day === V);
  ok('「明日は電車中心で」→ 条件に明日が付き、予定は増えない', c.conds[0].day === '2026-12-26' && !c.events.length); ok('日を言わない条件は日なし(見ている日)', k('電車中心で').conds[0].day === null); }
console.log('— 日ごとの見本');
for (const t of ['2026-12-21', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']) { const h = Mihon.hibi(t), ds = Object.keys(h).sort(), dow = ds.map(d => new Date(d + 'T00:00:00Z').getUTCDay()), all = Object.values(h).flat();
  ok(`${t}: 昨日・明日・あさって・土・日の5日で中身がちがう`, ds.length === 5 && dow.slice(3).includes(6) && dow.slice(3).includes(0) && new Set(all.map(x => x.name)).size === all.length && new Set(all.map(x => x.id)).size === all.length, ds.map(d => d.slice(5)).join()); }
console.log('— 条件の文字の位置');
for (const [t, want] of [['今日は電車中心で、15時までに帰りたい。ランチは1時間', ['電車中心', '15時までに帰りたい', 'ランチは1時間']], ['あんまり歩きたくない。３時までに帰りたい。カフェは三十分', ['あんまり歩きたくない', '３時までに帰りたい', 'カフェは三十分']], ['スタバも足して。一万歩歩きたい', ['一万歩歩きたい']]]) {
  const cs = Kiku.kiku(t, '2026-12-25', 630).conds, got = cs.map(c => t.slice(c.from, c.to));
  ok('元の文のその位置を切り出すと条件の言葉', JSON.stringify(got) === JSON.stringify(want), got.join(' | '));
  ok('点検も通る', cs.every(c => Kiku.posOk(t, c, 630)));
  for (const d of [1, -1]) ok(`わざと壊す: 位置を${d}つずらすと 点検が全部 NG になる`, cs.every(c => !Kiku.posOk(t, { ...c, from: Math.max(0, c.from + d), to: c.to + d }, 630)));
}
console.log('— 場所');
const L = [['mihon', Mihon.KOUHO]], me = Mihon.MIHON.futsuu.me;
ok('エア東京 → 1つに決まる', Kiku.rank('エア東京', L, me).one?.name === 'Aer TOKYO');
{ const r = Kiku.rank('スタバ', L, me); ok('スタバ → 決めずに候補を近い順に', !r.one && r.list.length >= 3 && r.list[0].d <= r.list[1].d, r.list.map(x => x.name).join(' / ')); }
ok('ない店 → 決めない', !Kiku.rank('まったく知らない店', L, me).one);
ok('住所の文字は名前とみなさない', !Kiku.nameSure({ name: '丸の内2-4-1', lat: 1, lng: 1 }));
console.log('— index.html の写し');
{ const src = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8'), a = src.indexOf('const MINE_RE ='), b = src.indexOf('let qaRec = null;');
  ok('qaParse は index.html と同じ', fs.readFileSync(path.join(__dirname, '../../nichijo/kiku.js'), 'utf8').includes(src.slice(a, b))); }
console.log(ng ? `\nNG ${ng}件` : '\nぜんぶ OK'); process.exit(ng ? 1 : 0);
