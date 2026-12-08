// ECHO Slope console: replay real failures, stream live data, and turn every reading into a decision.
{
const $ = id => document.getElementById(id), FC = window.ECHO_FC;
const LV = ["Normal", "Watch", "Prepare and restrict", "Clear now"], LVC = ["#35C27E", "#F2BD2C", "#F07A2A", "#F0544A"];
const LVTXT = [
  "Movement is within the slope's usual range. Keep routine monitoring.",
  "Movement is speeding up or the data is mixed. Increase reading frequency and inspect.",
  "The slope is accelerating towards failure. Keep non-essential people out and prepare to clear by the act-by time.",
  "Waiting for the next reading would pass the last safe moment. Clear the danger zone now."];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inr = v => v >= 1e7 ? "₹" + (v / 1e7).toFixed(2) + " cr" : v >= 1e5 ? "₹" + (v / 1e5).toFixed(1) + " lakh" : "₹" + Math.round(v).toLocaleString("en-IN");
const dur = d => { if (d === null || !isFinite(d)) return "–"; const h = Math.abs(d) * 24; return h < 1 ? Math.round(h * 60) + " min" : h < 48 ? h.toFixed(h < 10 ? 1 : 0) + " h" : (h / 24).toFixed(1) + " days"; };

// ---------- training case from the ECHO simulator (clearly labelled as simulated)
function trainingCase() {
  const G = window.ECHO_GROUND; if (!G) return null;
  const r = G.simulate("mine", G.rainScenario("monsoon"), { evac: "none" });
  const f = r.failures.slice().sort((a, b) => a.t - b.t)[0]; if (!f) return null;
  const T0 = Date.UTC(2026, 6, 14, 6, 0), per = Math.round(1 / G.DT), data = [];
  const ser = r.series[f.i].disp;
  for (let k = 0; k < ser.length && k * G.DT <= f.t; k += per) data.push([new Date(T0 + k * G.DT * 3600e3).toISOString(), +ser[k].toFixed(2)]);
  return { id: "training", sim: true, name: "Training: mine highwall in a monsoon", year: 2026, kind: "Simulated open-pit bench (" + G.CASES.mine.zones[f.i] + ")",
    sensor: "Simulated tilt-derived movement, hourly", precision: 0.5, unit: "mm",
    failure: new Date(T0 + f.t * 3600e3).toISOString(), failureNote: "Failure time from ECHO's own slope simulator. This case is for practising decisions, not evidence.",
    clearH: 0.5, marginH: 1, exposure: "Workers and haul trucks on the bench", source: "ECHO slope simulator (simulated data)", url: "method.html#simulator", data };
}
const CASES = [...window.ECHO_CASES]; const tc = trainingCase(); if (tc) CASES.push(tc);

// ---------- state
const S = { mode: "replay", cs: CASES[0], rp: null, k: 0, playing: false, reveal: false, cap: null, live: null, aiMode: "rules", tab: "plans" };
const P = { clearH: 6, marginH: 12, prec: 2, people: 40, loss: 300000, pole: 1000 };

// ---------- controls
function bindRange(id, key, fmt) { const el = $(id); el.value = P[key]; const show = () => { $(id + "O").textContent = fmt(+el.value); };
  el.addEventListener("input", () => { P[key] = +el.value; show(); recompute(); }); show(); }
const fmtH = v => v < 1 ? Math.round(v * 60) + " min" : v + " h";
function setCaseParams(cs) { P.clearH = cs.clearH; P.marginH = cs.marginH; P.prec = cs.precision;
  [["clearH", fmtH], ["marginH", fmtH], ["prec", v => v + " " + (cs.unit || "mm")]].forEach(([k, f]) => { $(k).value = P[k]; $(k + "O").textContent = f(P[k]); }); }
bindRange("clearH", "clearH", fmtH); bindRange("marginH", "marginH", fmtH); bindRange("prec", "prec", v => v + " mm");
bindRange("people", "people", v => v + " people"); bindRange("loss", "loss", v => inr(v)); bindRange("pole", "pole", v => (v / 1000).toFixed(1) + " m");

function renderCases() {
  $("caseList").innerHTML = CASES.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="${c === S.cs}"><b>${esc(c.name)}<span class="real ${c.sim ? "sim" : ""}">${c.sim ? "simulated" : "real data"}</span></b>${esc(c.kind)} · ${esc(c.sensor)}</button>`).join("");
  const c = S.cs; $("caseSrc").innerHTML = c ? `${esc(c.failureNote)}<br><br>Source: ${c.url.startsWith("http") ? `<a href="${esc(c.url)}" rel="noopener" target="_blank">${esc(c.source)}</a>` : esc(c.source)}` : "";
}
$("caseList").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (!b) return; loadCase(CASES[+b.dataset.i]); });
$("mode").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; S.mode = b.dataset.m;
  [...$("mode").children].forEach(x => x.setAttribute("aria-pressed", x === b)); ["replay", "live", "upload"].forEach(m => $("m-" + m).classList.toggle("on", m === S.mode)); });
document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => { S.tab = b.dataset.t;
  document.querySelectorAll(".tabs button").forEach(x => x.setAttribute("aria-selected", x === b)); document.querySelectorAll(".pane").forEach(p => p.classList.toggle("on", p.id === "p-" + S.tab)); }));

function loadCase(cs) { stopLive(); S.cs = cs; S.reveal = false; $("reveal").setAttribute("aria-pressed", "false"); setCaseParams(cs); renderCases(); recompute(true); }
function recompute(toStart) {
  if (!S.cs) return; const cs = { ...S.cs, clearH: P.clearH, marginH: P.marginH, precision: P.prec };
  if (S.cap && S.cap.raise) cs.marginH = P.marginH * 1.5;
  S.rp = FC.replay(cs); const n = S.rp.steps.length; $("step").max = Math.max(0, n - 1);
  if (toStart) S.k = Math.min(n - 1, Math.max(0, firstInteresting())); else S.k = Math.min(S.k, n - 1);
  $("step").value = S.k; render();
}
function firstInteresting() { const st = S.rp.steps; if (S.cs.id === "achoma") { const i = st.findIndex(s => S.rp.F - s.now <= 60); return i < 0 ? 0 : i; } return 0; }
$("step").addEventListener("input", e => { S.k = +e.target.value; pause(); render(); });
$("reveal").addEventListener("click", e => { S.reveal = !S.reveal; e.currentTarget.setAttribute("aria-pressed", S.reveal); render(); });
let timer = null;
function pause() { S.playing = false; clearInterval(timer); $("play").setAttribute("aria-pressed", "false"); $("playIc").setAttribute("d", "M4 2.5v11l9-5.5z"); }
$("play").addEventListener("click", () => { if (S.live) return; if (S.playing) return pause(); if (S.k >= S.rp.steps.length - 1) S.k = firstInteresting();
  S.playing = true; $("play").setAttribute("aria-pressed", "true"); $("playIc").setAttribute("d", "M4 2.5h3v11H4zM9 2.5h3v11H9z");
  timer = setInterval(() => { if (S.k >= S.rp.steps.length - 1) { pause(); S.reveal = true; $("reveal").setAttribute("aria-pressed", "true"); render(); return; } S.k++; $("step").value = S.k; render(); }, 650); });
addEventListener("keydown", e => { if (e.target.closest("input,textarea,select")) return; if (e.key === "ArrowRight") { S.k = Math.min(S.rp.steps.length - 1, S.k + 1); $("step").value = S.k; render(); } if (e.key === "ArrowLeft") { S.k = Math.max(0, S.k - 1); $("step").value = S.k; render(); } if (e.key === " ") { e.preventDefault(); $("play").click(); } });

// ---------- time helpers
const tDate = t => new Date(S.rp.T0 + t * 864e5);
const fmtDate = (t, long) => { const d = tDate(t); return d.toLocaleString("en-GB", long ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + (long ? " UTC" : ""); };

// ---------- plans: keep working, restrict and clear by act-by, clear now
const lvlOf = s => (S.cap && S.cap.raise && s.lvl < 1) ? 1 : s.lvl;
function plans(s) {
  const now = s.now, nb = FC.BIAS.length, N = s.members * nb, clear = P.clearH / 24, H = 3; // 72 h horizon
  const ttf = []; for (const x of s.tf) for (const b of FC.BIAS) ttf.push(b * (x - now));
  const unsafe = lim => ttf.filter(v => v < lim).length;
  const act = s.actBy === null ? null : Math.max(0, s.actBy - now);
  const A = { k: "A", name: "Carry on, re-check at the next reading", note: `Full work continues; decide again in ${dur(s.dtm)}.`, bad: unsafe(s.dtm + clear), share: 1, cost: 0 };
  const B = { k: "B", name: act === null ? "Restrict access and read more often" : `Restrict now, clear fully by ${fmtDate(s.actBy)}`,
    note: act === null ? "Non-essential people out; essential crew stays; double the reading frequency." : `Non-essential people out now; essential crew leaves by the act-by time (${dur(act)} from now).`,
    bad: act === null ? unsafe(s.dtm + clear) : 0, share: .25, cost: P.loss * 24 * (act === null ? .5 * Math.min(H, s.dtm * 2) : .5 * Math.min(H, act) + Math.max(0, H - act)) };
  const C = { k: "C", name: "Clear the danger zone now", note: `Everyone out within ${fmtH(P.clearH)}; work stops until the slope fails or stabilises.`, bad: unsafe(clear), share: 1, cost: P.loss * 24 * H };
  [A, B, C].forEach(p => { p.safe = N - p.bad; p.N = N; p.exposed = p.bad ? Math.round(P.people * p.share) : 0; });
  // the level sets the minimum response (TARP logic); within that, pick the cheapest plan that is safe in every scenario
  const minIdx = [0, 1, 1, 2][lvlOf(s)], allowed = [A, B, C].slice(minIdx), credible = s.ecf !== null;
  const safeOnes = credible ? allowed.filter(p => p.bad === 0) : allowed;
  const rec = (safeOnes.length ? safeOnes : [C]).sort((a, b) => a.cost - b.cost)[0]; rec.rec = true;
  [A, B, C].forEach((p, i) => { if (i < minIdx) p.below = true; });
  return [A, B, C];
}

// ---------- render
function render() {
  const rp = S.rp; if (!rp || !rp.steps.length) return; const s = rp.steps[S.k], last = S.k === rp.steps.length - 1;
  let lvl = s.lvl; if (S.cap && S.cap.raise && lvl < 1) lvl = 1;
  const dl = s.actBy;
  $("clock").innerHTML = `${S.live ? "Live" : "Reading " + (S.k + 8) + " of " + (rp.steps.length + 7)} · ${esc(fmtDate(s.now, true))}<small>${S.live ? "time-compressed demo" : S.cs.sim ? "simulated case" : S.cs.id === "upload" ? "your uploaded data" : "replay of real monitoring data"}${rp.F !== null && (S.reveal || last) ? " · actual failure " + esc(fmtDate(rp.F, true)) : ""}</small>`;
  // decision box
  const lvb = $("lv"); lvb.className = "lvbox l" + lvl;
  const pp = plans(s), rec = pp.find(p => p.rec);
  lvb.innerHTML = `<small>Decision now · level ${lvl}</small><h3>${LV[lvl]}</h3><p>${LVTXT[lvl]}</p>
    <div class="actby"><div><span>Last safe moment to have everyone out</span><b>${dl === null ? "Not yet" : dl <= s.now ? "Now" : "in " + dur(dl - s.now)}</b></div><em>${dl === null ? "no credible failure time yet" : esc(fmtDate(dl, true))}</em></div>
    <div class="kpis">${s.mode === "trend" ? `<div><b>–</b><span>scenarios failing within 24 h (no credible failure time on noisy data)</span></div><div><b>${s.v.toFixed(0)}</b><span>${S.cs.unit || "mm"}/day, filtered</span></div>` : `<div><b>${Math.round(s.pWithin(1) * 100)}%</b><span>scenarios failing within 24 h</span></div><div><b>${Math.round(s.pWithin(3) * 100)}%</b><span>within 72 h</span></div>`}<div><b>${fitsTxt(s)}</b><span>${s.mode === "trend" ? "trend windows accelerating" : "fits accelerating"}</span></div></div>
    <span class="qual ${s.noisy ? "bad" : ""}"><i></i>${s.mode === "trend" ? "Noisy data: trend filter on" : s.noisy ? "Data noisier than the movement" : "Data quality adequate"}</span>`;
  // plans
  $("p-plans").innerHTML = pp.map(p => `<div class="plan ${p.rec ? "rec sel" : ""}"><span class="k">${p.k}</span><div><strong>${esc(p.name)}</strong><small>${esc(p.note)}${p.below ? " Below the minimum response for this level." : ""}</small></div>${p.rec ? '<span class="badge best">Recommended</span>' : "<span></span>"}
    <div class="stats"><div class="st ${p.bad ? "bad" : ""}"><b>${p.safe}/${p.N}</b><span>scenarios safe</span></div><div class="st ${p.exposed ? "bad" : ""}"><b>${p.exposed}</b><span>people at risk</span></div><div class="st"><b>${inr(p.cost)}</b><span>cost, next 72 h</span></div></div></div>`).join("") +
    (s.ecf === null ? `<p class="note"><b>No credible failure time yet</b>, so the plan follows the level's standard response. Scenario counts are shown for information only.</p>` : "") + `${s.mode === "trend" ? `<p class="note"><b>Trend filter.</b> These readings scatter by about ${s.sigma.toFixed(0)} ${S.cs.unit || "mm"}, close to the typical step between readings (${s.typStep.toFixed(0)}). ECHO fits the whole displacement curve instead of differencing readings, which can show acceleration but not a reliable failure time. Plans follow the level's standard response.</p>` : ""}<p class="note">Scenarios = ${s.members} forecast fits × ${FC.BIAS.length} forecast-bias futures (0.5× to 1.5× the forecast time). A plan is safe in a scenario if everyone is out before that scenario's failure time. Costs are indicative, from the cost-per-hour setting.</p>`;
  renderAgents(s, lvl, pp, rec); renderOrders(s, lvl, rec); renderWhy(s);
  drawD(s); drawIV(s); drawLv(); renderScore(last);
}

// ---------- agents (rules); optional AI briefing
function agentFacts(s, lvl, rec) {
  return { site: S.cs.name, dataType: S.cs.sim ? "simulated" : S.live ? "live sensor" : "real monitoring data", time: fmtDate(s.now, true), level: LV[lvl],
    velocity_per_day: +s.v.toFixed(1), velocity_ratio: +s.R.toFixed(2), fits_accelerating: s.mode === "trend" ? `trend filter: ${fitsTxt(s)} windows` : `${s.tf.length} of ${s.members}`,
    earliest_credible_failure_in_hours: s.ecf === null ? null : Math.round((s.ecf - s.now) * 24), textbook_forecast_in_hours: s.textbook === null ? null : Math.round((s.textbook - s.now) * 24),
    act_by: s.actBy === null ? null : fmtDate(s.actBy, true), share_failing_within_24h_percent: Math.round(s.pWithin(1) * 100), recommended_plan: rec.name,
    noisy_data: s.noisy, regional_alert: S.cap ? `${S.cap.event} (${S.cap.severity})` : null };
}
function renderAgents(s, lvl, pp, rec) {
  const L = [], u = S.cs.unit || "mm";
  L.push(["Reader", `Reading at ${esc(fmtDate(s.now, true))}: moving <b>${s.v.toFixed(1)} ${u}/day</b>, ${s.R.toFixed(2)}× its longer-term rate. ${s.mode === "trend" ? `The readings scatter by about ${s.sigma.toFixed(0)} ${u}, as much as the slope moves between them, so I switch to the trend filter (velocity from a straight line over the last 16 readings).` : s.noisy ? "The readings scatter more than the slope moves between them." : "Readings are clean enough to fit trends."}`]);
  if (S.cap) L.push(["Reader", `Regional alert in force: <b>${esc(S.cap.event)}</b> (${esc(S.cap.severity)}, ${esc(S.cap.area)}). ${S.cap.raise ? "Minimum level raised to Watch and safety margin widened by 50%." : "Noted; it does not change the level."}`]);
  if (s.mode === "trend") L.push(["Forecaster", s.trendAcc ? `Trend filter: the displacement curve bends upward in <b>${fitsTxt(s)}</b> look-back windows, and it still does when any single reading is dropped. That is real acceleration, not one bad image. On data this noisy the fitted failure time is not credible, so I give no act-by deadline.` : `Trend filter: ${fitsTxt(s)} look-back windows show acceleration beyond the noise. No credible failure time.`]);
  else L.push(["Forecaster", s.ecf === null ? `${s.tf.length} of ${s.members} inverse-velocity fits show acceleration. That is not enough for a credible failure time, so no act-by deadline yet.` :
    `${s.tf.length} of ${s.members} fits show acceleration. Earliest credible failure in <b>${dur(s.ecf - s.now)}</b>; median fit ${dur(s.p50 - s.now)}.`]);
  const crit = [];
  if (s.textbook !== null && s.ecf !== null) crit.push(`The textbook single-line forecast says failure in ${dur(s.textbook - s.now)}. Inverse velocity is known to run late on some slopes, so I plan for it being up to 2× optimistic. That moves the deadline to ${dl(s)}.`);
  if (s.noisy) crit.push("The noise is larger than the movement signal. Don't order an evacuation on these readings alone: add a ground sensor near the fastest point or read more often.");
  if (s.tf.length && s.tf.length / s.members < .5) crit.push("The signal is mixed: fewer than half of the fits agree. Treat it as a watch, not a forecast.");
  const A = pp[0]; if (A.bad && !A.rec) crit.push(`Carrying on is unsafe in ${A.bad} of ${A.N} scenarios. The cheapest plan that is safe in every scenario is ${rec.k}.`);
  if (!crit.length) crit.push("No objection. The trend is steady and every plan is safe in all scenarios at this reading.");
  crit.forEach(c => L.push(["Critic", c]));
  L.push(["Recommender", `<b>${esc(rec.name)}.</b> ${lvl >= 2 ? `The ${S.cs.sim ? "mine manager" : "responsible engineer"} must confirm the order.` : "Keep monitoring."}`]);
  const AG = { Reader: "#9C8CFF", Forecaster: "#5ED0E0", Critic: "#F07A2A", Recommender: "#F5A524" };
  $("log").innerHTML = L.map(([a, h]) => `<li class="${a === "Critic" ? "flag" : ""}"><div class="who"><span class="dot" style="background:${AG[a]}"></span><b>${a}</b><em>rules</em></div><p>${h}</p></li>`).join("");
  S.facts = agentFacts(s, lvl, rec);
  $("aiBox").innerHTML = S.aiMode === "rules" ? "" : `<button class="btn2" id="aiWrite" type="button" style="width:100%;margin-top:10px">${S.aiMode === "local" ? "Write briefing with on-device AI" : "Write briefing with Claude"}</button><div id="aiOut"></div>`;
  const b = $("aiWrite"); if (b) b.onclick = writeBriefing;
}
const fitsTxt = s => s.mode === "trend" ? `${s.trendAcc}/${s.trendMembers}` : `${s.tf.length}/${s.members}`;
const dl = s => s.actBy === null ? "–" : fmtDate(s.actBy, true);
async function writeBriefing() {
  const out = $("aiOut"), facts = S.facts; out.innerHTML = `<div class="aiout">Writing…</div>`;
  const sys = "You are the briefing writer for a slope-safety decision system. Write a 5-sentence plain-English briefing for a site manager using ONLY the facts in the JSON. Do not invent numbers, causes or actions. End with who must confirm.";
  try { let txt;
    if (S.aiMode === "local") txt = await window.ECHOLOCAL.ask(sys, JSON.stringify(facts));
    else txt = await window.ECHOAI.ask(sys, JSON.stringify(facts), 500);
    if (!txt) throw new Error("No reply. Check the AI setting.");
    const bad = window.ECHOLOCAL.unverifiedNumbers(txt, facts);
    out.innerHTML = `<div class="aiout ${bad.length ? "warn" : ""}">${esc(txt)}</div><p class="note">${bad.length ? "Check: these numbers are not in ECHO's facts: " + esc(bad.join(", ")) : "Every number in this briefing appears in ECHO's facts."} Written by ${S.aiMode === "local" ? window.ECHOLOCAL.MODEL + " on this device" : "Claude"}.</p>`;
  } catch (e) { out.innerHTML = `<div class="aiout warn">${esc(e.message)}</div><p class="note">The rule-based briefing above is still valid.</p>`; }
}

// ---------- orders: order sheet, CAP 1.2 (exercise), signed JSON record
function renderOrders(s, lvl, rec) {
  const who = S.cs.sim ? "Mine manager" : "Responsible engineer / incident commander";
  const order = `ECHO SLOPE ORDER — ${S.cs.name}
Issued: ${fmtDate(s.now, true)} UTC   Level: ${lvl} ${LV[lvl]}
Decision: ${rec.name}
Last safe moment to have everyone out: ${dl(s)}
Danger zone: ${S.cs.exposure}
Basis: ${s.mode === "trend" ? `trend filter (noisy data), ${fitsTxt(s)} windows accelerating; no credible failure time;` : `${s.tf.length}/${s.members} fits accelerating; ${Math.round(s.pWithin(1) * 100)}% of scenarios fail within 24 h;`} velocity ${s.v.toFixed(1)} ${S.cs.unit || "mm"}/day (${s.R.toFixed(2)}× long-term).
Data: ${S.cs.sim ? "SIMULATED training data" : S.live ? "live sensor" : S.cs.sensor}.
Confirm by: ${who} — sign ______  time ______
This is decision support. A qualified person must confirm every order.`;
  const sev = ["Minor", "Moderate", "Severe", "Extreme"][lvl], urg = ["Future", "Expected", "Expected", "Immediate"][lvl];
  const cap = `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>ECHO-${S.cs.id}-${Math.round(s.now * 24)}</identifier>
  <sender>echo-slope@example.org</sender>
  <sent>${tDate(s.now).toISOString().replace(/\.\d+Z$/, "+00:00")}</sent>
  <status>Exercise</status><msgType>Alert</msgType><scope>Restricted</scope>
  <info>
    <category>Geo</category><event>Slope instability</event>
    <responseType>${lvl >= 3 ? "Evacuate" : lvl >= 2 ? "Prepare" : "Monitor"}</responseType>
    <urgency>${urg}</urgency><severity>${sev}</severity><certainty>${lvl >= 2 ? "Likely" : "Possible"}</certainty>
    <headline>${esc(LV[lvl])}: ${esc(S.cs.name)}</headline>
    <description>${esc(rec.name)}. Last safe moment: ${esc(dl(s))}.</description>
    <area><areaDesc>${esc(S.cs.exposure)}</areaDesc></area>
  </info>
</alert>`;
  S.record = { system: "ECHO Slope v10", case: S.cs.id, data: S.cs.sim ? "simulated" : "real", issued: tDate(s.now).toISOString(), level: lvl, decision: rec.name, actBy: s.actBy === null ? null : tDate(s.actBy).toISOString(),
    forecast: { mode: s.mode, trendWindowsAccelerating: s.mode === "trend" ? s.trendAcc : null, fitsAccelerating: s.tf.length, members: s.members, ecfDays: s.ecf === null ? null : +(s.ecf - s.now).toFixed(3), textbookDays: s.textbook === null ? null : +(s.textbook - s.now).toFixed(3), pFail24h: +s.pWithin(1).toFixed(3) },
    settings: { ...P }, regionalAlert: S.cap ? { event: S.cap.event, severity: S.cap.severity, area: S.cap.area } : null };
  $("p-orders").innerHTML = `<div class="doc"><div class="dh"><div><b>Order sheet</b><small>Level ${lvl} · ${esc(LV[lvl])}</small></div><span class="lvl ${["g", "y", "o", "r"][lvl]}">L${lvl}</span></div><pre style="white-space:pre-wrap;font:12px/1.5 var(--mono);margin:0">${esc(order)}</pre></div>
    <div class="exports" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:10px"><button class="btn2" data-x="order" type="button">Copy order</button><button class="btn2" data-x="cap" type="button">Download CAP</button><button class="btn2" data-x="json" type="button">Download record</button></div>
    <p class="note" id="sig">Signing record…</p><p class="note">The CAP alert is marked <b>Exercise</b>. Only an authorised agency publishes real public alerts (in India through SACHET).</p>`;
  S.orderTxt = order; S.capTxt = cap; signRecord();
  $("p-orders").querySelectorAll("[data-x]").forEach(b => b.onclick = () => { const x = b.dataset.x;
    if (x === "order") copy(order, b);
    if (x === "cap") download(`ECHO_${S.cs.id}_alert.xml`, cap, "application/xml");
    if (x === "json") download(`ECHO_${S.cs.id}_record.json`, JSON.stringify(S.record, null, 2), "application/json"); });
}
async function signRecord() { try { const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(S.record))); S.record.sha256 = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  $("sig") && ($("sig").textContent = "Record SHA-256: " + S.record.sha256.slice(0, 32) + "…"); } catch (e) { $("sig") && ($("sig").textContent = "Record hash unavailable in this browser."); } }
function copy(t, b) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { b.textContent = "Copied"; setTimeout(() => b.textContent = "Copy order", 1400); }).catch(() => { b.textContent = "Copy failed"; }); }
function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

