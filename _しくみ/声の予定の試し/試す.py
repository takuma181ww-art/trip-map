#!/usr/bin/env python3
"""声の予定の試し(2026-12-23 Takuさん「基本ファミリー・札をタップで切替・エア東京と言ったら住所まで」)

index.html を Chrome で動かし、作り物のカレンダーと場所検索で見る(本物の Google には行かない)。
コミット前の点検(機能の一覧.json の「ほかの点検」)から動く。手で: python3 _しくみ/声の予定の試し/試す.py [ほかの index.html]
node か Chrome がない Mac では飛ばす(知らせだけ)。
"""
import http.server
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

here = Path(__file__).resolve().parent
top = here.parent.parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else top / "index.html"
chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node = shutil.which("node") or "/opt/homebrew/bin/node"
if not Path(chrome).exists() or not Path(node).exists():
    print("声の予定の試し: 飛ばした(Chrome か node がない)")
    sys.exit(0)
page = top / ".__声の予定の試し.html"
subprocess.run([node, str(here / "声の予定の試し.js"), str(src), str(page)], check=True)


result = []
done = threading.Event()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(top), **k)

    def do_POST(self):
        result.append(self.rfile.read(int(self.headers["Content-Length"])).decode())
        self.send_response(204)
        self.end_headers()
        done.set()

    def log_message(self, *a):
        pass


srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=srv.serve_forever, daemon=True).start()
prof = tempfile.mkdtemp(prefix="voice-check-")
p = subprocess.Popen([chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={prof}", "--window-size=430,900",
                      "--remote-debugging-port=0",   # これがないと、開いた所ですぐ終わる
                      f"http://127.0.0.1:{srv.server_address[1]}/{page.name}"],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    done.wait(50)
finally:
    p.terminate()   # この試しが開いた Chrome だけ
    p.wait(10)
    srv.shutdown()
    page.unlink(missing_ok=True)   # この試しが作った一時のページだけ
    shutil.rmtree(prof, ignore_errors=True)

if not result:
    print("声の予定の試し: 結果が出ませんでした(ページが動いていない)")
    sys.exit(1)
rows = result[0].split("\n")
ng = [x for x in rows if x.startswith("NG")]
if ng or "-v" in sys.argv or len(sys.argv) > 1:
    print("\n".join(rows))
print(f"声の予定の試し: {'NG ' + str(len(ng)) + ' 件' if ng else '全部 OK'}({sum(x[:2] in ('OK', 'NG') for x in rows)} 項目)")
sys.exit(1 if ng else 0)
