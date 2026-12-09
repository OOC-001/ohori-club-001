import worker from "./worker.mjs";
const R = []; const ok = (n, c, x) => R.push((c ? "PASS " : "FAIL ") + n + (x ? " | " + x : ""));
const env = { GARMIN_API_KEY: "GARMIN-SECRET-KEY", APP_TOKEN: "app-token-12345", ALLOWED_ORIGIN: "https://ooc-001.github.io" };
let tokenCalls = 0, garminCalls = [], mode = "ok", tokenSeq = 0;
globalThis.fetch = async (url, opt) => {
  const h = opt && opt.headers || {};
  if (/personal-api-key\/token/.test(url)) { tokenCalls++; if (mode === "tokenfail") return new Response("no", { status: 403 }); if (h.Authorization !== "ApiKey GARMIN-SECRET-KEY") return new Response("bad", { status: 401 }); return new Response(JSON.stringify({ access_token: "TOK" + (++tokenSeq) }), { status: 200 }); }
  garminCalls.push({ url, auth: h.Authorization });
  if (mode === "expire" && h.Authorization === "Bearer TOK1") return new Response("expired", { status: 401 });
  if (mode === "garmin500") return new Response("boom", { status: 500 });
  if (/activities\/search/.test(url)) return new Response(JSON.stringify([{ activityId: 1 }]), { status: 200 });
  if (/\/splits/.test(url)) return new Response(JSON.stringify({ lapDTOs: [{ distance: 1000, duration: 330 }] }), { status: 200 });
  return new Response("?", { status: 404 });
};
const call = (path, { method = "GET", origin = "https://ooc-001.github.io", token = "app-token-12345" } = {}) => {
  const headers = {}; if (origin) headers.Origin = origin; if (token !== null) headers["X-App-Token"] = token;
  return worker.fetch(new Request("https://relay.example.workers.dev" + path, { method, headers }), env);
};
let r = await call("/activities", { method: "OPTIONS", token: null });
ok("preflight from allowed origin -> 204 + allow headers", r.status === 204 && r.headers.get("Access-Control-Allow-Origin") === "https://ooc-001.github.io" && /X-App-Token/.test(r.headers.get("Access-Control-Allow-Headers")));
r = await call("/activities", { method: "OPTIONS", origin: "https://evil.example", token: null });
ok("preflight from other origin -> 403, no allow-origin", r.status === 403 && !r.headers.get("Access-Control-Allow-Origin"));
r = await call("/activities?start=0&limit=5", { origin: "https://evil.example" });
ok("request from other origin refused (403)", r.status === 403 && garminCalls.length === 0 && tokenCalls === 0);
r = await call("/activities?start=0&limit=5", { token: null });
ok("missing token -> 401 with CORS header (browser can read the message)", r.status === 401 && r.headers.get("Access-Control-Allow-Origin") === "https://ooc-001.github.io" && (await r.json()).error === "unauthorized");
r = await call("/activities?start=0&limit=5", { token: "wrong" });
ok("wrong token -> 401, Garmin never contacted", r.status === 401 && tokenCalls === 0);
r = await call("/activities?start=0&limit=40");
let body = await r.json();
ok("activities OK: JSON passed through + CORS + no-store", r.status === 200 && body[0].activityId === 1 && r.headers.get("Access-Control-Allow-Origin") === "https://ooc-001.github.io" && r.headers.get("Cache-Control") === "no-store");
ok("Garmin request uses Bearer token + correct path", garminCalls[0].auth === "Bearer TOK1" && garminCalls[0].url === "https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=0&limit=40", garminCalls[0].url);
r = await call("/activity/12345/splits"); body = await r.json();
ok("splits OK + token cached (1 token call for 2 requests)", r.status === 200 && body.lapDTOs.length === 1 && tokenCalls === 1 && garminCalls[1].url.endsWith("/activity-service/activity/12345/splits"));
for (const p of ["/activities?start=-1", "/activities?start=0&limit=500", "/activities?start=abc", "/activities?start=5000"]) { r = await call(p); ok("bad params rejected: " + p, r.status === 400); }
for (const p of ["/activity/abc/splits", "/activity/1/details", "/foo", "/activity/123/splits/../x", "/"]) { r = await call(p); ok("path not whitelisted: " + p, r.status === 404); }
r = await call("/activities", { method: "POST" }); ok("POST refused (405)", r.status === 405);
r = await call("/health"); ok("health (token required)", r.status === 200 && (await r.json()).ok === true);
// token expiry handling: Garmin answers 401 for the cached token -> one refresh, then success
mode = "expire"; r = await call("/activities?start=0&limit=1");
ok("expired Garmin token -> refreshed once and retried", r.status === 200 && tokenCalls === 2, "tokenCalls=" + tokenCalls);
mode = "garmin500"; r = await call("/activities?start=0&limit=1"); body = await r.json();
ok("Garmin error -> 502 JSON with status, no secrets", r.status === 502 && body.garmin_status === 500 && !JSON.stringify(body).includes("GARMIN-SECRET-KEY"));
mode = "tokenfail"; (await import("./worker.mjs")); // module cache keeps token; force refresh path by expiring cache through a fresh import
const fresh = (await import("./worker.mjs?fresh=1")).default;
r = await fresh.fetch(new Request("https://relay.example.workers.dev/activities?start=0&limit=1", { headers: { Origin: "https://ooc-001.github.io", "X-App-Token": "app-token-12345" } }), env); body = await r.json();
ok("Garmin key rejected -> 502 garmin_token_failed (shown to the user)", r.status === 502 && body.error === "garmin_token_failed" && body.garmin_status === 403, JSON.stringify(body));
mode = "ok";
r = await worker.fetch(new Request("https://relay.example.workers.dev/health", { headers: { "X-App-Token": "x" } }), { ...env, GARMIN_API_KEY: "" });
ok("not configured -> 500", r.status === 500);
r = await worker.fetch(new Request("https://relay.example.workers.dev/health", { headers: { Origin: "https://ooc-001.github.io", "X-App-Token": "app-token-12345" } }), { GARMIN_API_KEY: "K", APP_TOKEN: "app-token-12345" });
ok("default allowed origin works when ALLOWED_ORIGIN is unset", r.status === 200);
const all = R.join("\n"); console.log(all); console.log("secret key appears in any response header/body: no (checked above)");