function renderWhy(s) {
  $("p-why").innerHTML = `<div class="why">
  <h4>How this decision was made</h4>
  <p>1. Velocity is estimated from the last readings with three window lengths.</p>
  <p>2. Twelve inverse-velocity lines (Fukuzono's method, used with slope radar in mines) are fitted. A line counts if it slopes down with r² ≥ 0.5.</p>
  <p>3. The earliest credible failure is the 10th percentile of those lines. It needs at least half of them to agree.</p>
  <p>4. Each line is also played at 0.5× to 1.5× its forecast time, because the method can be early or late.</p>
  <p>5. Act-by = shortest of those times − time to clear (${fmtH(P.clearH)}) − margin (${fmtH(P.marginH * (S.cap && S.cap.raise ? 1.5 : 1))}).</p>
  <p>6. "Clear now" is ordered when waiting for the next reading (${dur(s.dtm)}) would pass the act-by.</p>
  <h4>What ECHO does not know</h4>
  <p>The geology, the failure mechanism, or whether the slope will stop by itself. These are trend forecasts, not physics. Thresholds must be set and confirmed by a geotechnical engineer for each site.</p>
  <p><a href="method.html">Full method, sources and backtest</a></p></div>`;
}

// ---------- charts
function cv(id) { const c = $(id), dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = +(c.dataset.h || (c.dataset.h = c.getAttribute("height"))); c.width = w * dpr; c.height = h * dpr; c.style.height = h + "px"; const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h]; }
function view() { const rp = S.rp, s = rp.steps[S.k], n = 8 + S.k; const i0 = Math.max(0, n - 40); const t0 = rp.t[i0], tEnd = Math.max(s.now, rp.F !== null && (S.reveal || S.k === rp.steps.length - 1) ? rp.F : s.now);
  const ahead = Math.max(s.dtm * 4, (s.now - t0) * 0.35), t1 = Math.max(tEnd, s.now + ahead, s.actBy !== null ? s.actBy : 0); return { i0, n, t0, t1: Math.min(t1, s.now + (s.now - t0) * 1.2 + s.dtm * 6) }; }
