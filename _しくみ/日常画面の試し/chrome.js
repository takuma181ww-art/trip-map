// Chrome を直に動かす道具(試しと画像で使う)
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 声は本物のマイクを使わず、聞き取りの結果を差しこむ
const PRE = `window.webkitSpeechRecognition = class { start(){ window.__sr = this; window.__srs = (window.__srs || 0) + 1; } stop(){ this.onend && this.onend(); } abort(){} }; window.SpeechRecognition = undefined;
 window.__say = (t, last) => { __sr.onresult({ results: [[{ transcript: t }]] }); if (last) __sr.onend(); };`;
module.exports = async function (BASE, W, H, kowasu) {
  const dir = fs.mkdtempSync(path.join(process.env.CLAUDE_JOB_DIR ? process.env.CLAUDE_JOB_DIR + '/tmp' : os.tmpdir(), 'chrome-'));
  const ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--hide-scrollbars', '--lang=ja', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws0 = await new Promise((r, j) => { let b = ''; ch.stderr.on('data', d => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => j(new Error('Chrome が始まらない')), 20000); });
  const tab = (await (await fetch(`http://127.0.0.1:${new URL(ws0).port}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  const api = {}; let id = 0; const wait = new Map(), reqs = [], errs = [], broke = {};
  const send = (method, params = {}) => new Promise((r, j) => { wait.set(++id, [r, j]); ws.send(JSON.stringify({ id, method, params })); });
  const kaesu = (d, code, body, type = 'application/json') => send('Fetch.fulfillRequest', { requestId: d.requestId, responseCode: code, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type, *' }, { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' }, { name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') });
  ws.onmessage = async m => {
    const d = JSON.parse(m.data);
    if (d.id) { const [r, j] = wait.get(d.id); wait.delete(d.id); d.error ? j(new Error(d.error.message)) : r(d.result); }
    if (d.method === 'Network.requestWillBeSent') reqs.push([d.params.request.method, d.params.request.url]);
    if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    if (d.method === 'Fetch.requestPaused') {
      const u = d.params.request.url;
      const g = api.google && !u.startsWith(BASE) && api.google(d.params.request);      // にせの Google(書き込みの試し.js)。{ code, body } か { kireta: 1 }(通信切れ)を返す
      if (g) { await sleep(g.ms || 0); (g.kireta ? send('Fetch.failRequest', { requestId: d.params.requestId, errorReason: 'InternetDisconnected' }) : kaesu(d.params, g.code, g.body, g.type)).catch(() => {}); return; }
      if (u.startsWith(BASE)) {                                  // わざと壊した版を渡す
        let t = await (await fetch(u)).text(); const f = Object.keys(kowasu).find(k => new URL(u).pathname.endsWith(k));
        for (const [a, b] of kowasu[f] || []) { if (t.split(a).length !== 2) console.log('NG  壊す目印が1つでない: ' + a); broke[f] = 1; t = t.replace(a, () => b); }
        kaesu(d.params, 200, t, f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8');
      } else kaesu(d.params, 200, '[]');                         // 無料の地図の検索・Google は固定の返事(くり返し聞かない)
    }
  };
  for (const m of ['Page.enable', 'Runtime.enable', 'Network.enable']) await send(m);
  await send('Fetch.enable', { patterns: ['https://nominatim.openstreetmap.org/*', 'https://*.googleapis.com/*', 'https://accounts.google.com/*', ...Object.keys(kowasu || {}).map(k => BASE + '*' + k + '*')].map(urlPattern => ({ urlPattern })) });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: PRE + `;{ const f = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (o) { return f.call(this, typeof o === 'object' ? { ...o, behavior: 'instant' } : o); }; }` });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const J = JSON.stringify;
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(e.slice(0, 120) + ' → ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const until = async (e, ms = 8000) => { for (let t = Date.now(); Date.now() - t < ms;) { try { if (await ev(e)) return true; } catch (x) {} await sleep(60); } return false; };
  const sel = s => s.startsWith('js:') ? s.slice(3) : `document.querySelector(${J(s)})`;
  const box = async s => { const b = await ev(`(() => { const e = ${sel(s)}; if (!e) return null; const v = e.getBoundingClientRect(); if (v.top < 0 || v.bottom > innerHeight || !e.contains(document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2))) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, t = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, hit: !!t && (e.contains(t) || t.contains(e)), by: t && (t.id || t.className || t.tagName) }; })()`); if (!b) throw new Error('ない: ' + s); return b; };
  const at = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(110); };
  const tap = async s => { await until(`!!${sel(s)}`, 10000); let a = await box(s), b; for (let i = 0; i < 25; i++) { await sleep(60); b = await box(s); if (a && b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1) break; a = b; }   /* 送っている途中は、人と同じように止まってから押す */ if (!b.hit || !b.w) throw new Error(`押せない: ${s}(上に ${b.by})`); await at(b.x, b.y); };
  const finger = async (x1, y1, x2, y2) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] }); for (let i = 1; i <= 8; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 8, y: y1 + (y2 - y1) * i / 8 }] }); await sleep(16); } await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(200); };
  const btn = (t, scope = 'body') => `js:[...document.querySelectorAll(${J(scope)} + ' button, ' + ${J(scope)} + ' a')].find(b => b.offsetWidth && b.textContent.trim().includes(${J(t)}))`;
  const text = (s = 'body') => ev(`(${sel(s)})?.innerText || ''`);
  const nav = async (p = '') => { await send('Page.navigate', { url: BASE + p }); await sleep(250); await until(`document.readyState === 'complete'`); };
  const type = t => send('Input.insertText', { text: t });
  const shot = async f => { await sleep(300); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };
  const close = async () => { try { await send('Browser.close'); } catch (e) {} setTimeout(() => ch.kill(), 500); };
  return Object.assign(api, { ev, until, box, at, tap, finger, btn, text, nav, type, shot, close, reqs, errs, broke, send, sleep });
};
