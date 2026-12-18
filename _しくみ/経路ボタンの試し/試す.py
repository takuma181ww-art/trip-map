#!/usr/bin/env python3
"""経路ボタンの試し(2026-12-18 Takuさん「どの予定カードにも、今いる所から行くボタンを」)

index.html を iPhone の大きさ(430x932)の Chrome で実際に描き、12/19 の日常の4枚のカードすべてで
今いる所からの 🚗 経路・🚇 電車・地図が「カードの中をスクロールしないで見える所」にあるかを見る。
2枚目以降の「前の予定から」も残っているか(両方並ぶ)も見る。だめならコミットを止める。
文字の一致の点検(経路ボタンの点検.py)はボタンが「ある」かしか見ず、カードの下に押し出されて見えないのを見落としたため、これを足した。
コミット前の点検(機能の一覧.json の「ほかの点検」)から動く。手で動かす時: python3 _しくみ/経路ボタンの試し/試す.py
node か Chrome がない Mac では飛ばす(知らせだけ)。
"""
import http.server
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

here = Path(__file__).resolve().parent
top = here.parent.parent
chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node = shutil.which("node") or "/opt/homebrew/bin/node"
if not Path(chrome).exists() or not Path(node).exists():
    print("経路ボタンの試し: 飛ばした(Chrome か node がない)")
    sys.exit(0)

page = top / ".__経路ボタンの試し.html"
subprocess.run([node, str(here / "経路ボタンの試し.js"), str(top / "index.html"), str(page)], check=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(top), **k)

    def log_message(self, *a):
        pass


srv = socketserver.TCPServer(("127.0.0.1", 0), Quiet)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
prof = tempfile.mkdtemp(prefix="route-check-")
try:
    r = subprocess.run([chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={prof}", "--window-size=430,932",
                        "--virtual-time-budget=6000", "--dump-dom",
                        f"http://127.0.0.1:{port}/{page.name}?mode=daily&date=2026-12-19"],
                       capture_output=True, text=True, timeout=90)
    out = r.stdout
finally:
    srv.shutdown()
    page.unlink(missing_ok=True)   # この試しが作った一時のページだけ
    shutil.rmtree(prof, ignore_errors=True)

m = re.search(r'<pre id="mt">RESULT\n([\s\S]*?)\nEND', out)
if not m:
    print("経路ボタンの試し: だめ(ページが結果を出さなかった。index.html にエラーがないか見る)")
    sys.exit(1)
lines = m.group(1).replace("&amp;", "&").splitlines()
ng = [x for x in lines if x.startswith("NG")]
if ng:
    print("経路ボタンの試し: だめ(見たのは index.html の cardHtml。今いる所からのボタンは、どのカードでも「出る時刻」「前の予定から」より上に置く)")
    for x in ng:
        print("  - " + x)
    sys.exit(1)
print(f"経路ボタンの試し: OK({len(lines)}項目・4枚のカードすべてでスクロールなしで見える)")