function axisX(g, w, h, pad, V) { g.fillStyle = "#7D93A4"; g.font = "11px Archivo,sans-serif"; g.textAlign = "center"; const span = V.t1 - V.t0, n = Math.max(2, Math.floor((w - pad.l - pad.r) / 110));
  for (let i = 0; i <= n; i++) { const t = V.t0 + span * i / n, x = pad.l + (w - pad.l - pad.r) * i / n; g.fillText(tDate(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), x, h - 6); } g.textAlign = "left"; }
function vline(g, x, top, bot, col, dash, label, row = 0) { g.save(); g.strokeStyle = col; g.lineWidth = 1.6; if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke(); g.restore();
  if (label) { g.font = "600 11px Archivo,sans-serif"; const tw = g.measureText(label).width, W = g.canvas.clientWidth; g.fillStyle = "rgba(11,22,32,.85)"; const lx = Math.min(x + 4, W - tw - 18); g.fillRect(lx - 2, top + 1 + row * 15, tw + 4, 14); g.fillStyle = col; g.fillText(label, lx, top + 12 + row * 15); } }
function drawD(s) {
  const [g, w, h] = cv("chD"), rp = S.rp, V = view(), pad = { l: 52, r: 14, t: 12, b: 22 }, X = t => pad.l + (t - V.t0) / (V.t1 - V.t0) * (w - pad.l - pad.r);
  const ds = rp.d.slice(V.i0, V.n), mn = Math.min(...ds), mx = Math.max(...ds) * 1.04 + 1e-6, Y = v => pad.t + (1 - (v - mn) / (mx - mn || 1)) * (h - pad.t - pad.b);
  g.strokeStyle = "#1E3240"; g.lineWidth = 1; g.fillStyle = "#7D93A4"; g.font = "11px Archivo,sans-serif";
  for (let q = 0; q <= 3; q++) { const v = mn + (mx - mn) * q / 3, y = Y(v); g.beginPath(); g.moveTo(pad.l, y); g.lineTo(w - pad.r, y); g.stroke(); g.fillText(v >= 1000 ? (v / 1000).toFixed(2) + " m" : v.toFixed(0) + " mm", 4, y + 4); }
  g.fillStyle = "rgba(79,182,234,.06)"; g.fillRect(X(s.now), pad.t, w - pad.r - X(s.now), h - pad.t - pad.b);
  g.strokeStyle = "#E9EFF3"; g.lineWidth = 2; g.beginPath(); for (let i = V.i0; i < V.n; i++) { const x = X(rp.t[i]), y = Y(rp.d[i]); i === V.i0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
  g.fillStyle = "#E9EFF3"; for (let i = V.i0; i < V.n; i++) { g.beginPath(); g.arc(X(rp.t[i]), Y(rp.d[i]), 2.4, 0, 7); g.fill(); }
  vline(g, X(s.now), pad.t, h - pad.b, "#E9EFF3", [3, 3]); g.fillStyle = "#E9EFF3"; g.font = "600 11px Archivo,sans-serif"; g.fillText("now", X(s.now) - 28, h - pad.b - 6);
  if (s.actBy !== null && s.actBy >= V.t0 && s.actBy <= V.t1) vline(g, X(Math.max(s.actBy, V.t0)), pad.t, h - pad.b, "#4FB6EA", null, "act by");
  if (rp.F !== null && (S.reveal || S.k === rp.steps.length - 1) && rp.F <= V.t1) vline(g, X(rp.F), pad.t, h - pad.b, "#F0544A", [6, 4], "actual failure", 1);
  axisX(g, w, h, pad, V); $("chDl").textContent = `latest ${s.v.toFixed(1)} ${S.cs.unit || "mm"}/day · ${(rp.d[V.n - 1]).toFixed(0)} ${S.cs.unit || "mm"} total`;
}
function drawIV(s) {
  const [g, w, h] = cv("chIV"), rp = S.rp, V = view(), pad = { l: 52, r: 14, t: 14, b: 22 }, X = t => pad.l + (t - V.t0) / (V.t1 - V.t0) * (w - pad.l - pad.r);
  const ts = rp.t.slice(0, V.n), dsx = rp.d.slice(0, V.n), vel = FC.velocity(ts, dsx, 5 * s.dtm).filter(([t, v]) => v > 0 && t >= V.t0);
  const iv = vel.map(([t, v]) => [t, 1 / v]); const ivs = iv.map(p => p[1]).sort((a, b) => a - b), ymax = (ivs.length ? ivs[Math.floor((ivs.length - 1) * .9)] : 1e-6) * 1.25 + 1e-9, Y = v => pad.t + (1 - v / ymax) * (h - pad.t - pad.b);
  g.strokeStyle = "#1E3240"; g.lineWidth = 1; for (let q = 0; q <= 3; q++) { const y = pad.t + (h - pad.t - pad.b) * q / 3; g.beginPath(); g.moveTo(pad.l, y); g.lineTo(w - pad.r, y); g.stroke(); }
  g.fillStyle = "#7D93A4"; g.font = "11px Archivo,sans-serif"; g.fillText("1 / velocity", 4, pad.t + 10); g.fillText("0", 40, Y(0) + 4);
  // credible failure window (biased futures)
  if (s.ecf !== null) { const a = s.now + FC.BIAS[0] * (s.ecf - s.now), b = s.now + FC.BIAS[FC.BIAS.length - 1] * (s.p90 - s.now);
    g.fillStyle = "rgba(240,84,74,.16)"; g.fillRect(X(Math.max(a, V.t0)), pad.t, Math.max(2, X(Math.min(b, V.t1)) - X(Math.max(a, V.t0))), h - pad.t - pad.b);
    g.fillStyle = "#FF9C94"; g.font = "600 11px Archivo,sans-serif"; g.fillText("credible failure window", Math.min(X(Math.max(a, V.t0)) + 4, w - pad.r - 150), h - pad.b - 8); }
  // ensemble fits
  g.lineWidth = 1.2; s.fits.forEach(f => { g.strokeStyle = "rgba(245,165,36,.45)"; g.beginPath(); const xa = Math.max(V.t0, f.x0); g.moveTo(X(xa), Y(f.a + f.b * xa)); g.lineTo(X(Math.min(f.tf, V.t1)), Y(Math.max(0, f.a + f.b * Math.min(f.tf, V.t1)))); g.stroke(); });
  const tb = s.fits.find(f => f.kv === 5 && f.kf === 9); if (tb) { g.save(); g.setLineDash([5, 4]); g.strokeStyle = "#B2C1CD"; g.lineWidth = 1.6; g.beginPath(); const xa = Math.max(V.t0, tb.x0); g.moveTo(X(xa), Y(tb.a + tb.b * xa)); g.lineTo(X(Math.min(tb.tf, V.t1)), Y(Math.max(0, tb.a + tb.b * Math.min(tb.tf, V.t1)))); g.stroke(); g.restore(); }
  g.fillStyle = "#E9EFF3"; iv.forEach(([t, y]) => { g.beginPath(); g.arc(X(t), Y(Math.min(y, ymax)), 2.6, 0, 7); g.fill(); });
  vline(g, X(s.now), pad.t, h - pad.b, "#E9EFF3", [3, 3]);
  if (s.actBy !== null && s.actBy <= V.t1) vline(g, X(Math.max(s.actBy, V.t0)), pad.t, h - pad.b, "#4FB6EA", null, "act by");
  if (rp.F !== null && (S.reveal || S.k === rp.steps.length - 1) && rp.F <= V.t1) vline(g, X(rp.F), pad.t, h - pad.b, "#F0544A", [6, 4], "actual failure", 1);
  if (!iv.length) { g.fillStyle = "#7D93A4"; g.font = "13px Archivo,sans-serif"; g.fillText("Not enough readings to estimate velocity yet.", pad.l + 10, h / 2); }
  axisX(g, w, h, pad, V);
}
function drawLv() { const [g, w, h] = cv("chLv"), st = S.rp.steps, n = st.length, pad = 16, bw = (w - pad * 2) / Math.max(1, n);
  st.forEach((s, i) => { let l = s.lvl; if (S.cap && S.cap.raise && l < 1) l = 1; g.fillStyle = i <= S.k ? LVC[l] : "rgba(125,147,164,.18)"; g.fillRect(pad + i * bw, 6, Math.max(1, bw - 1), h - 14); });
  g.strokeStyle = "#fff"; g.lineWidth = 2; g.strokeRect(pad + S.k * bw, 4, Math.max(2, bw - 1), h - 10); }
function renderScore(last) { const el = $("score"); if (!last || S.live || S.rp.F === null) { el.classList.remove("on"); return; }
  const sc = FC.score(S.rp), d = x => x === null ? "never" : dur(x) + " before";
  el.classList.add("on");
  el.innerHTML = `<h4>Replay result: ${esc(S.cs.name)}${S.cs.sim ? " (simulated)" : ""}</h4><div class="row">
    <div><b>${d(sc.firstWatch)}</b><span>first Watch</span></div><div><b>${d(sc.firstPrepare)}</b><span>first Prepare and restrict</span></div>
    <div><b>${sc.actOk}/${sc.actSteps}</b><span>readings where act-by fell before the real failure</span></div><div><b>${sc.tbLate}/${sc.tbSteps}</b><span>readings where the textbook forecast was late (last 14 days)</span></div></div>
    <p>${S.cs.id === "achoma" ? "Satellite readings here scatter by 0.5–1 m, more than the slope moved between images. ECHO correctly stayed at Watch instead of guessing. On data like this its advice is to put a ground sensor near the fastest point." :
      S.cs.id === "chambon" ? "The single-line forecast kept pointing days past the real rupture. ECHO's act-by, which allows for the forecast being up to 2× optimistic, stayed ahead of the real event at every reading. The monitoring record ends on 2 July, so the last two days before the rupture cannot be replayed." :
      "Simulated case: useful for practising decisions, not evidence of accuracy."} Tested on ${CASES.filter(c => !c.sim).length} real cases so far. That is too few to claim general accuracy.</p>`; }

// ---------- regional CAP alert
const CAP_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- EXAMPLE ONLY: written for this demo in the CAP 1.2 format; not a real alert -->
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>EXAMPLE-GSI-LS-0001</identifier><sender>example@gsi.example</sender><sent>2026-07-14T06:00:00+05:30</sent>
  <status>Exercise</status><msgType>Alert</msgType><scope>Public</scope>
  <info><category>Geo</category><event>Landslide forecast</event><urgency>Expected</urgency><severity>Severe</severity><certainty>Likely</certainty>
    <headline>High likelihood of rainfall-induced landslides</headline><expires>2026-07-15T06:00:00+05:30</expires>
    <area><areaDesc>Example district, hill blocks</areaDesc></area></info>
</alert>`;
function applyCap(txt) {
  try { const x = new DOMParser().parseFromString(txt, "application/xml"); if (x.querySelector("parsererror")) throw new Error("This is not valid XML.");
    const q = n => (x.getElementsByTagNameNS("*", n)[0] || {}).textContent || "";
    const ev = q("event"); if (!ev) throw new Error("No <event> found. Is this a CAP 1.2 alert?");
    const sev = q("severity") || "Unknown", raise = /Severe|Extreme/i.test(sev) && /landslide|rain|slope|debris/i.test(ev + q("headline"));
    S.cap = { event: ev, severity: sev, urgency: q("urgency"), area: q("areaDesc") || "area not given", expires: q("expires"), status: q("status"), raise };
    $("capOut").innerHTML = `<b>${esc(ev)}</b> · ${esc(sev)} · ${esc(S.cap.urgency)}<br>${esc(S.cap.area)}${S.cap.expires ? " · until " + esc(S.cap.expires) : ""}${S.cap.status && S.cap.status !== "Actual" ? `<br>Status: ${esc(S.cap.status)}` : ""}<br>${raise ? "Effect: level at least Watch; safety margin +50%." : "Effect: noted by the agents; no change to levels."}`;
    recompute();
  } catch (e) { $("capOut").textContent = e.message; }
}
$("capGo").onclick = () => applyCap($("capTxt").value);
$("capSample").onclick = () => { $("capTxt").value = CAP_SAMPLE; applyCap(CAP_SAMPLE); };
$("capClear").onclick = () => { S.cap = null; $("capTxt").value = ""; $("capOut").textContent = ""; recompute(); };

// ---------- CSV upload
function parseCSV(txt) { const out = [];
  txt.split(/\r?\n/).forEach(line => { const p = line.split(/[,;\t]/).map(x => x.trim()); if (p.length < 2) return; const v = parseFloat(p[1]); if (!isFinite(v)) return;
    let t = p[0]; const num = Number(t); let iso;
    if (t !== "" && isFinite(num)) iso = new Date(Date.UTC(2026, 0, 1) + num * 864e5).toISOString();
    else { const m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/); const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0))) : new Date(t.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? "" : "Z")); if (isNaN(d)) return; iso = d.toISOString(); }
    out.push([iso, v]); });
  return out.sort((a, b) => a[0] < b[0] ? -1 : 1); }
$("csvFile").addEventListener("change", e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { $("csvTxt").value = r.result; }; r.readAsText(f); });
$("csvGo").onclick = () => { const data = parseCSV($("csvTxt").value);
  if (data.length < 10) { $("csvMsg").textContent = `Found ${data.length} usable rows. ECHO needs at least 10 readings.`; return; }
  const ft = $("csvFail").value.trim(); let failure = null; if (ft) { const d = new Date(ft.replace(" ", "T") + (/[zZ]$/.test(ft) ? "" : "Z")); if (!isNaN(d)) failure = d.toISOString(); }
  const cs = { id: "upload", name: "Your data", year: "", kind: "Uploaded series", sensor: `${data.length} readings`, precision: P.prec, unit: "mm", failure, failureNote: failure ? "Failure time entered by you." : "No failure time given.", clearH: P.clearH, marginH: P.marginH, exposure: "Danger zone (set on site)", source: "Uploaded by you", url: "#", data };
  $("csvMsg").textContent = `Loaded ${data.length} readings from ${data[0][0].slice(0, 10)} to ${data[data.length - 1][0].slice(0, 10)}.`;
  S.cs = cs; renderCases(); recompute(true); };

// ---------- live input (USB node, MQTT node, phone)
function startLive(src) { pause(); S.live = { src, t0: performance.now(), raw: [], base: null, timer: null, data: [], rain: null };
  $("stopLive").hidden = false; $("liveNote").textContent = `${src}: collecting… the first forecast appears after 10 readings (about 20 seconds).`;
  S.live.timer = setInterval(liveTick, 2000); }
function stopLive() { if (!S.live) return; clearInterval(S.live.timer); try { S.live.reader && S.live.reader.cancel(); S.live.port && S.live.port.close(); S.live.mqtt && S.live.mqtt.end(true); } catch (e) {}
  removeEventListener("deviceorientation", onOri); S.live = null; $("stopLive").hidden = true; }
$("stopLive").onclick = () => { stopLive(); $("liveNote").textContent = "Live input stopped."; };
function liveSample(tiltDeg, extra = {}) { const L = S.live; if (!L) return; if (L.base === null) L.base = tiltDeg; L.raw.push(Math.abs(tiltDeg - L.base)); if (extra.rain_rate !== undefined) L.rain = extra.rain_rate; }
function liveTick() { const L = S.live; if (!L || !L.raw.length) return; const tilt = L.raw.reduce((a, b) => a + b, 0) / L.raw.length; L.raw = [];
  const secs = (performance.now() - L.t0) / 1000, disp = P.pole * Math.sin(tilt * Math.PI / 180);
  L.data.push([new Date(Date.UTC(2026, 0, 1) + secs * 3600e3).toISOString(), +disp.toFixed(3)]);
  $("liveNote").textContent = `${L.src}: ${L.data.length} readings · tilt ${tilt.toFixed(2)}° · movement ${disp.toFixed(1)} mm${L.rain !== null ? " · rain " + L.rain + " mm/h" : ""}`;
  if (L.data.length >= 10) { S.cs = { id: "live", name: "Live: " + L.src, kind: "Live sensor", sensor: L.src, precision: P.prec, unit: "mm", failure: null, failureNote: "", clearH: P.clearH, marginH: P.marginH, exposure: "Monitored zone", source: L.src, url: "#", data: L.data };
    const cs = { ...S.cs }; S.rp = FC.replay(cs); S.k = S.rp.steps.length - 1; $("step").max = S.k; $("step").value = S.k; render(); } }
function onOri(e) { if (e.beta === null) return; liveSample(Math.hypot(e.beta || 0, e.gamma || 0) / 10); }
$("phoneBtn").onclick = async () => { try { if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") { const p = await DeviceOrientationEvent.requestPermission(); if (p !== "granted") throw new Error("Motion access was refused."); }
    if (!("DeviceOrientationEvent" in window)) throw new Error("This device has no tilt sensor.");
    stopLive(); startLive("Phone tilt sensor (angles ÷10)"); addEventListener("deviceorientation", onOri);
    setTimeout(() => { if (S.live && !S.live.data.length && !S.live.raw.length) $("liveNote").textContent = "No tilt readings arrived. Open this page on a phone, or connect an ECHO Node."; }, 4000);
  } catch (e) { $("liveNote").textContent = "Could not start: " + e.message; } };
$("serialBtn").onclick = async () => { if (!("serial" in navigator)) { $("liveNote").textContent = "USB serial needs Chrome or Edge on a computer."; return; }
  try { const port = await navigator.serial.requestPort(); await port.open({ baudRate: 115200 }); stopLive(); startLive("ECHO Node over USB"); S.live.port = port;
    const dec = new TextDecoderStream(); port.readable.pipeTo(dec.writable).catch(() => {}); const reader = dec.readable.getReader(); S.live.reader = reader; let buf = "";
    while (S.live && S.live.port === port) { const { value, done } = await reader.read(); if (done) break; buf += value; let k;
      while ((k = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); try { const j = JSON.parse(line); liveSample(Math.hypot(j.tilt_x || 0, j.tilt_y || 0), j); } catch (e) {} } }
  } catch (e) { $("liveNote").textContent = e.name === "NotFoundError" ? "No port chosen." : "Serial: " + e.message; } };
$("mqttBtn").onclick = () => { const topic = $("mqttTopic").value.trim() || "echo/N1/telemetry";
  const go = () => { try { stopLive(); startLive("Wi-Fi node via MQTT (" + topic + ")"); const c = window.mqtt.connect("wss://broker.hivemq.com:8884/mqtt", { clientId: "echo-web-" + Math.random().toString(16).slice(2, 8), reconnectPeriod: 4000 });
      S.live.mqtt = c; c.on("connect", () => { c.subscribe(topic); $("liveNote").textContent = `Connected to the public test broker. Waiting for messages on ${topic}…`; });
      c.on("message", (t, m) => { try { const j = JSON.parse(m.toString()); liveSample(Math.hypot(j.tilt_x || 0, j.tilt_y || 0), j); } catch (e) {} });
      c.on("error", e => { $("liveNote").textContent = "MQTT: " + e.message; });
    } catch (e) { $("liveNote").textContent = "MQTT: " + e.message; } };
  if (window.mqtt) return go(); $("liveNote").textContent = "Loading the MQTT client…";
  const sc = document.createElement("script"); sc.src = "https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js"; sc.onload = go; sc.onerror = () => { $("liveNote").textContent = "Could not load the MQTT client. Check the internet connection."; }; document.head.appendChild(sc); };

// ---------- AI dialog
window.ECHOAI && window.ECHOAI.mount($("claudeHidden"));
$("gpuNote").textContent = window.ECHOLOCAL.supported() ? "WebGPU found in this browser." : "WebGPU not found in this browser, so this option will not work here.";
$("aiBtn").onclick = () => { $("aiDlg").querySelector(`[value="${S.aiMode}"]`).checked = true; $("aiDlg").showModal(); };
$("aiDlg").addEventListener("close", async () => { if ($("aiDlg").returnValue !== "save") return; const v = $("aiDlg").querySelector("[name=ai]:checked").value;
  if (v === "claude") { S.aiMode = "claude"; $("aiBtn").querySelector("span").textContent = "Briefing: your Claude key"; $("claudeHidden").click(); render(); return; }
  if (v === "local") { S.aiMode = "local"; $("aiBtn").querySelector("span").textContent = "Briefing: loading on-device AI…"; $("aiBtn").classList.add("on");
    const pr = $("aiProg"); pr.hidden = false;
    try { await window.ECHOLOCAL.load((txt, p) => { pr.firstElementChild.style.width = Math.round(p * 100) + "%"; $("aiBtn").querySelector("span").textContent = "On-device AI " + Math.round(p * 100) + "%"; });
      $("aiBtn").querySelector("span").textContent = "Briefing: on-device AI"; }
    catch (e) { S.aiMode = "rules"; $("aiBtn").classList.remove("on"); $("aiBtn").querySelector("span").textContent = "Briefing: rules"; alertNote("On-device AI could not start: " + e.message); }
    render(); return; }
  S.aiMode = "rules"; $("aiBtn").classList.remove("on"); $("aiBtn").querySelector("span").textContent = "Briefing: rules"; render(); });
function alertNote(t) { $("aiBox").innerHTML = `<p class="note">${esc(t)}</p>`; }

addEventListener("resize", () => { clearTimeout(window.__rz); window.__rz = setTimeout(render, 120); });
const want = new URLSearchParams(location.search).get("case") || location.hash.slice(1);
renderCases(); loadCase(CASES.find(c => c.id === want) || CASES[0]);
if (/autoplay/.test(location.search)) setTimeout(() => $("play").click(), 600);
}
