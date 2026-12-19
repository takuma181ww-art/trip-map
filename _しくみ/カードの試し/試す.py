#!/usr/bin/env python3
"""カードの試し(2026-12-19 Takuさん「日常タブのカードは下が切れて見えない。行けたボタンも旅行タブと同じに」)

index.html を Chrome で実際に描き、カードをアプリの日常と同じ低さ(230px)にして、旅行と日常の両方で見る:
- 旅行と日常で同じ種類のボタン(🚗 経路・🚇 電車・地図・🚶 徒歩・✓ 行けた・保留/行けなかった)がある
- ✓ 行けた・保留はスクロールしなくても見える/一番下まで送ると最後まで見える/続きがあれば「下に続き」の印
- 近い所は 🚶 徒歩がいちばん目立ち、🚗 経路も残る/過ぎた予定は「行けた?」で後ろに並ぶ/行けたを押すと上の数が増える
- 「あるはずのボタン」(下の MUST)が1つでも消えたら止める(直す前と後のボタンの一覧を比べる代わり)
コミット前の点検(機能の一覧.json の「ほかの点検」)から動く。手で動かす時: python3 _しくみ/カードの試し/試す.py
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
    print("カードの試し: 飛ばした(Chrome か node がない)")
    sys.exit(0)

page = top / ".__カードの試し.html"
subprocess.run([node, str(here / "カードの試し.js"), str(top / "index.html"), str(page)], check=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(top), **k)

    def log_message(self, *a):
        pass


srv = socketserver.TCPServer(("127.0.0.1", 0), Quiet)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
prof = tempfile.mkdtemp(prefix="card-check-")
try:
    r = subprocess.run([chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={prof}", "--window-size=430,760",
                        "--virtual-time-budget=6000", "--dump-dom",
                        f"http://127.0.0.1:{port}/{page.name}"],
                       capture_output=True, text=True, timeout=90)
    out = r.stdout
finally:
    srv.shutdown()
    page.unlink(missing_ok=True)   # この試しが作った一時のページだけ
    shutil.rmtree(prof, ignore_errors=True)

# 12/19 に直す前(旅行・日常)から両方にあったボタン+12/19 に足した 🚶 徒歩。ここから消えたら止める
MUST = {"dir:driving", "dir:transit", "地図", "visit:done", "visit:skip", "dir:walking"}
m = re.search(r'<pre id="mt">RESULT\n([\s\S]*?)\nEND', out)
if not m:
    print("カードの試し: だめ(ページが結果を出さなかった。index.html にエラーがないか見る)")
    sys.exit(1)
lines = m.group(1).replace("&amp;", "&").splitlines()
ng = [x for x in lines if x.startswith("NG")]
for x in lines:
    if x.startswith("BUTTONS "):
        mode, got = x.split(" ", 2)[1:]
        lost = MUST - set(got.split(","))
        if lost:
            ng.append(f"NG  {mode}: 前からあるボタンが消えた … {', '.join(sorted(lost))}")
if ng:
    print("カードの試し: だめ(見たのは index.html の cardHtml・visitHtml・walkFirst。旅行と日常は同じ部品を使う)")
    for x in ng:
        print("  - " + x)
    sys.exit(1)
checks = [x for x in lines if x.startswith("OK")]
print(f"カードの試し: OK({len(checks)}項目・旅行と日常で同じボタン・下まで見える)")
