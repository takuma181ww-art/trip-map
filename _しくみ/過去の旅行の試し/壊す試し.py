#!/usr/bin/env python3
"""過去の旅行の試しが、本当に止めるかの試し(2026-12-25)。写しを作ってわざと壊す。本物のファイルは変えない
使い方: python3 -I 壊す試し.py(全部並べて1分ほど)。点検そのものを直した時に動かす"""
import json, pathlib, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).resolve().parent; TOP = HERE.parents[1]; K = "data/trips/2026-11-korea/"
def ji(p, a, b):   # 字の入れかえ。目印が1つでなければ止まる
    s = p.read_text(); assert s.count(a) == 1, f"目印が1つでない: {a}"; p.write_text(s.replace(a, b))
def jd(p, f): d = json.loads(p.read_text()); f(d); p.write_text(json.dumps(d, ensure_ascii=False))
H = "function cardHtml(it, i) {"
# まるで違うデザイン: 縦の表・別の class・別の要素・たたんであって名前を押すと説明が開く
BETSU = H + """ if (!DAILY) return `<details class="card" data-i="${i}" ${i ? '' : 'open'}><summary><i>${esc(it.name)}</i> <u>${hm(it.time)}${it.type === 'move' ? '〜' + hm(it.end) : ''}</u></summary><section>${esc(it.memo || '')}<hr>${esc(it.note || '')}${(it.stations || []).map(s => '<p>' + esc(s.name) + '</p>').join('')}</section>${visitHtml(it, i)}</details>`;"""
T = [  # 名前, 壊し方, NG になるはずか, NG の文に入るはずの字
    ("壊さない", lambda r: None, False, ""),
    ("(a) trips.json から韓国を外す", lambda r: jd(r / "data/trips.json", lambda d: d["trips"].clear()), True, "切りかえに"),
    ("(b) 3日目の予定を1件落とす", lambda r: jd(r / K / "day3.json", lambda d: d["items"].pop(4)), True, "3日目"),
    ("(c) 2日目の説明を1つ空にする", lambda r: jd(r / K / "day2.json", lambda d: d["items"][0].update(memo="")), True, "2日目"),
    ("(d) 4日目のファイルを消す", lambda r: (r / K / "day4.json").unlink(), True, "日の数"),
    ("(e) 画面: 終わった旅行を切りかえに出さない", lambda r: ji(r / "index.html", "(past.length ?", "(false ?"), True, "切りかえに"),
    ("(f) 画面: カードに説明を出さない", lambda r: ji(r / "index.html", '<div class="memo">${memoHtml(it.memo)}</div>', ""), True, "出ない字"),
    ("(g) 画面: 時刻を出さない", lambda r: ji(r / "index.html", "it.time ? hm(it.time) : DAILY", "it.time ? '' : DAILY"), True, "出ない字"),
    ("(h) 印の保存場所の名前を変える", lambda r: ji(r / "index.html", "const VISIT_KEY = 'trip-visits'", "const VISIT_KEY = 'trip-visits2'"), True, "印が今の版で出る"),
    ("(i) デザインだけ変える(内容は同じ)", lambda r: ji(r / "index.html", H, BETSU), False, ""),
]
def one(x):
    na, kowasu, ng, fumi = x
    with tempfile.TemporaryDirectory() as t:
        r = pathlib.Path(t) / "写し"; r.mkdir()
        for x in ("index.html", "manifest.json", "icon.svg"): shutil.copy(TOP / x, r / x)
        for x in ("data", "nichijo", "list"): shutil.copytree(TOP / x, r / x)
        kowasu(r); p = subprocess.run([sys.executable, "-I", str(HERE / "試す.py"), "--元", str(r)], capture_output=True, text=True)
    o = p.stdout + p.stderr; L = [l for l in o.splitlines() if l.startswith("NG")]
    yoi = (p.returncode == 1 and any(fumi in l for l in L)) if ng else p.returncode == 0
    return yoi, (f"{'OK' if yoi else 'だめ'}  {na} → {'NG で止まった' if p.returncode else '通った'}" + "".join("\n      " + l[:170] for l in L[:4]) + ("" if yoi else "\n" + o[-1500:]))
warui = 0
with ThreadPoolExecutor(len(T)) as ex:
    for yoi, t in ex.map(one, T): warui += not yoi; print(t, flush=True)
print("壊す試し:", "だめ" if warui else "全部 OK"); sys.exit(1 if warui else 0)
