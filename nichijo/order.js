// 並び順の計算(画面と分けた関数。node でもページでも同じ物を使う)。試し: node trial/試し/計算の試し.js
// 移動時間は直線距離からの目安だけ(路線・時刻表・混雑・営業時間のデータは持っていない)。index.html の leaveMins・carMins と同じ割合
(function (root) {
  'use strict';
  const STAY = { lunch: 60, cafe: 45, shop: 30, other: 30 };
  const LUNCH = [660, 870];          // 11:00〜14:30
  const AREA_WALK = 20;              // 歩いて20分までを同じエリアとみる
  const FAR_M = 80000;               // これより遠い所は並び替えに入れない(index.html の PLACE_FAR_KM と同じ)
  const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const toHM = m => { m = Math.round(m); return `${Math.floor(m / 60) % 24}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`; };
  function meters(a, b) {
    const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
    return 12742000 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
  }
  const walkMins = d => Math.max(1, Math.round(d * 1.3 / 75));
  const trainMins = d => Math.round(10 + d * 1.25 / 900);
  const carMins = d => Math.round(5 + d * 1.35 / 500);
  const hasPlace = p => !!p && p.lat != null && p.lng != null;
  // 声の条件 → 計算の設定。less = 歩きたくない・電車中心 / more = 歩き中心
  function settings(conds) {
    const s = { walkMax: 20, ride: 15, stay: { ...STAY }, backBy: null };
    for (const c of conds || []) {
      if (c.off) continue;
      if (c.type === 'move') { s.walkMax = c.v === 'less' ? 8 : 40; s.ride = c.v === 'less' ? 3 : 35; }
      if (c.type === 'back') s.backBy = c.min;
      if (c.type === 'stay') s.stay[c.kind] = c.min;
    }
    return s;
  }
  const pairKey = (a, b) => `${a.id || 'me'}>${b.id || 'home'}`;
  // 2つの場所の間。mode は選んだもの(picks)→ なければ歩ける距離なら歩き、遠ければ電車
  function leg(a, b, s, picks) {
    if (!hasPlace(a) || !hasPlace(b)) return null;
    const d = meters(a, b), walk = walkMins(d), train = trainMins(d), car = carMins(d);
    const mode = (picks && picks[pairKey(a, b)]) || (walk <= s.walkMax ? 'walk' : 'train');
    return { d, walk, train, car, mode, far: d > FAR_M, mins: { walk, train, taxi: car }[mode], key: pairKey(a, b) };
  }
  const stayOf = (it, s) => it.stay || s.stay[it.kind] || s.stay.other;
  const isFixed = it => !!it.time;                       // 時刻の決まった予定
  const idle = it => !!it.status || (!it.time && !hasPlace(it));   // 済み・保留・時刻も場所もない = 計算に入れない
  // 動かせる予定を上から順に、時刻の決まった予定をその時刻の位置にはさみながら、1日を歩いてみる
  // onlyOrder の並びは、この関数だけが決める(手で並べ替えた時も同じ。だから時刻の決まった予定は動かない)
  function walkDay(movable, fixed, o) {
    const s = o.s, fx = fixed.slice().sort((a, b) => toMin(a.time) - toMin(b.time)), steps = [];
    let t = o.now, at = o.me || null, last = -1, lateAny = 0;
    const put = it => {
      const L = leg(at, it, s, o.picks), arrive = t + (L && !L.far ? L.mins : 0);
      let start = arrive;
      if (isFixed(it)) { start = toMin(it.time); lateAny += Math.max(0, arrive - start); }
      else if (it.kind === 'lunch' && arrive < LUNCH[0]) start = LUNCH[0];
      const dur = isFixed(it) && it.end ? toMin(it.end) - toMin(it.time) : stayOf(it, s);
      steps.push({ id: it.id, it, leg: L, arrive, start, end: start + dur, wait: Math.max(0, start - arrive), late: isFixed(it) ? Math.max(0, arrive - toMin(it.time)) : 0 });
      t = Math.max(t, start + dur);
      if (hasPlace(it)) { at = it; last = steps.length - 1; }
    };
    const rest = movable.slice();
    while (rest.length || fx.length) {
      const m = rest[0], f = fx[0];
      if (!m) { put(fx.shift()); continue; }
      if (!f) { put(rest.shift()); continue; }
      const L = leg(at, m, s, o.picks), arr = t + (L && !L.far ? L.mins : 0), st = m.kind === 'lunch' ? Math.max(arr, LUNCH[0]) : arr;
      const L2 = leg(m, f, s, o.picks) || (hasPlace(f) ? null : { mins: 0 });
      if (st + stayOf(m, s) + (L2 && !L2.far ? L2.mins : 0) <= toMin(f.time)) put(rest.shift()); else put(fx.shift());
    }
    // 帰宅の見込み: 場所のある最後の予定から家まで(そのあとの「〜が来る」のような場所のない予定は、家にいる前提)
    let back = null, home = null;
    if (hasPlace(o.home) && last >= 0) { home = leg(steps[last].it, o.home, s, o.picks); if (!home.far) back = steps[last].end + home.mins; }
    const legs = steps.map(x => x.leg).concat(home).filter(Boolean);
    return { steps, home, back, rides: legs.filter(l => !l.far && l.mode !== 'walk').length, late: lateAny };
  }
  // エリア分け: 歩いて20分以内でつながる所を同じ番号に(今いる所も入れる)
  function areas(points) {
    const id = points.map((_, i) => i), find = i => id[i] === i ? i : (id[i] = find(id[i]));
    points.forEach((a, i) => points.forEach((b, j) => { if (j > i && walkMins(meters(a, b)) <= AREA_WALK) id[find(j)] = find(i); }));
    return points.map((_, i) => find(i));
  }
  function problems(day, o, area) {
    const s = day.steps, ids = s.map(x => x.it), out = { cafeFirst: false, lunchOut: 0, backAndForth: 0 };
    const lunch = ids.findIndex(x => x.kind === 'lunch'), cafe = ids.findIndex(x => x.kind === 'cafe' && !isFixed(x));
    out.cafeFirst = lunch >= 0 && cafe >= 0 && cafe < lunch;
    s.forEach(x => { if (x.it.kind === 'lunch' && !isFixed(x.it)) out.lunchOut += Math.max(0, x.end - LUNCH[1]); });
    let cur = area ? area.get('me') : null; const left = new Set();
    s.forEach(x => {
      if (!area || !hasPlace(x.it) || isFixed(x.it)) return;
      const a = area.get(x.id);
      if (a === cur) return;
      if (cur != null) left.add(cur);
      if (left.has(a)) out.backAndForth++;
      cur = a;
    });
    return out;
  }
  function cost(day, o, area) {
    let c = 0; const n = day.steps.length, p = problems(day, o, area);
    day.steps.forEach((x, i) => {
      if (x.leg && !x.leg.far) c += x.leg.mins * (1 + (n - i) * 0.08) + (x.leg.mode === 'walk' ? 0 : o.s.ride);   // 近い順に寄せる重み + 乗り物の重み
      c += x.wait && !isFixed(x.it) ? x.wait : 0;
      c += x.late * 80;
      if (o.rules.meal && x.it.kind === 'lunch' && !isFixed(x.it) && x.start > 705 && x.start < 765) c += 6;   // 正午前後は少しだけ避ける(混雑のデータはない)
    });
    if (day.home && !day.home.far) c += day.home.mins * 0.5 + (day.home.mode === 'walk' ? 0 : o.s.ride * 0.5);
    if (o.rules.meal) c += (p.cafeFirst ? 20000 : 0) + p.lunchOut * 60;
    if (o.rules.area) c += p.backAndForth * 400;
    if (o.s.backBy != null && day.back != null) c += Math.max(0, day.back - o.s.backBy) * 3;
    return c;
  }
  // 近い順だけ(決まりなし)。わざと壊す試しと比べる用
  function nearest(mov, o) {
    const rest = mov.slice(), out = []; let at = o.me;
    while (rest.length) {
      let k = 0; if (hasPlace(at)) rest.forEach((x, i) => { if (meters(at, x) < meters(at, rest[k])) k = i; });
      at = rest[k]; out.push(...rest.splice(k, 1));
    }
    return out;
  }
  function best(mov, fixed, o, area) {
    let top = null;
    const see = arr => { const d = walkDay(arr, fixed, o), c = cost(d, o, area); if (!top || c < top.c - 1e-9) top = { c, arr, d }; };
    if (mov.length <= 7) {      // 7件(5,040通り)までは全部試す
      const go = (cur, rest) => { if (!rest.length) return see(cur); rest.forEach((x, i) => go([...cur, x], rest.filter((_, j) => j !== i))); };
      go([], mov);
      return top;
    }
    // 多い時: 近い順と今の順から始めて、1件ずつ動かす・入れかえるを、良くならなくなるまで
    for (const seed of [nearest(mov, o), mov.slice()]) {
      let cur = seed, c = cost(walkDay(cur, fixed, o), o, area), moved = true;
      while (moved) {
        moved = false;
        for (let i = 0; i < cur.length; i++) for (let j = 0; j < cur.length; j++) {
          if (i === j) continue;
          const mv = cur.slice(); mv.splice(j, 0, ...mv.splice(i, 1));
          const sw = cur.slice(); [sw[i], sw[j]] = [sw[j], sw[i]];
          for (const t of [mv, sw]) { const k = cost(walkDay(t, fixed, o), o, area); if (k < c - 1e-9) { cur = t; c = k; moved = true; } }
        }
      }
      see(cur);
    }
    return top;
  }
  function split(items, o) {
    const far = it => hasPlace(it) && hasPlace(o.me) && meters(o.me, it) > FAR_M;
    return { fixed: items.filter(x => !x.status && isFixed(x)), mov: items.filter(x => !idle(x) && !isFixed(x) && !far(x)), out: items.filter(x => idle(x) || (!isFixed(x) && far(x))) };
  }
  // 済み・保留・計算に入れない物は、今の何番目かを動かさず、空いた所に新しい順を入れる
  function weave(items, out, seq) { const keep = new Set(out.map(x => x.id)), q = seq.slice(); return items.map(x => keep.has(x.id) ? x : q.shift()); }
  const ready = o => ({ rules: { meal: true, area: true }, picks: {}, ...o, s: o.s || settings(o.conds) });
  // 今の並びのまま1日を見積もる(リストの時刻・手で並べ替えた後)。時刻の決まった予定は時刻の位置に戻る
  function look(items, opt) {
    const o = ready(opt), { fixed, mov, out } = split(items, o), day = walkDay(mov, fixed, o);
    return { ...day, items: weave(items, out, day.steps.map(x => x.it)) };
  }
  // お任せ順。items は変えない(画面は［この順にする］を押すまで、返した案を見せるだけ)
  function plan(items, opt) {
    const o = ready(opt), now = look(items, o), { fixed, mov, out } = split(items, o);
    const pts = mov.filter(hasPlace), g = areas((hasPlace(o.me) ? [o.me] : []).concat(pts)), k = hasPlace(o.me) ? 1 : 0;
    const area = new Map(pts.map((p, i) => [p.id, g[i + k]])); if (k) area.set('me', g[0]);
    const b = opt.nearestOnly ? (a => ({ arr: a, d: walkDay(a, fixed, o) }))(nearest(mov, o)) : best(mov, fixed, o, area);
    const day = b ? b.d : walkDay([], fixed, o), list = weave(items, out, day.steps.map(x => x.it));
    const no = new Map(items.map((x, i) => [x.id, i + 1]));
    const r = { ...day, items: list, from: list.filter(x => !out.includes(x)).map(x => no.get(x.id)), ridesBefore: now.rides, backBefore: now.back, problems: problems(day, o, area), backBy: o.s.backBy, fits: true, drop: [] };
    if (o.s.backBy != null && day.back != null && day.back > o.s.backBy) {
      r.fits = false;
      // 最後の店から1つずつ外して、収まる所を探す
      const arr = b.arr.slice(), drop = [];
      while (arr.length) {
        drop.unshift(arr.pop());
        const d = walkDay(arr, fixed, o);
        if (d.back == null || d.back <= o.s.backBy) { r.drop = drop.map(x => x.id); r.dropBack = d.back; break; }
      }
    }
    return r;
  }
  root.Jun = { STAY, LUNCH, meters, walkMins, trainMins, carMins, toMin, toHM, settings, leg, look, plan, stayOf, isFixed, hasPlace, FAR_M, idle };
})(typeof module === 'object' && module.exports ? module.exports : window);
