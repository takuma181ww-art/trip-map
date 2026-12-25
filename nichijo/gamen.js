// 日常の新しい画面(2026-12-25・本命の枝)。3つの見せ方・縦の予定・条件ラベル・お任せ順・候補と［違う］・声
// 本体(index.html)の items・cardHtml・setVisit・gapi などをそのまま使い、カードを縦の行に包むだけ。だから今までの機能は行を開くと全部ある。
// 読めない・動かない時は NJ.on が false のままで、今までの横カードの画面が出る(設定の「今までの画面に戻す」でも同じ)。
// この画面だけの記録は daily-view の1つ(条件・移動・滞在・見せ方・家・日ごとに外したカレンダー)。daily-plans・stock-marks・カレンダーの形は変えない
window.NJ = (function () {
  'use strict';
  const { Jun, Kiku } = window, KEY = 'daily-view';
  const NJ = { on: false };
  if (!Jun || !Kiku) { NJ.moved = NJ.start = NJ.stop = NJ.after = NJ.redraw = NJ.tabs = NJ.cands = NJ.stockTop = () => {}; return NJ; }
  const mem = { get: k => { try { return JSON.parse(localStorage.getItem('nichijo-' + k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('nichijo-' + k, JSON.stringify(v)); } catch (e) {} } };
  const loadV = () => { let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} v = v && typeof v === 'object' ? v : {}; return { mode: 'both', home: null, old: false, ...v, days: v.days || {}, items: v.items || {} }; };
  let V = loadV();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(V)); } catch (e) {} };
  const day = () => data.date;
  const B = (d = day()) => { const b = V.days[d] = V.days[d] || {}; b.conds = b.conds || []; b.used = b.used || []; b.picks = b.picks || {}; return b; };
  const X = id => V.items[id] || (V.items[id] = {});
  const C = {};                         // 選んでいる途中の候補 { id: [場所] }(開いている間だけ)
  let open = '', openMv = '', swiped = '', said = null, pre = null, preR = null, layer = null, lastFit = '', focusId = '', top0 = 0, askPins = null, seq = 0;
  const sid = it => String(it.id), byId = id => items.find(x => sid(x) === String(id));
  const today = () => todayStr(), isToday = () => day() === today(), past = () => day() < today();
  const diff = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
  const rel = d => { const n = diff(d); return { 0: '今日', 1: '明日', 2: 'あさって', '-1': '昨日', '-2': 'おととい' }[n] || (n > 0 ? n + '日後' : -n + '日前'); };
  const dayName = d => `${+d.slice(5, 7)}/${+d.slice(8)}(${weekdayOf(d)})`;
  const nm = (d = day()) => Math.abs(diff(d)) <= 2 ? rel(d) : dayName(d);
  const LEAVE = 600;                    // 今日以外は、朝10時に家を出る前提
  const now = () => isToday() ? nowMin() : LEAVE;
  const pt = () => me ? { lat: me[0], lng: me[1] } : null;
  const here = () => (isToday() ? pt() : null) || V.home || null;
  const fromMe = () => isToday() && me ? 'ここから' : '家から';
  const near = () => here() || pt() || (map ? { lat: map.getCenter().lat, lng: map.getCenter().lng } : { lat: 35.68, lng: 139.76 });
  const km = d => d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)}m` : `${(d / 1000).toFixed(d < 9950 ? 1 : 0)}km`;
  const korea = p => p.lat > 33 && p.lat < 38.7 && p.lng > 124.5 && p.lng < 129.4;
  // 時刻が決まっている = 時刻があり、「◯◯のあと」の仮の時刻でない
  const fixed = it => !!it.time && !timeLabel(it);
  const endFix = it => { const e = it.gcal ? it.end : (it.end || V.items[sid(it)]?.end); return e && e > it.time ? e : ''; };
  const ji = it => { const x = V.items[sid(it)] || {}, f = fixed(it); return { id: sid(it), name: it.name, kind: x.kind || Kiku.kindOf(`${it.name} ${it.memo || ''}`), lat: it.lat ?? null, lng: it.lng ?? null, time: f ? it.time : '', end: f ? endFix(it) : '', status: visitOf(it)?.s || (pastDue(it) ? 'past' : ''), stay: x.stay || 0 }; };
  const opt = x => ({ now: now(), me: here(), home: V.home, conds: B().conds, picks: B().picks, ...x });
  // ---- 個人・ファミリーの切りかえ(2026-12-25) ----
  // items は全部のまま。外した予定は、見せる所と計算する所だけで抜く(番号・消す・並び替えがずれないように)。
  // 覚えるのは日ごとの off(外した方の名前)だけ。無ければ両方オン。端末だけの予定と、ほかのカレンダーはいつも出す
  const KIRI = ['個人', 'ファミリー'], offCal = () => { const o = V.days[day()]?.off; return NJ.on && KIRI.includes(o) ? o : ''; };
  const hid = it => !!it && !!it.gcal && !!offCal() && it.cal === offCal();
  const vis = () => items.filter(x => !hid(x)), gone = () => items.filter(hid);
  let seenL = [];                       // 外している間の、画面に出す順
  const seen = () => gone().length ? seenL.filter(x => items.includes(x) && !hid(x)) : items;
  NJ.hidden = hid; NJ.line = () => gone().length ? seen() : null;
  // 見えている物の新しい順 seq に、外した予定を編みこんで全部の列に戻す。外した予定は、元の順ですぐ前にいた予定のあとへ
  function mazeru(seq, moved) {
    const out = seq.slice();
    items.forEach((h, k) => { if (!hid(h)) return; let p = k - 1; while (p >= 0 && (items[p] === moved || (fixed(items[p]) && !fixed(h)))) p--; out.splice(p < 0 ? 0 : out.indexOf(items[p]) + 1, 0, h); });
    return out;
  }
  // it を to の前へ(to がなければ最後へ)動かした、全部の列
  function dropBefore(it, to) { const s = seen().filter(z => z !== it); s.splice(to ? s.indexOf(to) : s.length, 0, it); return mazeru(s, it); }
  NJ.dropAt = (from, to) => { if (!gone().length) return false; const it = items[from]; if (it) setOrder(dropBefore(it, to >= 0 ? items[to] : null)); return true; };
  // 選んでいる予定・開いている行が外れたら、見えている予定へ移す
  function tidy() {
    if (hid(items[active])) { const k = items.findIndex((x, i) => i > active && !hid(x)); active = k >= 0 ? k : items.findLastIndex(x => !hid(x)); }
    if (hid(byId(open))) open = ''; if (hid(byId(focusId))) focusId = ''; if (hid(byId(swiped))) swiped = ''; if (askPins && hid(byId(askPins.id))) askPins = null;
  }
  function setOff(c) { const b = B(); if (c) b.off = c; else delete b.off; save(); if (!NJ.on) return; tidy(); sized(() => NJ.redraw()); drawMap(true); drawNext(); }
  // 押した方が外れていれば戻す。出ていれば外す。最後の1つなら、もう片方に切りかわる(両方は外れない)
  function kiri(c) { setOff(offCal() === c ? '' : c); }
  // カレンダーに予定を足した時は、そのカレンダーを出す
  NJ.added = (d, calId) => { const c = gcalCals.find(x => x.id === calId)?.label, b = V.days[d]; if (b && b.off && b.off === c) { delete b.off; save(); } };
  NJ.show = it => { if (hid(it)) setOff(''); };
  // 外した予定の時刻と、組んだ順(移動も入れる)が重なる時刻
  const butsukaru = steps => gone().filter(h => fixed(h) && !visitOf(h)).filter(h => { const a = toMin(h.time), z = endFix(h) ? toMin(endFix(h)) : a + 30; return !(isToday() && z <= now()) && steps.some(s => s.start - (s.wait ? 0 : s.leg && !s.leg.far ? s.leg.mins : 0) < z && s.end > a); }).map(h => h.time);
  const offNote = steps => { const g = gone(); if (!g.length) return ''; const t = butsukaru(steps || []); return `<span>${offCal()}の予定${g.length}件を外しています</span>${t.length ? ` <b>${t.join('・')} の予定と重なりそう</b>` : ''}`; };
  NJ.offNote = () => gone().length ? `<p class="nj-offp">${offNote(past() ? [] : lookNow().steps)}</p>` : '';
  function drawKiri(steps) {
    const k = $('#njKiri'); if (!k) return; const n = c => items.filter(x => x.gcal && x.cal === c).length;
    k.hidden = !items.some(x => x.gcal && KIRI.includes(x.cal)) && !gcalCals.some(c => KIRI.includes(c.label));
    k.querySelectorAll('button').forEach(b => { const c = b.dataset.c, o = offCal() !== c; b.setAttribute('aria-pressed', o); b.innerHTML = `<i aria-hidden="true">${o ? '✓' : ''}</i>${c} <small>${n(c)}</small>`; b.setAttribute('aria-label', `${c}の予定 ${n(c)}件。${o ? '出しています' : '外しています'}`); });
    $('#njOff').innerHTML = offNote(steps); $('#njOff').hidden = !gone().length;
  }
  const lookNow = () => Jun.look(vis().map(ji), opt({ conds: B().used }));
  // 時刻の決まった予定を、その時刻の位置にはさむ(時刻もカレンダーも変えない。画面の順だけ)
  function settle() {
    const all = vis(); seenL = all;
    if (past() || !all.length) return;
    const cur = items[active], by = new Map(all.map(x => [sid(x), x])), out = lookNow().items.map(x => by.get(x.id));
    if (out.length !== all.length || out.some(x => !x)) return;
    seenL = out;
    if (all.length !== items.length || out.every((x, i) => x === items[i])) return;   // 外している間は items の順を変えない(戻した時に元の順になるように)
    items.splice(0, items.length, ...out);
    if (cur) active = items.indexOf(cur);
  }
  // 出す順: これから → 始まりを過ぎた(行けた?) → 保留 → 行けた(12/19 の決まりのまま)
  NJ.order = () => {
    top0 = $('#cards').scrollTop; settle();
    const L0 = seen(), i = L0.map(x => items.indexOf(x)), s = k => visitOf(items[k])?.s || '', due = k => !s(k) && pastDue(items[k]);
    items.forEach(x => { delete x.no; }); L0.forEach((x, k) => { x.no = k + 1; });   // 番号は、出している予定だけで 1 から
    return [...i.filter(k => !s(k) && !due(k)), ...i.filter(due), ...i.filter(k => s(k) === 'skip'), ...i.filter(k => s(k) && s(k) !== 'skip')];
  };

  // ---- 一覧(本体のカードを行に包む) ----
  const candHtml = id => {
    const l = C[id]; if (!l) return '';
    if (l === 'finding') return '<div class="nj-auto"><span>場所をさがしています…</span></div>';
    return `<div class="nj-cands"><p>${l.length ? '場所はどれですか?' : '場所が見つかりませんでした。別の言い方でさがせます'}</p>` + l.map((c, i) => `<button type="button" class="nj-cand" data-n="pick" data-id="${esc(id)}" data-i="${i}"><i>${'ABCDEF'[i]}</i><span>${esc(c.name)}<small>${esc([c.lat != null ? '約' + km(Jun.meters(near(), c)) : '位置なし', c.src === 'stock' ? 'まだ行けてない店' : '', c.addr].filter(Boolean).join('・'))}</small></span></button>`).join('') +
      `<form class="nj-find" data-find="${esc(id)}"><input aria-label="場所の名前" placeholder="別の名前でさがす"><button>さがす</button></form><div class="nj-go" style="margin-top:6px"><button type="button" data-n="nocand" data-id="${esc(id)}">場所なしにする</button></div></div>`;
  };
  const autoHtml = it => X(sid(it)).auto && it.lat != null && !C[sid(it)] ? `<div class="nj-auto"><span>${esc(it.name)}にしました${it.addr ? `(${esc(it.addr)})` : ''}</span><button type="button" data-n="wrong" data-id="${esc(sid(it))}">違う</button></div>` : '';
  NJ.after = () => {
    if (!NJ.on) return;
    const box = $('#cards');
    if (items.length && !vis().length) box.innerHTML = '<div class="nj-none">出している予定はありません。上のボタンで外した予定を戻せます。</div>';
    if (!items.length) box.innerHTML = `<div class="nj-none">${esc(nm())}の予定はまだありません。下の「話して入れる」か「自分で入力」、またはストックから入れてください。</div>`;
    box.querySelectorAll('.card[data-i]').forEach(c => {
      const it = items[+c.dataset.i], id = sid(it), v = visitOf(it)?.s || '', body = document.createElement('div'), row = document.createElement('div'), leg = document.createElement('div');
      body.className = 'nj-more'; body.append(...c.childNodes); const nm = body.querySelector('.name'); if (nm) [...nm.childNodes].forEach(t => { if (t.nodeType === 3) t.remove(); });   // 名前は上の行にあるので字だけ消す。個人⇔ファミリー・種類の札は残す
      const tools = document.createElement('div'); tools.className = 'nj-go nj-tools';
      tools.innerHTML = (!v && !(fixed(it) && endFix(it)) ? `<button type="button" data-n="stay" data-v="-15" data-id="${esc(id)}" aria-label="滞在を15分へらす">滞在 −15</button><button type="button" data-n="stay" data-v="15" data-id="${esc(id)}" aria-label="滞在を15分ふやす">＋15</button>` : '') +
        (it.gcal && it.canWrite ? `<button type="button" data-n="edit" data-id="${esc(id)}">名前・時刻・色を直す</button>` : '') +
        (it.noPlace ? '' : `<button type="button" data-n="wrong" data-id="${esc(id)}">場所を${it.lat != null ? '変える' : '決める'}</button>`) + `<button type="button" data-n="big" data-id="${esc(id)}">⤢ 大きな1日の予定</button>`;
      body.append(tools);
      row.className = 'nj-row ' + v;
      row.innerHTML = `${canSwipeDel(it) ? `<button type="button" class="nj-del" data-n="del" data-id="${esc(id)}" tabindex="-1">消す</button>` : ''}<div class="nj-face"><span class="nj-no">${it.no ?? +c.dataset.i + 1}</span><button type="button" class="nj-mid" data-n="open" data-id="${esc(id)}" aria-expanded="${open === id}"><b>${esc(it.name)}</b><span></span></button>${!v && !fixed(it) ? `<span class="nj-grip" data-drag="1" role="button" aria-label="並び替え">≡</span>` : '<span class="nj-grip" aria-hidden="true"></span>'}</div>`;
      if (swiped === id) row.querySelector('.nj-face').style.transform = 'translateX(-92px)';
      leg.className = 'nj-leg'; leg.dataset.leg = id;
      c.classList.toggle('nj-open', open === id); c.classList.remove('more'); c.dataset.id = id;
      const mid = document.createElement('div'); mid.className = 'nj-place'; mid.innerHTML = autoHtml(it) + candHtml(id);
      c.append(row, mid, body); c.before(leg);
    });
    box.insertAdjacentHTML('afterbegin', '<div class="nj-lead" id="njLead"></div>');
    box.insertAdjacentHTML('beforeend', '<div class="nj-leg" id="njHome"></div><button type="button" id="njStock" data-n="stock"></button><button type="button" class="nj-big" data-n="big">⤢ 大きな画面で1日の予定を組む</button>');
    paint(); drawMap(); drawNext(); box.scrollTop = top0;
  };
  function mvHtml(L, from, to) {
    if (!L) return '';
    if (L.far) return '<div class="nj-mv">遠いので移動の目安は出しません</div>';
    const b = (m, t) => `<button type="button" data-n="mode" data-k="${esc(L.key)}" data-m="${m}" aria-pressed="${L.mode === m}">${t}</button>`, G = 'https://www.google.com/maps/dir/?api=1&travelmode=';
    const link = (m, t) => `<a href="${G}${m}${from ? `&origin=${from.lat},${from.lng}` : ''}&destination=${to.lat},${to.lng}" target="_blank" rel="noopener">${t}</a>`;
    return `<div class="nj-mv">${b('walk', `🚶約${L.walk}分`)}${L.walk > 5 || L.mode === 'train' ? b('train', `🚃約${L.train}分`) : ''}${L.mode === 'taxi' ? b('taxi', `🚕約${L.car}分`) : ''}<button type="button" class="etc" data-n="mv" data-k="${esc(L.key)}" aria-label="移動のくわしく" aria-expanded="${openMv === L.key}">${openMv === L.key ? '▴' : '▾'}</button></div>` +
      (openMv === L.key ? `<div class="nj-mvmore"><div class="nj-go"><button type="button" data-n="mode" data-k="${esc(L.key)}" data-m="taxi">🚕 車・タクシー 約${L.car}分</button>${link('transit', '電車の経路')}${link('walking', '徒歩の経路')}${link('driving', '車の経路')}</div><p>時間は直線距離からの目安です</p></div>` : '');
  }
  // 時刻・距離・移動だけを書き直す(カードは作り直さない = 候補さがしも時刻表の読みこみも起きない)
  function paint() {
    const D = past() ? { steps: [] } : lookNow(), by = new Map(D.steps.map(s => [s.id, s])), box = $('#cards'); let at = here();
    $('#njLead').textContent = past() ? '過ぎた日です' : !isToday() && vis().length ? `朝10時に${V.home ? '家を' : ''}出る前提の目安です` : '';
    drawKiri(D.steps);
    seen().forEach(it => {
      const id = sid(it), st = by.get(id), c = box.querySelector(`.card[data-id="${CSS.escape(id)}"]`), leg = box.querySelector(`[data-leg="${CSS.escape(id)}"]`); if (!c) return;
      leg.innerHTML = '';
      if (st && it.lat != null) { leg.innerHTML = mvHtml(st.leg, at, it); at = it; }
      const v = visitOf(it), due = pastDue(it), t = v?.s === 'done' ? '行けた' : v ? '保留' : fixed(it) ? `📌 ${it.time}${endFix(it) ? '〜' + endFix(it) : ''}` : st ? `約${Jun.toHM(st.start)}` : '時刻なし';
      const bits = [t, due ? '行けた?' : '', it.gcal ? it.cal : '', st && !(fixed(it) && endFix(it)) ? `滞在${st.end - st.start}分` : '', it.lat != null ? here() && !past() ? fromMe() + km(Jun.meters(here(), it)) : '' : it.noPlace || X(id).noPlace ? '' : '位置なし'];
      const late = st && st.late && toMin(it.time) > now() ? ` <span class="late">約${st.late}分おくれそう</span>` : '', ask = it.gcal && asksPlace(it) ? ' <span class="ask">場所は?</span>' : '';
      c.querySelector('.nj-mid span').innerHTML = esc(bits.filter(Boolean).join('・')) + late + ask;
    });
    $('#njHome').innerHTML = D.home && at !== here() ? mvHtml(D.home, at, V.home) + `<div class="nj-none" style="padding:2px 16px 10px">🏠 帰宅の見込み ${D.back == null ? '—' : '約' + Jun.toHM(D.back)}</div>` : '';
    $('#njStock').hidden = !stock.length; $('#njStock').textContent = `まだ行けてない ${stock.filter(e => !stockDone(e)).length}件 ›`;
  }
  NJ.redraw = () => { if (NJ.on) { tidy(); refreshVisits(); if (pre) replan(); } };
  NJ.active = (i, scroll) => {
    if (!items[i] || hid(items[i])) return; focusId = sid(items[i]); drawNext();
    if (scroll) $(`#cards .card[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  // ---- 地図 ----
  const live = () => seen().filter(x => !visitOf(x) && !pastDue(x));
  function drawMap(fit) {
    if (!map) return;
    if (!layer) layer = L.layerGroup().addTo(map);
    layer.clearLayers(); markers = {};
    const pts = [], h = here(), line = [];
    if (h && !past()) line.push(h);
    if (V.home && !isToday() && !past()) L.marker([V.home.lat, V.home.lng], { icon: L.divIcon({ className: '', html: '<div class="pin nj-homepin">家</div>', iconSize: [28, 28], iconAnchor: [14, 14] }), keyboard: false }).addTo(layer);
    const L2 = live();
    seen().forEach(it => {
      const i = items.indexOf(it); if (it.lat == null) return; const s = visitOf(it)?.s || ''; pts.push(it); if (past() || L2.includes(it)) line.push(it);
      const m = markers[i] = L.marker([it.lat, it.lng], { icon: L.divIcon({ className: '', html: `<div class="pin ${s}${i === active ? ' on' : ''}">${it.no}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }), title: `${it.no} ${it.name}`, zIndexOffset: 500 - i, keyboard: true }).addTo(layer);
      m.on('click', () => { setActive(i, { fly: false }); focusId = sid(it); if (V.mode === 'both') setMode('map'); else drawNext(); });
    });
    if (line.length > 1) L.polyline(line.map(p => [p.lat, p.lng]), { color: '#c94a06', weight: 4, opacity: .75, interactive: false }).addTo(layer);
    // A・B・C は候補を選ぶ時だけ
    const own = vis().find(x => Array.isArray(C[sid(x)]) && C[sid(x)].length), a = own ? { l: C[sid(own)], f: k => choose(sid(own), k) } : askPins && open === askPins.id ? { l: askPins.list, f: k => setEventPlace(items.findIndex(x => sid(x) === askPins.id), askPins.list[k]) } : null;
    (a ? a.l.slice(0, 6) : []).forEach((c, k) => { if (c.lat == null) return; pts.push(c); L.marker([c.lat, c.lng], { icon: L.divIcon({ className: '', html: `<div class="pin nj-abc">${'ABCDEF'[k]}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }), zIndexOffset: 900 }).addTo(layer).on('click', () => a.f(k)); });
    const base = h || pts[0], nr = pts.filter(p => Jun.meters(base, p) < Jun.FAR_M), key = nr.map(p => p.lat + ',' + p.lng).sort().join() + V.mode + !!h;
    if (nr.length && (fit || key !== lastFit)) { lastFit = key; map.fitBounds(L.latLngBounds((h && !past() ? [h, ...nr] : nr).map(p => [p.lat, p.lng])), { paddingTopLeft: [30, 30], paddingBottomRight: V.mode === 'map' ? [30, 190] : [30, 30], maxZoom: 16, animate: false }); }
  }
  NJ.fit = () => { lastFit = ''; sized(() => {}); drawMap(true); };
  NJ.cands = (i, list) => { if (NJ.on && items[i]) { if (list.length && open === sid(items[i])) { askPins = { id: open, list }; drawMap(); } } };
  function drawNext() {
    const el = $('#njNext'); if (!el) return;
    const f0 = byId(focusId), it = f0 && !hid(f0) ? f0 : live()[0], st = it && !past() && lookNow().steps.find(s => s.id === sid(it)), i = items.indexOf(it);
    el.innerHTML = !it ? `<b>${!vis().length && items.length ? '出している予定はありません' : `${esc(nm())}の予定は${items.length ? '終わりました' : 'まだありません'}`}</b>` : `<p>${focusId && focusId !== (live()[0] && sid(live()[0])) ? it.no + '番目' : isToday() ? '次は' : esc(nm()) + 'の最初'}</p><b>${esc(it.name)}</b><p>${[fixed(it) ? it.time + ' から' : st ? '約' + Jun.toHM(st.start) : '', it.lat != null && here() && !past() ? fromMe() + km(Jun.meters(here(), it)) : '', it.addr].filter(Boolean).map(esc).join('・')}</p><div class="nj-go">${it.noPlace ? '' : `<a href="${esc(googleUrl(it))}" target="_blank" rel="noopener">Google マップで開く</a>${it.lat != null && korea(it) ? `<button type="button" data-n="naver" data-i="${i}">NAVER</button>` : ''}<a href="${esc(dirUrl(it, 'driving'))}" target="_blank" rel="noopener">🚗 経路</a><a href="${esc(dirUrl(it, 'transit'))}" target="_blank" rel="noopener">🚇 電車</a>`}<button type="button" data-n="show" data-id="${esc(sid(it))}">くわしく</button></div>`;
    el.insertAdjacentHTML('beforeend', NJ.offNote());   // 「地図だけ」の時も、外している事を見せる
  }
  function sized(f) { f(); if (map) map.invalidateSize({ animate: false }); }
  function setMode(m) { V.mode = m; save(); drawMode(); sized(() => {}); drawMap(true); drawNext(); }
  function drawMode() { document.body.dataset.nj = V.mode; document.querySelectorAll('#njModes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === V.mode)); }

  // ---- 下のパネル ----
  const on = () => B().conds.filter(c => !c.off);
  function drawPanel(news) {
    const conds = B().conds; $('#njLabels').hidden = !conds.length; let i = 0;
    $('#njLabels').innerHTML = conds.map((c, k) => { const nw = news && news.includes(c); return `<button type="button" class="nj-label${c.off ? ' off' : ''}${nw ? ' drop' : ''}" ${nw ? `style="--i:${i++}"` : ''} data-c="${k}" aria-pressed="${!c.off}">${esc(c.label)}</button>`; }).join('');
    const b = $('#njBubble'); b.hidden = !said;
    if (said) { let p = 0, h = ''; for (const c of said.spans) { h += esc(said.text.slice(p, c.from)) + `<mark>${esc(said.text.slice(c.from, c.to))}</mark>`; p = c.to; } b.innerHTML = `${h}${esc(said.text.slice(p))}${said.note ? `<small>${esc(said.note)}</small>${said.why ? `<small class="why">${esc(said.why)}</small>` : ''}` : ''}${(said.go || []).map(d => `<a class="to" href="${esc(dailyHref(d))}">${esc(dayName(d))} ${rel(d)}を開く ›</a>`).join('')}<button type="button" class="x" data-n="sayX" aria-label="吹き出しを閉じる">×</button>`; }
    const no = past(), noHome = on().some(c => c.type === 'back') && !V.home;
    $('#njPlan').textContent = on().length ? 'この条件でお任せ順に組み直す' : 'お任せ順に組み直す'; $('#njPlan').disabled = no;
    $('#njPlanSub').innerHTML = no ? '過ぎた日は組み直しできません' : noHome ? `家の場所がまだないので、帰る時刻は計算できません${me ? ' <button type="button" data-n="home">今いる所を家にする</button>' : ''}` : esc((on().length ? on().map(c => c.label).join('・') : '標準で組む') + (isToday() ? '' : '(朝10時に出る前提)'));
  }
  // ---- 入れる ----
  const canCal = () => (CAL_WRITE || !!window.__calCopy) && !!gcalToken() && gcalCals.some(c => c.canWrite);
  // 入れ先(2026-12-25 書き込みを入れた時に、本体のほかの欄とそろえた): この画面で選んだもの → 前に選んだもの → ファミリー → メイン。「個人に…」と言った時だけ個人(12/23 の決まり)
  // 声だけで入れる時は文字の欄を開かないので、欄がまだ空ならここで作る(空のままだと「この端末だけ」に入っていた)
  let calSel = null;
  const calPick = mine => { if (!canCal()) return ''; if ($('#njCal').options.length < 2) drawCal(); const v = $('#njCal').value, w = gcalCals.filter(c => c.canWrite); return v && mine ? (w.find(c => c.label === '個人') || w.find(c => c.primary) || { id: v }).id : v; };
  function drawCal() {
    const ok = canCal(), w = ok ? gcalCals.filter(c => c.canWrite) : [], has = v => w.some(c => c.id === v), l0 = store('localStorage', CALPICK_KEY);
    const last = calSel === '' || has(calSel) ? calSel : has(l0) || l0 === '' ? l0 : (w.find(c => c.label === 'ファミリー') || w.find(c => c.primary) || w[0] || { id: '' }).id;
    $('#njCal').innerHTML = (ok ? gcalCals.filter(c => c.canWrite).map(c => `<option value="${esc(c.id)}"${c.id === last ? ' selected' : ''}>${esc(c.label)}</option>`).join('') : '') + `<option value=""${ok && last ? '' : ' selected'}>この端末だけ</option>`;
  }
  async function putNew(d, o) {
    const cal = calPick(o.mine); if (o.country == null) o.country = o.lat != null && korea(o) ? 'kr' : 'jp';
    if (cal) { const r = await gcalAdd(d, o, cal, { time: o.time || '', memo: '', end: o.end || '' }); if (d === day()) { items.splice(0, items.length, ...sortDay([...dailyItems(d), ...await gcalDay(d)])); fresh(); } return r && r.id ? 'g:' + r.id : ''; }
    const all = loadDaily(), id = Math.max(Date.now(), seq + 1); seq = id;
    (all[d] = all[d] || []).push({ id, name: o.name, time: o.time || '', after: '', memo: '', lat: o.lat ?? null, lng: o.lng ?? null, country: o.country, ...(o.addr ? { addr: o.addr } : {}) });
    if (!saveDaily(all)) throw new Error('save');
    if (d === day()) syncLocal();
    return String(id);
  }
  const fresh = () => { data.items = items; allDays = [{ id: day(), data }]; items.forEach(it => { it.t0 ??= it.time; it.e0 ??= it.end; }); prepTT(items); };
  function syncLocal() { const g = items.filter(x => x.gcal); items.splice(0, items.length, ...dailyItems(day()), ...g); sortDay(items); fresh(); NJ.redraw(); }
  const DEV = (id, f) => { const all = loadDaily(), e = (all[day()] || []).find(o => String(o.id) === String(id)); if (!e) return false; f(e); return saveDaily(all); };
  async function read(text) {
    text = String(text || '').trim(); if (!text) return;
    Kiku.setToday(today());
    const r = Kiku.kiku(text, day(), now()), news = [], go = new Set(), notes = [];
    for (const c of r.conds) {
      const nc = { type: c.type, kind: c.kind, v: c.v, min: c.min, label: c.label }, d = c.day && c.day !== day() ? c.day : day(), a = B(d).conds, j = a.findIndex(x => x.type === c.type && x.kind === c.kind);
      if (j >= 0) a.splice(j, 1); a.push(nc);
      if (d === day()) news.push(nc); else { go.add(d); notes.push(`条件「${c.label}」は${dayName(d)} ${rel(d)}に付けました。`); }
    }
    const show = extra => { said = { text, spans: r.conds, note: [...notes, extra].filter(Boolean).join(' '), go: [...go] }; save(); };
    show(r.events.length ? '場所をさがしています…' : ''); sized(() => drawPanel(news));
    for (const e of r.events) { try { notes.push(await add(e, wantsMine(text))); if (e.day !== day()) go.add(e.day); } catch (err) { notes.push(`「${e.name}」を入れられませんでした`); } }
    if (r.rec) notes.push(recommend());
    if (!r.conds.length && !r.events.length && !r.rec) notes.push('条件は見つかりませんでした');
    show(''); sized(() => drawPanel()); NJ.redraw(); if (pre) replan(); drawMap(true);
  }
  async function add(e, mine) {
    const f = e.noPlace ? { one: null, list: null } : await find(e.place || e.name, { quiet: !!e.time, kind: e.kind }), p = f.one, title = !!e.place;
    const id = await putNew(e.day, { mine, name: p && !title ? p.name : e.name, time: e.time || '', end: e.end || '', ...(p ? { lat: p.lat, lng: p.lng, addr: p.addr || '', ...(p.country ? { country: p.country } : {}) } : {}) });
    const x = X(id); Object.assign(x, { said: e.place || e.name, name0: e.name, titled: title, auto: !!p, kind: e.kind === 'other' && p && p.g ? p.g : e.kind }); if (e.stay) x.stay = e.stay; if (e.end) x.end = e.end; if (e.noPlace) x.noPlace = true;
    save(); if (f.list && f.list.length && !e.time) C[id] = f.list.slice(0, 3); else if (f.list && !e.time) C[id] = [];
    if (C[id] && e.day !== day()) delete C[id];
    return `${rel(e.day) === '今日' ? '今日' : `${dayName(e.day)} ${rel(e.day)}`}${e.time ? ' ' + e.time : ''}「${e.name}」を入れました。`;
  }
  // ---- 場所さがし: 登録した店 → 本体の「探す」(Google。上限も鍵も本体のまま) ----
  const asCand = e => ({ name: e.n, addr: e.a || '', lat: e.lat ?? null, lng: e.lng ?? null, g: Kiku.kindOf(`${e.n} ${e.m || ''} ${e.k || ''}`) });
  const notYet = () => stock.filter(e => !stockDone(e));
  async function find(q, o = {}) {
    const at = near();
    if (Kiku.GENERIC.test(q.trim())) {   // 「ランチ」など種類だけ → まだ行けてない店を先に
      const c = notYet().filter(e => e.lat != null && Jun.meters(at, e) < 15000).map(asCand).filter(x => !o.kind || o.kind === 'other' || x.g === o.kind || (o.kind === 'lunch' && x.g === 'other')).map(x => ({ ...x, src: 'stock' })).sort((a, b) => Jun.meters(at, a) - Jun.meters(at, b)).slice(0, 3);
      if (c.length) return { one: null, list: o.quiet ? null : c };
      if (!o.ask) return { one: null, list: null };
    }
    const L1 = [['stock', stock.map(asCand)]], r = Kiku.rank(q, L1, at);
    if (r.one && !o.ask) return { one: r.one, list: null };
    if (r.list.length >= 2 && !o.ask) return { one: null, list: r.list.slice(0, 3) };
    let net = []; try { net = await Promise.race([findPlaces(q), new Promise(z => setTimeout(() => z([]), 9000))]); } catch (e) {}
    net = (net || []).filter(x => x.lat != null).map(x => ({ name: x.name, addr: x.addr || '', lat: x.lat, lng: x.lng, country: x.country, g: Kiku.kindOf(x.name + ' ' + (x.kind || '')) }));
    const r2 = Kiku.rank(q, [...L1, ['chizu', net]], at);
    if (r2.one && !o.ask) return { one: r2.one, list: null };
    return { one: null, list: (r2.list.length ? r2.list : net).slice(0, o.ask ? 5 : 3) };
  }
  function choose(id, i) {
    const c = C[id]?.[i], it = byId(id); if (!c || !it) return;
    if (it.gcal) { setEventPlace(items.indexOf(it), c).then(ok => { if (ok !== false) { delete C[id]; save(); NJ.redraw(); } }); return; }   // カレンダーの予定は、確かめの窓のあとカレンダーに書く
    DEV(id, e => { if (!X(id).titled) e.name = c.name; e.lat = c.lat; e.lng = c.lng; e.addr = c.addr || ''; e.country = c.country || (c.lat != null && korea(c) ? 'kr' : 'jp'); });
    Object.assign(X(id), { auto: false, noPlace: false }); if (c.g && !X(id).kind) X(id).kind = c.g; delete C[id]; save(); syncLocal(); drawMap(true);
  }
  function recommend() {
    const at = near(), c = notYet().filter(e => e.lat != null && Jun.meters(at, e) < 30000).sort((a, b) => Jun.meters(at, a) - Jun.meters(at, b)).slice(0, 3).map(e => ({ ...asCand(e), src: 'stock' }));
    if (!c.length) return '近くに、まだ行けてない登録済みの店はありません。';
    const all = loadDaily(), id = Math.max(Date.now(), seq + 1); seq = id; (all[day()] = all[day()] || []).push({ id, name: 'おすすめの店', time: '', after: '', memo: '', lat: null, lng: null, country: 'jp' }); saveDaily(all);
    X(id).kind = 'other'; C[id] = c; save(); syncLocal(); return 'まだ行けてない店から近い順に出しました。';
  }
  // ストックの一覧で押した店(位置が分かる物)は、そのままこの日へ。カレンダーに入れる時は、今まで通り確かめの窓を出す
  NJ.takeStock = e => {
    if (!NJ.on || e.lat == null) return false;
    if (stockPlanned(e)) { toast(`もう${nm()}に入っています`); return true; }
    (async () => {
      const c = asCand(e); if (calPick() && !await askPlaceOk(c, `${dailyLabel(day())}の予定に足します`)) return;
      try { const id = await putNew(day(), c); X(id).kind = c.g; save(); NJ.redraw(); renderStockList(); undoBar(`「${c.name}」を${nm()}に入れました`, calPick() ? null : () => { dropDev(id); renderStockList(); }); } catch (err) { toast('入れられませんでした'); }
    })();
    return true;
  };
  const dropDev = id => { const all = loadDaily(); all[day()] = (all[day()] || []).filter(x => String(x.id) !== String(id)); if (!all[day()].length) delete all[day()]; saveDaily(all); syncLocal(); };
  NJ.stockTop = () => {
    if (!NJ.on) return; let b = $('#njBig3'); if (!b) { $('#stockSheet h2').insertAdjacentHTML('afterend', '<div id="njBig3"></div>'); b = $('#njBig3'); }
    const n = stock.length, d = stock.filter(stockDone).length; b.innerHTML = `<div><b>${n}</b>合計</div><div><b class="g">${d}</b>行けた</div><div><b class="o">${n - d}</b>まだ行けてない</div>`;
  };
  // 下に出る帯と「元に戻す」(消す時の帯と同じ形)
  function undoBar(t, f) {
    const b = document.createElement('div'); b.className = 'undo-bar'; b.innerHTML = `<span>${esc(t)}</span>${f ? '<button type="button">元に戻す</button>' : ''}`;
    const tm = setTimeout(() => b.remove(), 6000); if (f) b.querySelector('button').onclick = () => { clearTimeout(tm); b.remove(); f(); }; $('#undoBars').appendChild(b);
  }
  // 順番を変えて、前の順に戻せるようにする
  function reorder(arr, t, more) {
    const d = day(), was = items.map(z => String(z.id)), before = loadOrder()[d]; setOrder(arr);
    undoBar(t, () => { const all = loadOrder(); if (before) all[d] = before; else delete all[d]; store('localStorage', ORDER_KEY, JSON.stringify(all)); more?.(); if (d !== day()) return; const at = z => { const n = was.indexOf(String(z.id)); return n < 0 ? 999 : n; }; items.sort((a, b) => at(a) - at(b)); sortDay(items); NJ.redraw(); });   // 覚えた順がまだない日も、前の並びから戻す
  }

  // ---- 声 ----
  let rec = null, recEnd = null;
  // ホーム画面から全画面で開いた時は、声の聞き取りが動かないという報告がある(実機では未確認)。黙って止まらず、文字の欄へ
  const full = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  document.documentElement.classList.toggle('full', full());
  const FULL_NOTE = 'キーボードのマイクで話せます。声のボタンを試す時は Safari で開いてください', KEY_NOTE = 'キーボードのマイクで話せます';
  const WAIT = { start: f => f ? 5000 : 25000, more: f => f ? 8000 : 15000 };   // 返事が来ない時に待つ長さ。Safari の初めては許可の窓を読む間があるので長め
  const SOON = 1000, AGAIN = 350, DOUBLE = 250;                    // 始まってこの間に言葉なしで終わったら1回だけやり直す・やり直すまでの間・二度押しとみる間
  // 起きた事の記録。話した言葉は入れない(出来事の名前と経過ミリ秒だけ)。どこにも送らない
  const OSV = () => { const u = navigator.userAgent, m = u.match(/OS (\d+[_.\d]*)/), v = u.match(/Version\/([\d.]+)/); return { os: m ? m[1].replace(/_/g, '.') : '', ver: v ? v[1] : '' }; };
  const koe = { add(o) { mem.set('koe', [...(mem.get('koe') || []), o].slice(-10)); } };   // この端末にだけ、最後の10回
  // エラーの説明文は、そのままでは記録しない(決めた印だけ)。画面には出す
  const why = m => !m ? '' : /siri|dictation|音声入力/i.test(m) ? 'siri-off' : /no speech|音声が検出/i.test(m) ? 'no-speech' : /visible/i.test(m) ? 'hidden' : /another request/i.test(m) ? 'another' : 'other';
  const quiet = r => { for (const k of ['onstart', 'onaudiostart', 'onspeechstart', 'onresult', 'onerror', 'onend']) r[k] = null; };
  // 終わらせる所はここ1つ。how: ok=言葉が来た hand=手で止めた leave=ほかの画面へ移った guide=案内を出した
  function closeMic(s, how) {
    if (rec !== s) return; rec = null; clearTimeout(recEnd); clearTimeout(s.again); micLook(false); s.log('close:' + how);
    if (s.r) { quiet(s.r); try { s.r.abort ? s.r.abort() : s.r.stop(); } catch (e) {} }
    koe.add({ at: new Date().toISOString(), full: s.F, ...OSV(), perm: s.perm, tries: s.tries, how, ev: s.ev });
  }
  function stopMic() { if (rec) closeMic(rec, 'leave'); }
  function mic() {
    if (rec) {                                                     // もう一度押した = 手で止めた。止める合図に返事がなくても1.5秒で終わる
      const s = rec; if (s.hand) return; if (performance.now() - s.t0 < DOUBLE) return s.log('double');
      s.hand = true; s.log('hand'); clearTimeout(recEnd); if (!s.live) return finish(s);
      recEnd = setTimeout(() => finish(s), 1500); try { s.r.stop(); } catch (e) { finish(s); } return;
    }
    const s = { F: full(), t0: performance.now(), tries: 0, hand: false, got: '', ev: [], perm: '', live: false };
    s.log = (k, m) => { if (s.ev.length < 40) s.ev.push([k, Math.round(performance.now() - s.t0), ...(m ? [m] : [])]); };
    rec = s; s.log('press'); said = null; sized(() => drawPanel()); micLook(true);
    try { navigator.permissions.query({ name: 'microphone' }).then(p => { s.perm = p.state; }, () => {}); } catch (e) {}
    listen(s);
  }
  function listen(s) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; Object.assign(s, { tries: s.tries + 1, err: '', msg: '', slow: false, on: false, sound: false, r: null, from: performance.now(), over: 0 });
    if (!SR) { s.err = 'no-api'; s.log('no-api'); return finish(s); }
    const r = s.r = new SR(), mine = f => e => { if (rec === s && s.r === r) f(e); }; r.lang = 'ja-JP'; r.interimResults = true; r.continuous = false; s.live = true;
    const watch = ms => { if (s.hand) return; clearTimeout(recEnd); recEnd = setTimeout(() => { s.log('timeout'); s.err = 'timeout'; s.slow = true; finish(s); }, ms); };
    r.onstart = mine(() => { s.log('start'); s.on = true; s.from = performance.now(); watch(WAIT.more(s.F)); });
    r.onaudiostart = mine(() => s.log('audiostart')); r.onspeechstart = mine(() => { s.sound = true; s.log('speechstart'); });
    r.onresult = mine(e => { if (!s.got) s.log('result'); s.got = [...e.results].map(x => x[0].transcript).join(''); said = { text: s.got, spans: [], note: '' }; sized(() => drawPanel()); watch(WAIT.more(s.F)); });
    r.onerror = mine(e => { s.err = String(e.error || 'error'); s.msg = String(e.message || ''); s.over = s.over || performance.now(); s.log('error:' + s.err, why(s.msg)); clearTimeout(recEnd); recEnd = setTimeout(() => finish(s), 800); });   // error だけで end が来ない時も終わる
    r.onend = mine(() => { s.log('end'); s.live = false; s.over = s.over || performance.now(); finish(s); });
    watch(WAIT.start(s.F));
    try { r.start(); } catch (e) { s.err = 'start-' + (e.name || 'error'); s.log('error:' + s.err); s.live = false; s.over = performance.now(); finish(s); }
  }
  function finish(s) {
    if (rec !== s) return; clearTimeout(recEnd);
    if (s.got.trim()) { closeMic(s, 'ok'); return read(s.got); }
    if (s.hand) return closeMic(s, 'hand');                        // 案内なしで閉じてよいのは、手で止めた時だけ
    if (!/not-allowed|no-api/.test(s.err) && !s.slow && s.tries < 2 && s.over - s.from < SOON) {
      const old = s.r; quiet(old); try { old.abort && old.abort(); } catch (e) {} s.r = null; s.live = false; s.log('again');
      s.again = setTimeout(() => { if (rec === s) listen(s); }, AGAIN); return;
    }
    const w = why(s.msg), deaf = s.slow && s.on && !s.sound;
    const note = s.F ? FULL_NOTE
      : s.err === 'no-api' ? 'このブラウザは声の聞き取りに対応していません。' + KEY_NOTE
      : s.err === 'not-allowed' ? 'マイクの許可がありません。' + KEY_NOTE
      : s.err === 'service-not-allowed' || w === 'siri-off' ? '声の聞き取りが使えません。iPhone の設定の「音声入力」と「音声認識」を確かめてください。' + KEY_NOTE
      : deaf ? '声が届きませんでした。このページを閉じて開き直すと直ることがあります。' + KEY_NOTE
      : s.slow ? '声の返事が来ませんでした。' + KEY_NOTE : '聞き取れませんでした。' + KEY_NOTE;
    closeMic(s, 'guide');
    said = { text: '', spans: [], note, why: `起きた事: ${s.err || '言葉なしで終了'}${s.msg ? `(${s.msg.slice(0, 80)})` : ''}・${s.tries}回` }; sized(() => drawPanel()); typing(true);
  }
  // アプリの中: iPhone の聞き取り(SpeechInput.swift)に頼む。古いアプリ・許可なし・返事なしは、黙らず文字の欄へ
  let appOn = null;
  async function appMic() {
    if (appOn) { appOn.hand = true; appAsk({ path: 'speechStop', method: 'POST', body: '' }).catch(() => {}); return; }
    const s = appOn = { hand: false }; said = null; sized(() => drawPanel()); micLook(true);
    let r = null, err = '';
    try { r = await Promise.race([appAsk({ path: 'speech', method: 'POST', body: '' }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 75000))]); } catch (e) { err = String(e && e.message || e); }
    if (appOn !== s) return; appOn = null; micLook(false);
    const text = String(r && r.text || '').trim(); if (text) return read(text);
    if (s.hand && !err) return;
    said = { text: '', spans: [], go: [], note: (r && r.problem) || (/timeout/.test(err) ? '声の返事が来ませんでした。' + KEY_NOTE : err ? 'このアプリでは、まだこのボタンで話せません(アプリを新しくすると使えます)。' + KEY_NOTE : '聞き取れませんでした。' + KEY_NOTE) }; sized(() => drawPanel()); typing(true);
  }
  function micLook(b) { $('#njMic').classList.toggle('on', b); $('#njMicT').textContent = b ? '聞いています…' : '🎤 話して入れる'; }
  function typing(b) { if (b) drawCal(); sized(() => { $('#njType').hidden = !b; $('#njTypeBtn').setAttribute('aria-expanded', b); }); if (b) $('#njText').focus(); }

  // ---- お任せ順の案。［この順にする］まで何も変えない ----
  const preItems = () => seen().map(ji).map(x => pre.drop.includes(x.id) ? { ...x, status: 'skip' } : x);
  function replan() { pre.drop = pre.drop.filter(id => byId(id) && !hid(byId(id))); preR = Jun.plan(preItems(), opt()); drawPre(); }
  function drawPre() {
    $('#njPre').hidden = !pre; if (!pre) return;
    const r = preR, L1 = r.steps.find(s => s.it.kind === 'lunch' && !s.it.time), cafe = r.steps.find(s => s.it.kind === 'cafe' && !s.it.time), nameOf = id => byId(id).name, no = new Map(items.map(x => [sid(x), x.no])), tips = [];
    if (L1 && L1.end > Jun.LUNCH[1]) tips.push(`ランチが約${Jun.toHM(L1.start)}になります。遅めなので、店が開いているか確かめてください`);
    else if (L1 && L1.start <= 705) tips.push(`12時は混みそうなので、ランチは約${Jun.toHM(L1.start)}にしました`);
    else if (L1 && L1.start >= 765) tips.push(`12時は混みそうなので、ランチは約${Jun.toHM(L1.start)}にずらしました`);
    if (L1 && cafe) tips.push('カフェはランチの後にしました');
    r.steps.filter(s => s.late && toMin(s.it.time) > now()).forEach(s => tips.push(`「${s.it.name}」に約${s.late}分おくれそうです`));
    const skipped = live().filter(x => !r.steps.some(s => s.id === sid(x)) && !pre.drop.includes(sid(x))); if (skipped.length) tips.push(`位置がわからない・遠いので並び替えに入れていません: ${skipped.map(x => x.name).join('・')}`);
    const bt = butsukaru(r.steps); if (bt.length) tips.push(`外している${offCal()}の ${bt.join('・')} の予定と重なりそうです`);
    const n = r.drop.length, all = n && n === r.steps.filter(s => !s.it.time).length;
    $('#njPre').innerHTML = `<div class="in"><h2>${isToday() ? '' : esc(dayName(day()) + ' ' + rel(day())) + 'の'}お任せ順の案</h2>${isToday() ? '' : '<p class="tip">朝10時に出る前提です</p>'}<p class="nums">${r.from.join('→') || '並べる予定がありません'}</p><div class="facts"><div>乗り物<b>${r.ridesBefore === r.rides ? r.rides : r.ridesBefore + '→' + r.rides}回</b></div><div>帰宅の見込み<b>${r.back == null ? '—' : '約' + Jun.toHM(r.back)}</b></div></div>` +
      (r.fits ? '' : `<div class="bad">${all ? `${Jun.toHM(r.backBy)}までに帰るのは難しそうです。` : `全部は回れません。最後の${n > 1 ? n + '件' : '店'}を外すと収まります(${r.drop.map(id => esc(nameOf(id))).join('・')}・帰宅 約${Jun.toHM(r.dropBack)})`}${all ? '' : '<div class="nj-go"><button type="button" data-n="drop">外して組み直す</button></div>'}</div>`) +
      (pre.drop.length ? `<p class="tip">外した店(この順にすると「保留」になります): ${pre.drop.map(id => esc(nameOf(id))).join('・')} <button type="button" data-n="undrop" class="ul">戻す</button></p>` : '') +
      tips.map(t => `<p class="tip">💡 ${esc(t)}</p>`).join('') +
      r.steps.map(s => `<div class="pl"><span class="nj-no">${no.get(s.id)}</span><time>${s.it.time ? '📌' : '約'}${Jun.toHM(s.start)}</time><span>${esc(s.it.name)}</span></div>`).join('') + '<p class="tip" style="font-size:13px">番号は今の番号です。変わるのは順番だけで、カレンダーの時刻は変えません。時刻は直線距離からの目安で、営業時間は見ていません。</p></div><div class="act"><button type="button" data-n="no">やめる</button><button type="button" class="yes" data-n="yes">この順にする</button></div>';
  }

  // ---- 押した時 ----
  const toggle = id => { open = open === id ? '' : id; focusId = open || focusId; askPins = null; document.querySelectorAll('#cards .card[data-id]').forEach(c => { const o = c.dataset.id === open; c.classList.toggle('nj-open', o); c.querySelector('.nj-mid').setAttribute('aria-expanded', o); }); const c = open && $(`#cards .card[data-id="${CSS.escape(open)}"]`); if (c) { setActive(+c.dataset.i, { fly: false }); const a = c.querySelector('[data-ask]'); if (a && a._found) NJ.cands(+c.dataset.i, a._found); c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } drawMap(); };
  const unswipe = () => { swiped = ''; document.querySelectorAll('.nj-face').forEach(f => { f.style.transform = ''; }); };
  const ACT = {
    open: d => { if (swiped) return unswipe(); toggle(d.id); },
    show: d => { setMode('both'); if (open !== d.id) toggle(d.id); },
    del: d => { swiped = ''; askDelete(items.indexOf(byId(d.id))); unswipe(); },
    stay: d => { const s = lookNow().steps.find(x => x.id === d.id); X(d.id).stay = Math.min(360, Math.max(15, (s ? s.end - s.start : 30) + +d.v)); save(); NJ.redraw(); },
    edit: d => { const t = evTargetOf($(`#cards .card[data-id="${CSS.escape(d.id)}"]`)); if (t) evEditOpen(t); },
    wrong: async d => {
      const it = byId(d.id), id = d.id; if (!it) return;
      if (it.gcal) { delete $('#findSheet').dataset.here; $('#findSheet').dataset.assign = id; $('#dQuery').value = askQuery(it); $('#dailyAdd').requestSubmit(); return; }
      const x = X(id); x.auto = false; x.noPlace = false; save(); C[id] = 'finding'; NJ.redraw();
      const r = await find(x.said || it.name, { ask: true, kind: x.kind }); if (!byId(id)) return; C[id] = r.list || []; NJ.redraw(); drawMap(true);
    },
    pick: d => choose(d.id, +d.i),
    nocand: d => { const x = X(d.id); delete C[d.id]; Object.assign(x, { auto: false, noPlace: true }); DEV(d.id, e => { e.lat = e.lng = null; delete e.addr; if (x.name0 && !x.titled) e.name = x.name0; }); save(); syncLocal(); },
    mode: d => { B().picks[d.k] = d.m; save(); NJ.redraw(); },
    mv: d => { openMv = openMv === d.k ? '' : d.k; paint(); },
    big: d => { const i = items.findIndex(x => sid(x) === d.id); openPlanner(i < 0 ? null : i); }, stock: () => $('#stockBtn').click(), naver: (d, e) => openNaver(items[+d.i], e),
    add: () => { typing(false); qaOpen(); }, findp: () => { $('#dailyAdd').hidden = !$('#dailyAdd').hidden; sized(() => {}); if (!$('#dailyAdd').hidden) $('#dQuery').focus(); },
    sayX: () => { said = null; sized(() => drawPanel()); },
    drop: () => { pre.drop.push(...preR.drop); replan(); }, undrop: () => { pre.drop = []; replan(); },
    no: () => { pre = null; drawPre(); },
    yes: () => {
      const ids = preR.items.map(x => x.id), drop = pre.drop, used0 = B().used; pre = null; drawPre(); B().used = JSON.parse(JSON.stringify(on())); save();
      reorder(mazeru(ids.map(byId)), 'この順にしました', () => { B().used = used0; save(); drop.forEach(id => { const i = items.indexOf(byId(id)); if (i >= 0 && visitOf(items[i])?.s === 'skip') setVisit(i, 'skip'); }); });
      drop.forEach(id => { const i = items.indexOf(byId(id)); if (i >= 0 && !visitOf(items[i])) setVisit(i, 'skip'); });
      said = null; sized(() => drawPanel()); drawMap(true);
    },
    days: () => dayPop($('#njDays').hidden), daysX: () => dayPop(false),
    home: () => { if (!me) return toast('今いる所がまだ分かりません'); V.home = { name: '家', lat: me[0], lng: me[1] }; save(); drawSet(); drawPanel(); NJ.redraw(); toast('今いる所を家にしました(この端末だけに覚えます)'); },
    homeX: () => { V.home = null; save(); drawSet(); drawPanel(); NJ.redraw(); },
    old: () => { V.old = !V.old; save(); location.reload(); },
  };
  function dayPop(b) {
    const p = $('#njDays'); p.hidden = !b; $('#njDate').setAttribute('aria-expanded', b); if (!b) return;
    const v = diff(day()), a = Math.abs(v) > 40 ? v - 7 : Math.min(-7, v - 3), n = Math.abs(v) > 40 ? 15 : Math.max(21, v + 3) - a + 1, all = loadDaily();
    p.innerHTML = `<div class="dim" data-n="daysX"></div><div class="pop" role="dialog" aria-label="日を選ぶ"><label class="cal">📅 カレンダーから選ぶ<input type="date" id="njPick" aria-label="カレンダーから選ぶ" value="${day()}"></label><div class="dl">${Array.from({ length: n }, (_, i) => addDays(today(), a + i)).map(d => { const c = d === day() ? vis().length : (all[d] || []).length; return `<a href="${esc(dailyHref(d))}" class="${d === today() ? 'td' : d < today() ? 'pa' : ''}"${d === day() ? ' aria-current="date"' : ''}><span>${dayName(d)}</span><b>${rel(d)}</b><small>${c ? c + '件' : ''}</small></a>`; }).join('')}</div></div>`;
    const dl = p.querySelector('.dl'), c = p.querySelector('[aria-current]'); if (c) dl.scrollTop = c.offsetTop - dl.offsetTop - 104;
    $('#njPick').onchange = e => { if (/^\d{4}-\d\d-\d\d$/.test(e.target.value) && e.target.value !== day()) location.href = dailyHref(e.target.value); };
  }
  function drawSet() {
    let b = $('#njSet'); if (!b) { $('#toolSheet .tool-list').insertAdjacentHTML('afterend', '<div class="tool-list" id="njSet"></div>'); b = $('#njSet'); }
    b.innerHTML = NJ.on ? `<button type="button" data-n="home"><span class="ic">🏠</span><span>今いる所を家にする<small>${V.home ? '登録ずみ。押すと今いる所に変わります' : '帰る時刻の計算に使います。この端末だけに覚えます'}</small></span></button>${V.home ? '<button type="button" data-n="homeX"><span class="ic">✕</span><span>家の場所を消す</span></button>' : ''}<button type="button" data-n="old"><span class="ic">↩︎</span><span>今までの画面に戻す<small>横のカードの画面にします。いつでも新しい画面にできます</small></span></button>` : '<button type="button" data-n="old"><span class="ic">✨</span><span>新しい画面にする<small>縦の予定・声・お任せ順の画面です</small></span></button>';
  }

  // ---- 下のタブ(Safari だけ。アプリには RootView.swift の BottomBar がある) ----
  const IC = {
    trip: '<path fill="currentColor" d="M22.2 12c0-1-1.1-1.7-2.5-1.7h-4.6L9.6 2.6H7.4l2.7 7.7H5.6L3.8 7.9H2l1.2 4.1L2 16.1h1.8l1.8-2.4h4.5l-2.7 7.7h2.2l5.5-7.7h4.6c1.4 0 2.5-.7 2.5-1.7z"/>',
    daily: '<path fill="currentColor" d="M12 2.7 1.8 11.5l1.3 1.6L4.6 12v8.1c0 .7.5 1.2 1.2 1.2h4v-6.4h4.4v6.4h4c.7 0 1.2-.5 1.2-1.2V12l1.5 1.1 1.3-1.6-3.4-3V4.2h-2.5v2.2z"/>',
    month: '<rect x="3" y="4.4" width="18" height="16.4" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M3.4 9.4h17.2M7.8 2.6v3M16.2 2.6v3"/><path stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M7.6 13.2h.01M12 13.2h.01M16.4 13.2h.01M7.6 17h.01M12 17h.01"/>',
    stock: '<path fill="currentColor" d="m12 2 3 6.5 7.1.8-5.3 4.8 1.5 7-6.3-3.6-6.3 3.6 1.5-7-5.3-4.8 7.1-.8z"/>',
    menu: '<circle cx="12" cy="12" r="6.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.4 5.4l1.4 1.4M17.2 17.2l1.4 1.4M18.6 5.4l-1.4 1.4M6.8 17.2l-1.4 1.4"/>' };
  NJ.tabs = cur => {
    if (IN_APP || EMBED || $('#njTabs') || document.documentElement.classList.contains('in-app')) return;
    const n = document.createElement('nav'); n.id = 'njTabs'; n.setAttribute('aria-label', '下のタブ'); document.body.classList.add('nj-tabbed');
    const href = { trip: '?mode=trip', daily: '?mode=daily', month: '?mode=month', stock: '?mode=daily&stock=1', menu: '?mode=daily&set=1' };
    n.innerHTML = [['trip', '旅行'], ['daily', '日常'], ['month', '月'], ['stock', 'ストック'], ['menu', '設定']].map(([k, t]) => `<a href="${href[k]}" data-t="${k}"${k === cur ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg><span>${t}</span></a>`).join('');
    n.addEventListener('click', e => {
      const t = e.target.closest('a')?.dataset.t; if (!t) return;
      if (t === 'trip' || t === 'daily') store('localStorage', MODE_KEY, t);
      if (t === cur && t !== 'daily') return e.preventDefault();
      if (t === 'stock' && cur === 'daily') { e.preventDefault(); $('#stockBtn').click(); }
      if (t === 'menu' && cur !== 'month') { e.preventDefault(); drawSet(); $('#toolBtn').click(); }
    });
    document.body.append(n);
  };

  // ---- ≡ で並び替え・左へなぞって消す ----
  let g = null, stopClick = false;
  function gestures(li) {
    li.addEventListener('pointerdown', e => {
      const row = e.target.closest('.nj-row'); if (!row || (e.pointerType === 'mouse' && e.button)) return;
      const card = row.closest('.card'), grip = e.target.closest('.nj-grip[role]'), id = card.dataset.id;
      if (!grip && !row.querySelector('.nj-del')) return;
      g = { row, card, x: e.clientX, y: e.clientY, id, kind: grip ? 'drag' : '', base: swiped === id ? -92 : 0, p: e.pointerId, top0: li.scrollTop };
      if (grip) { e.preventDefault(); card.classList.add('nj-drag'); li.setPointerCapture(e.pointerId); }
    });
    li.addEventListener('pointermove', e => {
      if (!g || e.pointerId !== g.p) return; const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (g.kind === 'drag') { const r = li.getBoundingClientRect(); if (e.clientY < r.top + 40) li.scrollTop -= 8; if (e.clientY > r.bottom - 40) li.scrollTop += 8; g.cy = e.clientY; g.card.style.transform = `translateY(${dy + li.scrollTop - g.top0}px)`; return; }
      if (!g.kind && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) { g.kind = 'swipe'; g.row.classList.add('swipe'); li.setPointerCapture(e.pointerId); }
      if (g.kind === 'swipe') g.row.querySelector('.nj-face').style.transform = `translateX(${Math.min(0, g.base + dx)}px)`;
    });
    const end = e => {
      if (!g || e.pointerId !== g.p) return; const { kind, id, row, card, cy, base, x } = g; g = null;
      if (kind === 'drag') {
        const L1 = live(), rows = [...li.querySelectorAll('.card[data-id]')].filter(r => r !== card && L1.includes(byId(r.dataset.id)));
        const to = rows.find(r => { const b = r.querySelector('.nj-row').getBoundingClientRect(); return cy != null && b.top + b.height / 2 >= cy; });
        card.classList.remove('nj-drag'); card.style.transform = ''; stopClick = true; setTimeout(() => { stopClick = false; }, 60);
        if (cy == null || e.type === 'pointercancel') return;
        const it = byId(id), last = rows.at(-1); let arr = items.filter(z => z !== it);
        if (gone().length) { const s = seen(), k = last ? s.indexOf(byId(last.dataset.id)) + 1 : 0; arr = dropBefore(it, to ? byId(to.dataset.id) : last ? s.slice(k).find(z => z !== it) : s.find(z => z !== it)); }
        else arr.splice(to ? arr.indexOf(byId(to.dataset.id)) : last ? arr.indexOf(byId(last.dataset.id)) + 1 : 0, 0, it);
        if (arr.every((z, i) => z === items[i])) return;
        reorder(arr, `「${it.name}」を動かしました`);
      } else if (kind === 'swipe') {
        stopClick = true; setTimeout(() => { stopClick = false; }, 60); row.classList.remove('swipe');
        const dx = base + e.clientX - x; if (e.type !== 'pointercancel' && dx < -200) return ACT.del({ id });
        unswipe(); if (dx < -46) { swiped = id; row.querySelector('.nj-face').style.transform = 'translateX(-92px)'; }
      }
    };
    li.addEventListener('pointerup', end); li.addEventListener('pointercancel', end);
    li.addEventListener('click', e => { if (stopClick) { e.stopPropagation(); e.preventDefault(); stopClick = false; } }, true);
  }

  // ---- はじめ ----
  document.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b && ACT[b.dataset.n] && !e.target.closest('a')) ACT[b.dataset.n](b.dataset, e); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#njDays') && !$('#njDays').hidden) dayPop(false); });
  function build() {
    if ($('#njDock')) return;
    const h = $('header');
    h.insertAdjacentHTML('afterbegin', '<button type="button" id="njDate" data-n="days" aria-expanded="false"></button><a id="njBack">今日に戻る</a>');
    h.insertAdjacentHTML('beforeend', '<div id="njModes" role="group" aria-label="見せ方"><button type="button" data-m="both">地図と予定</button><button type="button" data-m="map">地図だけ</button><button type="button" data-m="list">予定だけ</button></div><div id="njDays" hidden></div>');
    const d = document.createElement('section'); d.id = 'njDock'; d.setAttribute('aria-label', '話して入れる');
    d.innerHTML = `<div class="two"><button type="button" id="njMic"><span id="njMicT">🎤 話して入れる</span><span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></button><button type="button" id="njTypeBtn" aria-expanded="false">自分で入力</button></div>
      <div id="njType" hidden><form class="nj-find" id="njForm"><input id="njText" enterkeyhint="done" autocomplete="off" aria-label="予定か条件" placeholder="例: 15時までに帰りたい"><button>入れる</button></form><div class="nj-go"><label>入れ先 <select id="njCal"></select></label><button type="button" data-n="findp">📍 場所をさがす</button><button type="button" data-n="add">📅 くわしく入れる</button></div></div>
      <div id="njBubble" hidden></div><div id="njLabels" hidden></div><button type="button" id="njPlan"></button><div id="njPlanSub"></div>`;
    $('#panel').append(d);
    const two = document.createElement('div'); two.id = 'njTop'; two.append($('#pAdd'), $('#gcalBar')); $('#panel').prepend(two);   // 今までの2つを1行に
    two.insertAdjacentHTML('afterend', `<div id="njKiri" role="group" aria-label="一覧に出すカレンダー"><span class="t">出す予定</span>${KIRI.map(c => `<button type="button" class="${calClass(c)}" data-c="${c}"></button>`).join('')}<div id="njOff" role="status" hidden></div></div>`);
    $('#njKiri').onclick = e => { const b = e.target.closest('[data-c]'); if (b) kiri(b.dataset.c); };
    $('#map').insertAdjacentHTML('beforeend', '<div id="njNext"></div>'); L.DomEvent.disableClickPropagation($('#njNext'));
    document.body.insertAdjacentHTML('beforeend', '<div id="njPre" role="dialog" aria-label="お任せ順の案" hidden></div>');
    $('#njModes').onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); };
    $('#njMic').onclick = () => IN_APP ? appMic() : mic(); $('#njTypeBtn').onclick = () => typing($('#njType').hidden);
    $('#njForm').onsubmit = e => { e.preventDefault(); const t = $('#njText').value; if (!t.trim()) return; const c = $('#njCal').value; $('#njText').value = ''; $('#njText').blur(); typing(false); read(t); };
    $('#njCal').onchange = e => { calSel = e.target.value; if (e.target.value) store('localStorage', CALPICK_KEY, e.target.value); };
    $('#njLabels').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const c = B().conds[+b.dataset.c]; c.off = !c.off; save(); drawPanel(); if (pre) replan(); };
    $('#njPlan').onclick = () => { pre = { drop: pre ? pre.drop : [] }; if (V.mode === 'map') setMode('both'); replan(); };
    $('#cards').addEventListener('submit', async e => {
      const id = e.target.dataset.find; if (!id) return; e.preventDefault(); const it = byId(id), q = e.target.querySelector('input').value.trim(); if (!it || !q) return;
      const x = X(id); x.said = q; save(); C[id] = 'finding'; NJ.redraw(); const r = await find(q, { ask: true, kind: x.kind }); if (!byId(id)) return; C[id] = r.list || []; NJ.redraw(); drawMap(true);
    });
    gestures($('#cards'));
    map.on('click', () => { if (V.mode === 'both') setMode('map'); else { focusId = ''; drawNext(); } });
    map.eachLayer(l => { if (l instanceof L.Polyline || Object.values(markers).includes(l)) map.removeLayer(l); });
    $('#dailyAdd').hidden = true;
    let k0 = ''; setInterval(() => { if (document.hidden || g || !NJ.on) return; const k = Math.floor(nowMin()) + '|' + (me ? me.map(v => v.toFixed(4)) : ''); if (k !== k0) { k0 = k; if ($('#njLead')) { paint(); drawMap(); drawNext(); } } }, 3000);
    window.addEventListener('resize', () => sized(() => {}));
    window.addEventListener('pagehide', () => { stopMic(); if (appOn) appMic(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) stopMic(); });
  }
  NJ.start = () => {
    V = loadV(); drawSet(); if (V.old) return;
    const old = addDays(today(), -90); Object.keys(V.days).forEach(d => { if (d < old) delete V.days[d]; });
    document.body.classList.add('nj'); document.body.dataset.day = isToday() ? 'today' : past() ? 'past' : 'other'; NJ.on = true;
    build(); const b = $('#njDate'); b.innerHTML = `${esc(dayName(day()))} <b>${rel(day())}</b> ▾`; b.setAttribute('aria-label', `${dayName(day())} ${rel(day())}。日を選ぶ`);
    $('#njBack').hidden = isToday(); $('#njBack').href = dailyHref(today());
    drawMode(); drawPanel(); sized(() => {});
    if (Q.get('set') === '1') setTimeout(() => $('#toolBtn').click(), 0);
  };
  NJ.stop = () => { NJ.on = false; document.body.classList.remove('nj'); delete document.body.dataset.nj; };
  NJ.moved = (a, b) => { if (V?.items[a]) { V.items[b] = V.items[a]; delete V.items[a]; save(); } };   // カレンダーを移して id が変わった時、滞在などの覚えを連れていく
  NJ._ = { look: () => lookNow(), read, view: () => V, setMode };   // 試し用
  return NJ;
})();
