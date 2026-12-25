#!/usr/bin/env python3
"""日常画面を、見本のカレンダーつきで、この Mac の中(127.0.0.1)だけに配る。
使い方: python3 配る.py [番号=9145]。/ = 今の版(見本つき) /mae.html = 前の版(7a08e56・見本つき) /nama.html = 見本なしの今の版
出すのは Git に入っているファイルだけ(鍵や設定は出ない)。止め方: 起動した番号を kill"""
import http.server, mimetypes, pathlib, subprocess, sys, urllib.parse
HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parents[1]; MAE = "7a08e56"
git = lambda *a: subprocess.run(["git", "-C", str(ROOT), "-c", "core.quotepath=off", *a], capture_output=True, check=True).stdout
OK = {f for f in git("ls-files", "-z", "--", "index.html", "data", "list", "nichijo", "*.png", "manifest.json", "stock.enc").decode().split("\0") if f and "/." not in f and not f.startswith("ios/")}
MAE_HTML = git("show", MAE + ":index.html").decode()
def page(t): return t.replace("<head>", "<head><script>\n" + (HERE / "見本.js").read_text() + "\n</script>", 1)
class H(http.server.BaseHTTPRequestHandler):
    timeout = 20
    def do_GET(self):
        p = urllib.parse.unquote(self.path.split("?")[0]).lstrip("/") or "index.html"
        now = lambda: (ROOT / "index.html").read_text()
        if p == "index.html":
            t = now()
            if "tomeru=1" in self.path: t = t.replace("const CAL_WRITE = true;", "const CAL_WRITE = false;", 1)   # 元栓を閉めた時の画面を見る
            b = page(t).encode()
        elif p == "nama.html": b = now().encode()
        elif p == "mae.html": b = page(MAE_HTML).encode()
        elif p in OK: b = (ROOT / p).read_bytes()
        else: self.send_error(404); return
        t = mimetypes.guess_type(p)[0] or "application/octet-stream"
        self.send_response(200)
        for k, v in (("Content-Type", t + ("; charset=utf-8" if t.startswith(("text", "application/j")) else "")), ("Content-Length", str(len(b))), ("Cache-Control", "no-store"), ("X-Robots-Tag", "noindex")): self.send_header(k, v)
        self.end_headers()
        try: self.wfile.write(b)
        except (BrokenPipeError, ConnectionResetError): pass   # 試しの Chrome が先にページを閉じた
    def log_message(self, *a): pass
if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 9145), H).serve_forever()
