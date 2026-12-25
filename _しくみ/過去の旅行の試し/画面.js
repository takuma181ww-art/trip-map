// 終わった旅行を Chrome で本当に開いて見る(2026-12-25)。試す.py から動く。class や並べ方は見ない。字と、字のまとまりだけを見る
const C = require('../日常画面の試し/chrome.js'), fs = require('fs'), BASE = process.argv[2], M = JSON.parse(fs.readFileSync(process.argv[3])), J = JSON.stringify;
let ng = 0, n = 0; const ok = (t, c, x) => { n++; if (!c) ng++; console.log(`${c ? 'OK' : 'NG'}  ${t}${!c && x !== undefined ? '  … ' + (typeof x === 'string' ? x : J(x)).slice(0, 700) : ''}`); };
// 予定1つが画面に出しているはずの字
const deru = it => ({ name: it.name, toki: [it.time, it.type === 'move' ? it.end : ''].filter(Boolean), setsu: [it.memo, it.type === 'move' ? '' : it.note, ...(it.stations || []).map(s => s.name)].filter(Boolean) });
// ページの中で動く。予定ごとに「名前・時刻・説明が全部入ったいちばん小さいまとまり」を探す
function miru(E) {
  const N = s => String(s).replace(/[\s。→]/g, ''), toki = (s, t) => new RegExp('(?<!\\d)0?' + t.replace(/^0/, '') + '(?!\\d)').test(s);
  const els = [...document.body.querySelectorAll('*')].filter(e => !/^(SCRIPT|STYLE|SELECT|OPTION|OPTGROUP)$/.test(e.tagName) && e.innerText && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })).map(e => ({ e, r: e.innerText, t: N(e.innerText) }));
  const chiisai = c => c.filter(x => !c.some(y => y !== x && x.e.contains(y.e))).sort((a, b) => a.t.length - b.t.length), used = [], bad = [];
  for (const it of E) {
    const na = els.filter(x => x.t.includes(N(it.name)));
    const b = chiisai(na.filter(x => it.toki.every(t => toki(x.r, t)) && it.setsu.every(s => x.t.includes(N(s))))).find(x => !used.includes(x.e));
    if (b) { used.push(b.e); continue; }
    bad.push(!na.length ? `名前が出ない: ${it.name}` : `「${it.name}」に出ない字: ` + ([...it.toki.filter(t => !na.some(x => toki(x.r, t))), ...it.setsu.filter(s => !na.some(x => x.t.includes(N(s))))].join(' / ') || '(名前・時刻・説明が1つにまとまっていない)')); used.push(null);
  }
  const B = used.filter(Boolean);
  used.forEach((a, i) => { if (a && B.some(b => b !== a && a.contains(b))) bad.push(`「${E[i].name}」の時刻か説明が、自分のまとまりの中にない`); });
  let p = B[0]?.parentElement; while (p && !B.every(b => p.contains(b))) p = p.parentElement;
  const amari = B.length > 1 && p ? [...p.children].filter(k => k.checkVisibility() && /\d{1,2}:\d\d/.test(k.innerText || '') && !B.some(b => k.contains(b))) : [];
  amari.forEach(k => bad.push('データにない予定が出ている: ' + k.innerText.trim().replace(/\s+/g, ' ').slice(0, 60)));
  window.__matomari = used; return bad;
}
const MIRU = E => `(${miru})(${J(E)})`;
(async () => {
  const c = await C(BASE, 393, 852);
  // 合うまで待つ。合わなければ、名前を押して開く形(たたんだデザイン)かもしれないので、1つずつ押して見直す
  const awaseru = async E => {
    let b = ['まだ'], onaji = 0; for (let i = 0; i < 40 && b.length && onaji < 8; i++) { const mae = J(b); try { b = await c.ev(MIRU(E)); } catch (e) { b = [String(e.message)]; } onaji = J(b) === mae && b.every(x => x.startsWith('「')) ? onaji + 1 : 0; /* 名前は全部出たのに字が足りないまま動かない = 待っても同じ */ if (b.length) await c.sleep(200); }
    if (!b.length || !b.every(x => x.startsWith('「'))) return b;
    const nokori = []; await c.ev('window.__ko = []; 0'); for (const it of E) { let x = await c.ev(MIRU([it])); if (x.length) { await c.ev(`(() => { const e = [...document.body.querySelectorAll('*')].filter(e => (e.innerText || '').includes(${J(it.name)}) && e.checkVisibility()).pop(); e && e.click(); })()`); await c.sleep(100); x = await c.ev(MIRU([it])); } nokori.push(...x); await c.ev('__ko.push(__matomari[0]); 0'); }
    await c.ev('window.__matomari = __ko; 0');
    return nokori.length ? nokori : b.filter(x => x.includes('自分のまとまり') || x.includes('まとまっていない'));
  };
  // 切りかえ: 選ぶ欄でも、ボタンでも、リンクでもよい。字で探して押す
  const kirikae = (go, ji) => c.ev(`(() => { const ji = ${J(ji)}, hit = e => ji.some(j => (e.textContent || '').replace(/\\s/g, '').includes(j.replace(/\\s/g, '')));
    const o = [...document.querySelectorAll('option')].find(e => hit(e) && !e.disabled && e.closest('select')?.checkVisibility()); const b = [...document.querySelectorAll('a, button, [role=button], [role=tab], summary')].filter(e => hit(e) && e.checkVisibility())[0];
    if (${go}) { if (o) { const s = o.closest('select'); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } else b?.click(); } return !!(o || b); })()`);
  const hi = (d, i) => [`${i + 1}日目`, d.date.slice(5).split('-').map(Number).join('/')];
  try {
    ok('終わった旅行が1つ以上ある', Object.keys(M).length > 0);
    for (const [id, t] of Object.entries(M)) {
      await c.nav('index.html?mode=privacy'); await c.ev('localStorage.clear(); sessionStorage.clear(); 0'); await c.nav('index.html?mode=trip');
      let aru = false; for (let i = 0; i < 40 && !(aru = await kirikae(false, [t.name]).catch(() => false)); i++) await c.sleep(200);
      ok(`旅行タブの切りかえに「${t.name}」が出る`, aru); if (!aru) continue;
      await kirikae(true, [t.name]); await c.sleep(1200);
      for (const [i, d] of t.days.entries()) {
        let k = false; for (let j = 0; j < 40 && !(k = await kirikae(false, hi(d, i)).catch(() => false)); j++) await c.sleep(200);
        ok(`${t.name} ${i + 1}日目へ切りかえられる`, k); if (!k) continue;
        await kirikae(true, hi(d, i)); await c.sleep(500); const b = await awaseru(d.items.map(deru)); ok(`${t.name} ${i + 1}日目: ${d.items.length}件の名前・時刻・説明が合う`, !b.length, b);
      }
      // 印: 前の版で、行けた・行けなかった・印なし を順に付ける(前の版は変わらないので、ここだけ決まったボタンを押す)
      const YOMU = `localStorage.getItem('trip-visits')`, basho = t.days.map(d => d.items.map((it, i) => ({ it, i })).filter(x => x.it.type !== 'move' && x.it.lat != null)); let s = 0; const shirushi = {};
      for (const [i, d] of t.days.entries()) {
        await c.nav(`mae.html?trip=${encodeURIComponent(id)}&day=day${i + 1}`); await c.until(`document.querySelectorAll('#cards .card').length >= ${d.items.length}`);
        for (const x of basho[i]) { const v = ['done', 'skip', ''][s++ % 3]; shirushi[d.date + '|' + x.it.name] = v; if (v) await c.ev(`document.querySelector('[data-visit="${x.i}:${v}"]')?.click()`); }
      }
      const mae = await c.ev(YOMU), kazu = Object.values(shirushi).filter(Boolean).length; ok(`前の版で印が ${kazu} 件付いた`, Object.keys(JSON.parse(mae || '{}')).length === kazu, mae);
      for (const [i, d] of t.days.entries()) {
        await c.nav(`index.html?trip=${encodeURIComponent(id)}&day=day${i + 1}`); await awaseru(d.items.map(deru)); await c.sleep(300);
        // 「行けた」「行けなかった」のボタンの色が、印のある予定とない予定で違うか。色の決め方(どの色か)は見ない
        const iro = await c.ev(`(() => { const S = e => { const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.borderColor, e.getAttribute('aria-pressed')].join(); }; return ${J(basho[i].map(x => x.i))}.map(k => { const m = __matomari[k], f = r => { const e = m && [...m.querySelectorAll('button, a, [role=button]')].find(b => r.test(b.textContent.trim())); return e ? S(e) : null; }; return { done: f(/行けた$/), skip: f(/行けなかった$/) }; }); })()`);
        const v = basho[i].map(x => shirushi[d.date + '|' + x.it.name]), warui = [];
        for (const k of ['done', 'skip']) { const tsuku = iro.filter((_, j) => v[j] === k).map(x => x[k]), nai = iro.filter((_, j) => v[j] !== k).map(x => x[k]); if ([...tsuku, ...nai].includes(null)) warui.push(k + ' のボタンがない予定がある'); else if (tsuku.some(x => nai.includes(x))) warui.push(k + ' の印が見えない'); }
        ok(`前の版の印が今の版で出る: ${i + 1}日目(行けた ${v.filter(x => x === 'done').length}・行けなかった ${v.filter(x => x === 'skip').length}・なし ${v.filter(x => !x).length})`, !warui.length, warui);
      }
      // 数の帯(行けた 10・…)を押すと出る一覧に、行けた時刻も出る(カードの中には前の版でも時刻を出していない)
      const M2 = JSON.parse(mae || '{}'), kz = k => Object.values(shirushi).filter(v => v === k).length, obi = await c.ev(`(() => { const e = [...document.body.querySelectorAll('*')].filter(e => { const s = (e.innerText || '').replace(/\\s/g, ''); return e.checkVisibility() && s.includes('行けた${kz('done')}') && s.includes('行けなかった${kz('skip')}'); }).pop(); e?.click(); return !!e; })()`);
      ok(`印の数の帯が合う(行けた ${kz('done')}・行けなかった ${kz('skip')})`, obi); await c.sleep(400);
      const nai = await c.ev(`${J(Object.entries(M2).filter(([, v]) => v.s === 'done').map(([k, v]) => [k.slice(11), v.t]))}.filter(([a, t]) => ![...document.body.querySelectorAll('*')].some(e => { const s = e.innerText || ''; return s.includes(a) && s.includes(t) && s.length < a.length + 20 && e.checkVisibility(); })).map(x => x.join(' '))`);
      ok('一覧に、行けた所の名前と時刻が全部出る', !nai.length, nai);
      ok('今の版で開いても、端末の印の記録は1文字も変わらない', await c.ev(YOMU) === mae);
    }
    ok('ページのエラーが0件', !c.errs.length, c.errs);
  } finally { await c.close(); }
  console.log(`${ng ? 'NG あり' : '全部 OK'}: 画面 ${n - ng}/${n}`); setTimeout(() => process.exit(ng ? 1 : 0), 700);
})().catch(e => { console.log('NG  ' + e.stack); process.exit(1); });
