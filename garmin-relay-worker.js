// 大濠倶楽部 用 Garmin 中継（Cloudflare Workers）
// 役目: アプリ(ブラウザ)からの問い合わせを受け、Garminの個人用APIに取りに行き、結果を返します。
// 必要な設定（Cloudflareの「Variables and Secrets」）:
//   GARMIN_API_KEY  (Secret) Garmin Connectで作った個人用APIキー
//   APP_TOKEN       (Secret) アプリで作った「合言葉」
//   ALLOWED_ORIGIN  (Text)   https://ooc-001.github.io   ← アプリを公開しているドメイン（末尾に / を付けない）
const GARMIN = "https://personal.connectapi.garmin.com";
let cached = { token: null, exp: 0 };

function corsHeaders(origin, env) {
  const allowed = env.ALLOWED_ORIGIN || "https://ooc-001.github.io";
  const h = { "Vary": "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "X-App-Token", "Access-Control-Max-Age": "86400" };
  if (origin && origin === allowed) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function json(body, status, cors) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors } });
}
function safeEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder(), x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
async function getToken(env, force) {
  const now = Date.now();
  if (!force && cached.token && cached.exp > now) return cached.token;
  const r = await fetch(GARMIN + "/personalapitoken-service/personal-api/personal-api-key/token", { method: "POST", headers: { Authorization: "ApiKey " + env.GARMIN_API_KEY } });
  if (!r.ok) { const e = new Error("garmin_token_failed"); e.status = r.status; throw e; }
  const j = await r.json(), t = j.access_token || j.accessToken || j.token;
  if (!t) throw new Error("garmin_token_shape");
  cached = { token: t, exp: now + 12 * 3600 * 1000 };
  return t;
}
async function garminGet(env, path) {
  let token = await getToken(env, false);
  let r = await fetch(GARMIN + path, { headers: { Authorization: "Bearer " + token } });
  if (r.status === 401) { token = await getToken(env, true); r = await fetch(GARMIN + path, { headers: { Authorization: "Bearer " + token } }); }
  return r;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin"), cors = corsHeaders(origin, env);
    if (request.method === "OPTIONS") {
      if (origin && !cors["Access-Control-Allow-Origin"]) return new Response(null, { status: 403, headers: cors });
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, cors);
    if (origin && !cors["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, cors);
    if (!env.GARMIN_API_KEY || !env.APP_TOKEN) return json({ error: "relay_not_configured" }, 500, cors);
    if (!safeEq(request.headers.get("X-App-Token") || "", env.APP_TOKEN)) return json({ error: "unauthorized" }, 401, cors);
    if (url.pathname === "/health") return json({ ok: true }, 200, cors);
    let path = null;
    const m = url.pathname.match(/^\/activity\/(\d{1,20})\/splits$/);
    if (url.pathname === "/activities") {
      const start = Number(url.searchParams.get("start") ?? 0), limit = Number(url.searchParams.get("limit") ?? 20);
      if (!Number.isInteger(start) || !Number.isInteger(limit) || start < 0 || start > 1000 || limit < 1 || limit > 50) return json({ error: "bad_params" }, 400, cors);
      path = "/activitylist-service/activities/search/activities?start=" + start + "&limit=" + limit;
    } else if (m) {
      path = "/activity-service/activity/" + m[1] + "/splits";
    } else {
      return json({ error: "not_found" }, 404, cors);
    }
    try {
      const r = await garminGet(env, path), text = await r.text();
      if (!r.ok) return json({ error: "garmin_error", garmin_status: r.status }, 502, cors);
      return new Response(text, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors } });
    } catch (e) {
      return json({ error: (e && e.message) || "relay_error", garmin_status: e && e.status }, 502, cors);
    }
  }
};
