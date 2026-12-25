#!/usr/bin/env python3
"""日常の新しい画面の試し(2026-12-25)。見本のカレンダーを自分で配り(空いている番号)、部分1〜11(見本のカレンダー)と k1〜k9(書き込み・奥さんの端末・アプリの中・画面の幅。にせの Google)× 幅393・430 を並べて動かす。
使い方: python3 -I 試す.py [部分…]。NG が1つでもあれば終わりの番号が1。NG の行と最後の数だけ出す(--全部 で全部の行)。--ipad は iPad mini の幅744・1133。node か Chrome がない Mac では飛ばす"""
import os, pathlib, shutil, socket, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).resolve().parent
node = shutil.which("node") or "/opt/homebrew/bin/node"
if not pathlib.Path(node).exists() or not pathlib.Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome").exists():
    print("日常画面の試し: 飛ばした(Chrome か node がない)"); sys.exit(0)
bubun = [a for a in sys.argv[1:] if a.lstrip("k").isdigit()] or [*(f"k{n}" for n in (5, 9, 7, 4, 3, 2, 8, 1, 6)), *(str(n) for n in range(1, 12))]; zenbu = "--全部" in sys.argv; haba = ("744", "1133") if "--ipad" in sys.argv else ("393", "430")
with socket.socket() as s: s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
srv = subprocess.Popen([sys.executable, "-I", str(HERE / "配る.py"), str(port)])
base = f"http://127.0.0.1:{port}/"
def one(x):
    try: r = subprocess.run([node, str(HERE / ("書き込みの試し.js" if x[0][0] == "k" else "画面の試し.js")), *x], env={**os.environ, "BASE": base}, capture_output=True, text=True, timeout=240); return x, r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired as e: return x, 1, (e.stdout or b"").decode() + "\nNG  4分たっても終わらない"
try:
    for _ in range(50):
        try: urllib.request.urlopen(base + "manifest.json", timeout=2); break
        except Exception: time.sleep(.1)
    with ThreadPoolExecutor(4) as ex: out = list(ex.map(one, [(b, w) for w in haba for b in bubun] + ([("k8", "744"), ("k8", "1133")] if len(sys.argv) == 1 else [])))
finally: srv.terminate()
k = subprocess.run([node, str(HERE / "計算の試し.js")], capture_output=True, text=True, timeout=60)   # 並び順と聞き取りの計算だけ
print("\n".join(l for l in (k.stdout + k.stderr).splitlines() if zenbu or l.startswith("NG")) or "計算の試し: 全部 OK")
bad = int(k.returncode != 0)
for x, code, t in out:
    bad += code != 0; L = [l for l in t.splitlines() if l.strip()]
    print("\n".join(L if zenbu else [l for l in L[:-1] if l.startswith("NG")] + L[-1:]))
print("日常画面の試し:", "NG" if bad else "OK"); sys.exit(1 if bad else 0)
