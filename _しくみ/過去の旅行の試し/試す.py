#!/usr/bin/env python3
"""過去の旅行の試し(2026-12-25)。タクの決まり: 旅行のタブで、過去の旅行は絶対に残す。デザインは変えてもよいが、内容は同じにする

見ること(1つでも NG なら終わりの番号が 1 = コミットが止まる)
1. データ: 終わった旅行が、控え.json(正しい中身の写し)と同じか。旅行・日・予定が減っていないか、名前・時刻・説明が変わっていないか
2. 画面: 旅行タブの切りかえに終わった旅行が全部出るか。全部の日で、予定の数・名前・時刻・説明が控えと合うか(Chrome で本当に開く)
3. 印: 前の版(7a08e56)で付けた「行けた・行けなかった」が、今の版でそのまま出るか
class や並べ方は見ない(字と、字のまとまりだけを見る)。デザインを変えてもそのまま使える

使い方: python3 -I 試す.py [--元 <フォルダ>] [--全部]
  --控えを足す … 新しく終わった旅行を控えに足す(前からある控えは変えない)
  旅行の中身を直した時は、タクの OK をもらってから、控え.json の同じ所も直す
Chrome か node がない Mac では 1 だけ見る。わざと壊す試しは 壊す試し.py"""
import datetime, http.server, json, mimetypes, os, pathlib, shutil, subprocess, sys, tempfile, threading, urllib.parse
HERE = pathlib.Path(__file__).resolve().parent; TOP = HERE.parents[1]; MAE = "7a08e56"
A = sys.argv[1:]; ROOT = pathlib.Path(A[A.index("--元") + 1]).resolve() if "--元" in A else TOP
HIKAE = HERE / "控え.json"
KYOU = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=9)).date().isoformat()
owatta = lambda t: (t.get("end") or t["start"]) < KYOU
ng = []

def git(p):
    r = subprocess.run(["git", "-C", str(TOP), "show", p], capture_output=True)
    return r.stdout.decode() if r.returncode == 0 else None
def file(p):
    f = ROOT / p
    return f.read_text() if f.is_file() else None
def yomu(get):
    """終わった旅行を {id: {name, start, end, days: [day1, day2 …]}} で読む"""
    out = {}
    for t in json.loads(get("data/trips.json") or '{"trips": []}').get("trips", []):
        if not owatta(t): continue
        days = []
        while (s := get(f"data/trips/{t['id']}/day{len(days) + 1}.json")) is not None: days.append(json.loads(s))
        out[t["id"]] = {"name": t["name"], "start": t["start"], "end": t.get("end") or t["start"], "days": days}
    return out
def kuraberu(tid, a, b):
    """a = あるべき中身・b = 今の中身。違う所を文で返す"""
    if b is None: return [f"旅行「{a['name']}」({tid})が data/trips.json にない"]
    x = [f"旅行「{a['name']}」の {k} が変わった: {a[k]} → {b[k]}" for k in ("name", "start", "end") if a[k] != b[k]]
    if len(a["days"]) != len(b["days"]): x.append(f"「{a['name']}」の日の数が違う: {len(a['days'])} → {len(b['days'])}")
    for n, (d, e) in enumerate(zip(a["days"], b["days"]), 1):
        key = lambda i: (i.get("time", ""), i["name"]); p, q = {key(i): i for i in d["items"]}, {key(i): i for i in e["items"]}
        x += [f"{n}日目から予定が消えた(または名前・時刻が変わった): {k[0]} {k[1]}" for k in p if k not in q]
        x += [f"{n}日目に控えにない予定がある: {k[0]} {k[1]}" for k in q if k not in p]
        x += [f"{n}日目「{k[1]}」の {f} が変わった" for k in p if k in q for f in sorted({*p[k], *q[k]}) if p[k].get(f) != q[k].get(f)]
        if len(d["items"]) != len(e["items"]): x.append(f"{n}日目の予定の数が違う: {len(d['items'])} → {len(e['items'])}")
        elif list(p) != list(q) and set(p) == set(q): x.append(f"{n}日目の予定の順番が変わった")
        x += [f"{n}日目の {f} が変わった" for f in ("title", "date") if d.get(f) != e.get(f)]
    return x

hikae = json.loads(HIKAE.read_text()) if HIKAE.is_file() else {}
ima = yomu(file)
if "--控えを足す" in A:
    new = {k: v for k, v in ima.items() if k not in hikae}
    HIKAE.write_text(json.dumps({**hikae, **new}, ensure_ascii=False, indent=1) + "\n"); print("控えに足した:", "・".join(v["name"] for v in new.values()) or "なし"); sys.exit(0)
if not hikae: ng.append("控え.json がないか空")
# 控えがまだない旅行は、1つ前のコミットの中身と比べる(ほかの自動のコミットは止めず、知らせだけ出す)
moto = {**yomu(lambda p: git("HEAD:" + p)), **hikae}
for k in ima:
    if k not in hikae: print(f"知らせ: 終わった旅行「{ima[k]['name']}」の控えがまだない。python3 _しくみ/過去の旅行の試し/試す.py --控えを足す")
for k, v in moto.items(): ng += kuraberu(k, v, ima.get(k))
matsu = {**ima, **moto}   # 画面に出るはずの中身

class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p = urllib.parse.unquote(self.path.split("?")[0]).lstrip("/") or "index.html"; f = (ROOT / p).resolve()
        if p == "mae.html": b = (git(MAE + ":index.html") or "").encode()
        elif (p in ("index.html", "manifest.json", "icon.svg") or p.startswith(("data/", "nichijo/", "list/"))) and f.is_relative_to(ROOT) and f.is_file(): b = f.read_bytes()
        else: self.send_error(404); return
        t = mimetypes.guess_type(p)[0] or "application/octet-stream"; self.send_response(200)
        self.send_header("Content-Type", t + ("; charset=utf-8" if t.startswith(("text", "application/j")) else "")); self.send_header("Content-Length", str(len(b))); self.send_header("Cache-Control", "no-store"); self.end_headers()
        try: self.wfile.write(b)
        except (BrokenPipeError, ConnectionResetError): pass
    def log_message(self, *a): pass

print("\n".join("NG  データ: " + x for x in ng) or f"OK  データ: 終わった旅行 {len(moto)} 件が控えと同じ({'・'.join(str(len(d['items'])) for v in moto.values() for d in v['days'])} 件)")
node = shutil.which("node") or "/opt/homebrew/bin/node"; bad = bool(ng)
if pathlib.Path(node).exists() and pathlib.Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome").exists():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory() as tmp:
        m = pathlib.Path(tmp) / "matsu.json"; m.write_text(json.dumps(matsu, ensure_ascii=False))
        try: r = subprocess.run([node, str(HERE / "画面.js"), f"http://127.0.0.1:{srv.server_port}/", str(m)], capture_output=True, text=True, timeout=300); code, t = r.returncode, r.stdout + r.stderr
        except subprocess.TimeoutExpired as e: code, t = 1, (e.stdout or b"").decode() + "\nNG  5分たっても終わらない"
    srv.shutdown(); bad |= code != 0; L = [l for l in t.splitlines() if l.strip()]
    print("\n".join(L if "--全部" in A or (code and not any(l.startswith("NG") for l in L)) else [l for l in L[:-1] if l.startswith("NG")] + L[-1:]))
else: print("画面の点検: 飛ばした(Chrome か node がない)")
print("過去の旅行の試し:", "NG" if bad else "OK"); sys.exit(1 if bad else 0)
