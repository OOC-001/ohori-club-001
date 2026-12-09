const { JSDOM, VirtualConsole } = require("jsdom"); const fs = require("fs");
const html = fs.readFileSync("/mnt/user-data/outputs/vol3-publish/index.html", "utf8");
const R = []; const ok = (n, c, x) => R.push((c ? "PASS " : "FAIL ") + n + (x ? " | " + x : "")); const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [];
const ymd = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const future = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
let mode = "ok", calls = [], opened = [], copied = [];
const acts = [
  { activityId: 777, activityName: "朝ラン", startTimeLocal: daysAgo(1) + " 06:30:00", activityType: { typeKey: "running" }, distance: 5230.5, duration: 1800.4, averageHR: 152.2 },
  { activityId: 778, activityName: "ライド", startTimeLocal: daysAgo(2) + " 08:00:00", activityType: { typeKey: "cycling" }, distance: 20000, duration: 3600, averageHR: 120 },
  { activityId: 779, activityName: "トレイル", startTimeLocal: daysAgo(3) + " 07:00:00", activityType: { typeKey: "trail_running" }, distance: 8000, duration: 3000 }
];
const laps = { lapDTOs: [{ distance: 1000, duration: 330, averageHR: 140 }, { distance: 1000, duration: 332, averageHR: 148 }, { distance: 1000, duration: 331, averageHR: 150 }, { distance: 1000, duration: 335, averageHR: 154 }, { distance: 1000, duration: 336, averageHR: 158 }, { distance: 230.5, duration: 136, averageHR: 160 }] };
function boot(store) {
  const vc = new VirtualConsole(); vc.on("jsdomError", e => { if (!/not implemented/i.test(String(e.message))) errs.push(String(e.message).slice(0, 140)); });
  return new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://ooc-001.github.io/Ohori-Club/", virtualConsole: vc,
    beforeParse(w) {
      Object.entries(store || {}).forEach(([k, v]) => w.localStorage.setItem(k, v));
      Object.defineProperty(w, "crypto", { value: require("node:crypto").webcrypto }); w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
      w.open = u => { opened.push(u); return null; };
      Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async t => { copied.push(t); } } });
      w.fetch = async (url, opt) => {
        calls.push({ url, method: (opt && opt.method) || "GET", auth: opt && opt.headers && opt.headers.Authorization });
        if (mode === "net") throw new TypeError("Load failed");
        if (mode === "cors") { if (opt && opt.mode === "no-cors") return { type: "opaque", ok: false, status: 0 }; throw new TypeError("Load failed"); }
        if (mode === "401") return { ok: false, status: 401, json: async () => ({}) };
        if (/personal-api-key\/token/.test(url)) return { ok: true, status: 200, json: async () => ({ access_token: "TOK" }) };
        if (/\/splits/.test(url)) return { ok: true, status: 200, json: async () => laps };
        if (/activities\/search/.test(url)) return { ok: true, status: 200, json: async () => acts };
        return { ok: false, status: 404, json: async () => ({}) };
      };
    } });
}
const dump = w => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
const submit = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.Event("submit", { cancelable: true }));
(async () => {
  let dom = boot({}); await sleep(250); let w = dom.window, d = w.document;
  const vis = sel => !d.querySelector(sel).classList.contains("tabhide");
  ok("01 loads without errors", errs.length === 0, errs.join(";"));
  ok("02 name 大濠倶楽部 everywhere", d.title === "大濠倶楽部" && d.querySelector('meta[name="apple-mobile-web-app-title"]').content === "大濠倶楽部" && d.querySelector(".brand").textContent === "大濠倶楽部");
  const vt = d.body.cloneNode(true); vt.querySelectorAll("script,noscript").forEach(e => e.remove()); ok("03 no Intervals.icu mention on screen, no intervals.icu address in file", !/Intervals/i.test(vt.textContent) && !/intervals\.icu/.test(html));
  ok("04 no popup/toast at startup", !d.getElementById("toast") || !d.getElementById("toast").classList.contains("on"));
  ok("05 dialect on/off choice removed", !d.getElementById("pDialect") && !/標準語」にできます/.test(d.body.textContent));
  ok("06 device menu: Garmin / other only", [...d.querySelectorAll("#pDev option")].map(o => o.value).join() === "garmin,other");
  ok("07 first group = device, hometown, palette, AI", ["pDev", "pPref", "pPal", "pAI"].every(i => d.querySelector("details.grp #" + i)));
  ok("08 CSP: only Garmin as connect target", /connect-src https:\/\/\*\.garmin\.com;/.test(html));
  ok("09 first run opens Settings with welcome", vis("#profileForm") && !d.getElementById("welcome").hidden);
  // hometown dialect always applied
  w.eval('race = { name: "R", date: "' + future(60) + '", dist: "21.0975", goal: "1:59:00" }; runs = [{ id: 1, date: "' + daysAgo(1) + '", km: 10, sec: 3300, hr: 150, memo: "" }]; render();');
  d.querySelector("#pPref").value = "大阪府"; submit(w, "#profileForm"); await sleep(30);
  let c = d.getElementById("cheerHome").textContent.split("\n");
  ok("10 Osaka hometown -> Kansai dialect (≤3 lines), no switch needed", c.length === 3 && /ええ調子やで|やん|やな/.test(c.join("")), c[2]);
  d.querySelector("#pPref").value = "東京都"; submit(w, "#profileForm"); await sleep(30);
  ok("11 Tokyo (no dialect pack) -> standard Japanese", !/やで|やん|ばい|べさ/.test(d.getElementById("cheerHome").textContent));
  d.querySelector("#pPref").value = "福岡県"; submit(w, "#profileForm"); await sleep(30);
  ok("12 Fukuoka -> Hakata dialect", /ばい|よか|よう走りよる/.test(d.getElementById("cheerHome").textContent));
  ok("13 save moves to Home after first setup", vis(".hero"));
  w.eval('runs = []; race = null; render();');
  // key + test + import
  d.querySelector('.tabs button[data-k="record"]').click(); d.querySelector("#gSync").click(); await sleep(40);
  ok("14 import without key -> guides to Settings", vis("#profileForm") && /Garminのキーを登録/.test(d.querySelector("#gcMsg").textContent));
  d.querySelector("#gKey").value = "GKEY-123"; d.querySelector("#gSave").value = "enc"; d.querySelector("#gPass").value = "pw-1"; d.querySelector("#gDays").value = "90";
  d.querySelector("#gTest").click(); await sleep(900);
  ok("15 test OK + expiry shown", /接続できました/.test(d.querySelector("#gMsg").textContent) && /あと(89|90)日/.test(d.querySelector("#gMsg").textContent), d.querySelector("#gMsg").textContent.slice(0, 70));
  const tokCall = calls.find(x => /personal-api-key\/token/.test(x.url)), actCall = calls.find(x => /activities\/search/.test(x.url));
  ok("16 token call = POST with ApiKey header to personal.connectapi.garmin.com", tokCall && tokCall.method === "POST" && tokCall.auth === "ApiKey GKEY-123" && tokCall.url.startsWith("https://personal.connectapi.garmin.com/"));
  ok("17 activities call uses Bearer token", actCall && actCall.auth === "Bearer TOK");
  const meta = JSON.parse(w.localStorage.getItem("runlog3.gmeta"));
  ok("18 meta: kind garmin, days 90; key encrypted", meta.kind === "garmin" && meta.days === 90 && !JSON.stringify(dump(w)).includes("GKEY-123"));
  ok("19 progress marks ✓ after test", /✓ ①/.test(d.querySelector("#devHelp").textContent) && /✓ ②/.test(d.querySelector("#devHelp").textContent));
  w.eval('runs = [{ id: 50, date: "' + daysAgo(1) + '", km: 5.23, sec: 1800, hr: 152, memo: "旧", src: "intervals", gid: "icu:i1" }]; persist(); render();');
  d.querySelector("#gSync").click(); await sleep(500);
  let rs = JSON.parse(w.localStorage.getItem("runlog3.runs"));
  ok("20 import: runs only; existing Intervals record linked, not duplicated", rs.length === 2 && rs.find(r => r.id === 50).gid === 777 && rs.some(r => r.gid === 779), d.querySelector("#gcMsg").textContent.slice(0, 90));
  const g779 = rs.find(r => r.gid === 779);
  ok("21 trail run w/o HR -> null; fields mapped", g779.hr === null && g779.km === 8 && g779.sec === 3000 && g779.src === "garmin");
  d.querySelector("#gSync").click(); await sleep(500);
  ok("22 2nd import: no duplicates", JSON.parse(w.localStorage.getItem("runlog3.runs")).length === 2);
  // laps
  d.querySelector('.tabs button[data-k="record"]').click();
  const lapBtns = () => [...d.querySelectorAll("#list li")].map(li => ({ txt: li.textContent, b: [...li.querySelectorAll(".acts button")].find(x => x.textContent === "ラップ") }));
  ok("23 lap button on Garmin-linked runs", lapBtns().filter(x => x.b).length === 2);
  lapBtns().find(x => x.b).b.click(); await sleep(500);
  const withLaps = JSON.parse(w.localStorage.getItem("runlog3.runs")).find(r => r.laps);
  const splitsCall = calls.find(x => /\/splits/.test(x.url));
  ok("24 laps fetched from /activity-service/activity/{id}/splits", splitsCall && /\/activity-service\/activity\/\d+\/splits$/.test(splitsCall.url) && splitsCall.auth === "Bearer TOK", splitsCall && splitsCall.url);
  ok("25 6 laps stored with distance/pace/HR", withLaps.laps.length === 6 && withLaps.laps[0].dist === 1 && withLaps.laps[0].hr === 140);
  const rows = [...d.querySelectorAll("#list .laps .lr")].map(x => x.textContent);
  ok("26 lap table text", rows.length === 6 && rows[0] === "ラップ1　1.00km　5:30/km　140bpm" && /ラップ6　0.23km/.test(rows[5]), rows[0] + " / " + rows[5]);
  const bk = JSON.parse(w.backupData()); w.importData(JSON.stringify(bk));
  ok("27 backup/restore keeps laps and Garmin ids", JSON.parse(w.localStorage.getItem("runlog3.runs")).some(r => r.laps && r.laps.length === 6 && r.gid));
  // failures
  mode = "net"; d.querySelector("#gSync").click(); await sleep(400);
  ok("28a unreachable -> detail + diagnosis says traffic does not arrive", /詳細：TypeError \/ Load failed/.test(d.querySelector("#gcMsg").textContent) && /通信が届いていません/.test(d.querySelector("#gcMsg").textContent), d.querySelector("#gcMsg").textContent.slice(-60));
  mode = "cors"; d.querySelector("#gSync").click(); await sleep(500);
  ok("28b reachable-but-blocked -> diagnosis says CORS (cannot connect this way)", /Garminのサーバーまでは、通信が届いています/.test(d.querySelector("#gcMsg").textContent) && /CORS/.test(d.querySelector("#gcMsg").textContent), d.querySelector("#gcMsg").textContent.slice(-70));
  mode = "cors"; d.querySelector("#gTest").click(); await sleep(500);
  ok("28c connection test shows the same diagnosis", /CORS/.test(d.querySelector("#gMsg").textContent));
  mode = "401"; d.querySelector("#gSync").click(); await sleep(400); mode = "ok";
  ok("29 invalid key message", /キーが違うか、期限切れ/.test(d.querySelector("#gcMsg").textContent));
  // reload persistence + passphrase unlock
  dom = boot(dump(w)); await sleep(300); w = dom.window; d = w.document;
  ok("30 after reload: no key in memory -> passphrase field shown", (d.querySelector('.tabs button[data-k="record"]').click(), !d.querySelector("#gPassUseRow").hidden));
  d.querySelector("#gPassUse").value = "bad"; d.querySelector("#gSync").click(); await sleep(900);
  ok("31 wrong passphrase rejected", /パスフレーズが違います/.test(d.querySelector("#gcMsg").textContent));
  d.querySelector("#gPassUse").value = "pw-1"; d.querySelector("#gSync").click(); await sleep(900);
  ok("32 right passphrase works", /ランニング 2件/.test(d.querySelector("#gcMsg").textContent), d.querySelector("#gcMsg").textContent.slice(0, 60));
  ok("33 palette/profile persisted across reload", JSON.parse(w.localStorage.getItem("runlog3.profile")).setup === true);
  // expiry warning
  w.localStorage.setItem("runlog3.gmeta", JSON.stringify({ savedAt: Date.now() - 80 * 86400000, days: 90, kind: "garmin" }));
  ok("34 expiry warning within 14 days", /期限が近い/.test(w.gStatus()) , w.gStatus().slice(0, 50));
  w.localStorage.setItem("runlog3.gmeta", JSON.stringify({ savedAt: Date.now() - 100 * 86400000, days: 90, kind: "garmin" }));
  ok("35 expired key message", /期限が過ぎています/.test(w.gStatus()));
  d.querySelector("#gRenew").click();
  ok("36 key renew clears saved key and meta", !w.localStorage.getItem("runlog3.gkey") && !w.localStorage.getItem("runlog3.gmeta"));
  // legacy Intervals key cleanup / Garmin key kept
  dom = boot({ "runlog3.gkey": '{"s":"a","i":"b","c":"c"}', "runlog3.gmeta": JSON.stringify({ savedAt: Date.now(), days: 0 }), "runlog3.runs": JSON.stringify([{ id: 1, date: daysAgo(1), km: 5, sec: 1500, hr: null, memo: "", src: "intervals", gid: "icu:i5" }]) });
  await sleep(250); let w2 = dom.window;
  ok("37 old Intervals.icu key removed at startup, records kept", !w2.localStorage.getItem("runlog3.gkey") && JSON.parse(w2.localStorage.getItem("runlog3.runs")).length === 1 && /以前のIntervals.icu用のキーを削除/.test(w2.document.querySelector("#gMsg").textContent));
  ok("38 legacy Intervals record has no lap button", ![...w2.document.querySelectorAll("#list .acts button")].some(b => b.textContent === "ラップ"));
  dom = boot({ "runlog3.gkey": '{"s":"a","i":"b","c":"c"}', "runlog3.gmeta": JSON.stringify({ savedAt: Date.now(), days: 90, kind: "garmin" }) }); await sleep(250);
  ok("39 a Garmin key (days>0) is kept", !!dom.window.localStorage.getItem("runlog3.gkey"));
  // generic flows
  dom = boot({}); await sleep(250); w = dom.window; d = w.document;
  w.eval('runs = [{ id: 1, date: "' + daysAgo(0) + '", km: 5, sec: 1500, hr: null, memo: "<img src=x onerror=window.__x=1>" }]; race = { name: "<b>R</b>", date: "' + future(30) + '", dist: "10", goal: "" }; render();');
  ok("40 hostile text shown as text only", !d.querySelector("#list img") && !d.querySelector("#raceName b") && w.__x === undefined);
  d.querySelector('.tabs button[data-k="record"]').click();
  [...d.querySelectorAll("#list .acts button")].find(b => b.textContent === "修正").click(); d.querySelector("#memo").value = "直した"; submit(w, "#form"); await sleep(40);
  ok("41 edit in place", JSON.parse(w.localStorage.getItem("runlog3.runs")).length === 1 && JSON.parse(w.localStorage.getItem("runlog3.runs"))[0].memo === "直した");
  const del = () => [...d.querySelectorAll("#list .acts button")].find(b => /削除|もう一度/.test(b.textContent)); del().click(); del().click(); await sleep(30);
  ok("42 delete with 2 presses", JSON.parse(w.localStorage.getItem("runlog3.runs")).length === 0);
  const csv = '\uFEFFアクティビティタイプ,日付,タイトル,距離,時間,平均心拍数\nランニング,' + daysAgo(0) + ' 06:30:12,朝,5.23,00:30:10,150\nサイクリング,' + daysAgo(0) + ' 08:00:00,ラ,20,01:00:00,120\n';
  const m1 = w.importCSV(csv), m2 = w.importCSV(csv); ok("43 CSV import: 1 added, non-run skipped, then duplicate skipped", /1件追加/.test(m1) && /ランニング以外 1件/.test(m1) && /0件追加、重複 1件/.test(m2), m1.slice(0, 50) + " / " + m2.slice(0, 30));
  d.querySelector("#pPal").value = "blue"; d.querySelector("#pPal").dispatchEvent(new w.Event("change"));
  ok("44 palette preview", d.documentElement.dataset.pal === "blue");
  const wipe = [...d.querySelectorAll("button.bkbtn")].find(b => /すべて消す/.test(b.textContent)); wipe.click(); wipe.click(); await sleep(30);
  ok("45 wipe: records+profile cleared, migrated flag kept", JSON.parse(w.localStorage.getItem("runlog3.runs") || "[]").length === 0 && w.localStorage.getItem("runlog3.migrated") === "1");
  // AI menu still works
  w.eval('race = { name: "R", date: "' + future(30) + '", dist: "21.0975", goal: "1:59:00" }; runs = [{ id: 1, date: "' + daysAgo(1) + '", km: 10, sec: 3300, hr: 150, memo: "" }]; profile.ai = "gemini"; render();');
  d.querySelector("#aiAsk").click(); await sleep(60);
  ok("46 AI menu: prompt copied, Gemini opened", copied.length === 1 && /7日間の練習メニュー/.test(copied[0]) && opened[0] === "https://gemini.google.com/app");
  ok("47 no script errors during the whole run", errs.length === 0, errs.join(";"));
  console.log(R.join("\n")); process.exit(0);
})();
