// トラベラーの中継(Cloudflare Workers・無料枠)。2026-12-03 Taku「時刻表がない電車・バスは、今ここを押した時だけ Gemini に聞いて補って」
// なぜ中継: Gemini の鍵をページ(GitHub Pages で公開)に入れると誰でも読める。鍵はここ(Cloudflare の秘密の設定)にだけ置く。
// しくみは FLOWER の中継(~/Developer/FLOWER/中継/worker.js)と同じ形。
//
// ページ → POST /timetable {date, time, name, place, stations}(Authorization: Bearer <Google カレンダーにつないだ時の通行証>)
//   → 通行証を Google に問い合わせ(このアプリ向けか・ALLOWED_EMAILS の人か)→ Gemini(Google 検索つき)に聞く
//   → {status: "ok", text: "【時刻表】…【/時刻表】", sources: [{title, uri}], model}
//   ほか: "limit"(今日の回数・無料枠を使い切った)・"busy"(1分あたりの上限。少し待てば聞ける)・"unknown"(見つからない)
// お金をかけない: 1日 DAILY_LIMIT 回まで。Gemini の 429 もそこで止める(課金の設定はしない)。
// 同じ予定(日付・時刻・名前)は1日1回だけ Gemini に聞き、答えは KV に覚えて2回目からはそれを返す(iPhone 2台でも1回)。
//
// iPhone アプリ → 同じ POST を X-Trav-App: <合い言葉> で(アプリの中は Google のログインが通らないため。2026-12-04)
// 秘密の設定(wrangler secret put): GEMINI_API_KEY・ALLOWED_EMAILS(カンマ区切り)・APP_KEY(アプリの合い言葉。置く.sh がつくる)
// ふつうの設定(wrangler.toml の vars): GEMINI_MODEL・DAILY_LIMIT・GOOGLE_CLIENT_ID・ALLOW_ORIGIN

const json = (obj, status = 200, env = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(env) } });
const cors = env => ({
  "Access-Control-Allow-Origin": env.ALLOW_ORIGIN || "https://takuma181ww-art.github.io",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
});
const todayJST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const clip = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

// 通行証の確かめ: ①このアプリ(GOOGLE_CLIENT_ID)向けに出たもの ②持ち主が ALLOWED_EMAILS の人(カレンダーの primary の id = メール)
async function allowed(token, env) {
  if (!token) return false;
  const ti = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(token));
  if (!ti.ok) return false;
  const info = await ti.json();
  if (env.GOOGLE_CLIENT_ID && info.aud !== env.GOOGLE_CLIENT_ID) return false;
  const cal = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary?fields=id", { headers: { Authorization: "Bearer " + token } });
  if (!cal.ok) return false;
  const me = String((await cal.json()).id || "").toLowerCase();
  const ok = String(env.ALLOWED_EMAILS || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  return ok.includes(me);
}

function prompt(q) {
  return `日本の電車・バスの時刻表を、Google 検索で公式の時刻表(鉄道会社・バス会社・自治体の交通局など)を探して書き出してください。

予定: ${q.name}
日付: ${q.date}(${q.dow}曜日)
予定の時刻: ${q.time}
${q.place ? "場所: " + q.place + "\n" : ""}${q.stations ? "駅・乗り場: " + q.stations + "\n" : ""}
この予定で乗る乗り場(駅・バス停)と路線・行き先を決め、その日の曜日(平日/土曜/休日)の1日分の発車時刻を、下の形だけで答えてください。前後に説明は書かない。
【時刻表】
乗り場: (駅・バス停の名前)
路線: (路線と行き先)
曜日: (平日・土曜・休日のどれの表か)
調べた日: ${todayJST()}
出典: (時刻表を読んだページの名前)
※(注意があれば。予定の乗り場と表の乗り場がちがう時はここに書く)
06: 02 10 20
07: 05 35
【/時刻表】
決まり: 1行が「時:」と、その時台の発車の分を半角スペース区切り。便のない時台は行を書かない。時刻表のページが見つからない・自信がない時は「見つかりません」とだけ答える。推測で時刻をつくらない。`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env) });
    if (request.method !== "POST" || url.pathname !== "/timetable") return json({ status: "error", reason: "not found" }, 404, env);

    // iPhone アプリ(Google の通行証がない)は、アプリの中にだけある合い言葉(APP_KEY)で通す。ページからは今まで通り Google の通行証
    const appKey = request.headers.get("X-Trav-App") || "";
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const viaApp = !!env.APP_KEY && appKey.length >= 32 && (await sha(appKey)) === (await sha(env.APP_KEY));
    if (!viaApp && !(await allowed(token, env))) return json({ status: "error", reason: "token" }, 401, env);

    let b;
    try { b = await request.json(); } catch { return json({ status: "error", reason: "body" }, 400, env); }
    const q = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : todayJST(),
      time: /^\d{1,2}:\d{2}$/.test(b.time) ? b.time : "",
      name: clip(b.name, 120), place: clip(b.place, 160), stations: clip(b.stations, 160),
    };
    if (!q.name) return json({ status: "error", reason: "name" }, 400, env);
    q.dow = "日月火水木金土"[new Date(q.date + "T00:00:00Z").getUTCDay()];

    // 同じ予定は1日1回: 覚えた答えがあればそれを返す(limit・unknown も覚える。busy は覚えない)
    const aKey = `ans:${q.date}:${await sha(q.date + "|" + q.time + "|" + q.name)}`;
    const kept = await env.COUNTS.get(aKey);
    if (kept) return json({ ...JSON.parse(kept), cached: true }, 200, env);
    const keep = async a => { if (a.status !== "busy") await env.COUNTS.put(aKey, JSON.stringify(a), { expirationTtl: 2 * 86400 }); return json(a, 200, env); };

    // 1日の回数(こえたら聞かない)
    const limit = parseInt(env.DAILY_LIMIT || "30", 10);
    const cKey = "count:" + todayJST();
    const used = parseInt((await env.COUNTS.get(cKey)) || "0", 10);
    if (used >= limit) return json({ status: "limit" }, 200, env);
    await env.COUNTS.put(cKey, String(used + 1), { expirationTtl: 3 * 86400 });

    const model = env.GEMINI_MODEL || "gemini-flash-lite-latest";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt(q) }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0 } }),
    });
    if (res.status === 429) {
      const t = await res.text();
      return /PerDay/i.test(t) ? keep({ status: "limit" }) : json({ status: "busy" }, 200, env);
    }
    if (!res.ok) return json({ status: "error", reason: "gemini " + res.status }, 502, env);
    const data = await res.json();
    const cand = data.candidates?.[0] || {};
    const text = (cand.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
    const m = /【時刻表】[\s\S]*?【\/時刻表】/.exec(text);
    // 出典: 検索で実際に読んだページ(題とリンク)。AI の読み違いを本人が確かめられるように必ず返す
    const sources = (cand.groundingMetadata?.groundingChunks || []).map(c => c.web).filter(w => w && w.uri)
      .map(w => ({ title: clip(w.title, 80), uri: String(w.uri) })).slice(0, 4);
    if (!m || !/^\s*\d{1,2}\s*:\s*\d/m.test(m[0]) || !sources.length) return keep({ status: "unknown", model });
    return keep({ status: "ok", text: m[0], sources, model });
  },
};
