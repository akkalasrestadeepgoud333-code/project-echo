// ECHO Ground engine: slope stability early warning.
// Infinite-slope factor of safety with a rising water table, rate-dependent creep with tertiary acceleration,
// inverse-velocity time-of-failure forecasting (Fukuzono), and TARP levels. Pure JS (browser + Node).
const ECHO_GROUND = (() => {
  const GW = 9.81, DT = 10 / 60;   // hours per step (10 minutes)
  const CASES = {
    mine: { name: "Open-pit mine highwall", place: "Ramagundam coalfield, Telangana", lat: 18.76, lon: 79.47, beta: 42, z: 12, c: 60, phi: 34, gamma: 22, m0: .28, kin: .055, kout: .035,
      height: 90, zones: ["Bench 1 north", "Bench 1 centre", "Bench 2 north", "Bench 2 centre", "Bench 2 south", "Bench 3 centre", "Bench 3 south", "Crest south"],
      weak: [1, 1.04, .97, .86, .93, 1.02, .98, 1.06], wet: [1, .9, 1.1, 1.35, 1.15, .95, 1, .85],
      people: [10, 12, 8, 14, 9, 6, 6, 4], unit: "workers", lossPerHour: 600000, lossLabel: "lost production", blast: true,
      thr: [.25, 1, 3], who: "Mine manager", unitName: "zone" },
    road: { name: "Hill highway cut slope", place: "NH-5, Kinnaur, Himachal Pradesh", lat: 31.55, lon: 78.25, beta: 52, z: 4, c: 24, phi: 36, gamma: 20, m0: .22, kin: .08, kout: .06,
      height: 45, zones: ["Km 312.2", "Km 312.4", "Km 312.6", "Km 312.8", "Km 313.0", "Km 313.2", "Km 313.4", "Km 313.6"],
      weak: [1.05, 1, .96, .88, .84, .95, 1.02, 1.04], wet: [.9, 1, 1.1, 1.25, 1.4, 1.1, .95, .9],
      people: [18, 18, 18, 18, 18, 18, 18, 18], unit: "road users", lossPerHour: 150000, lossLabel: "detour and delay cost", blast: false,
      thr: [.35, 1.2, 3.5], who: "Executive Engineer (NH division)", unitName: "chainage" },
    tailings: { name: "Tailings dam embankment", place: "Tailings storage facility, Jharkhand", lat: 22.8, lon: 86.2, beta: 24, z: 7, c: 7, phi: 31, gamma: 19, m0: .45, kin: .034, kout: .022,
      height: 28, zones: ["Chainage 0+100", "0+200", "0+300", "0+400", "0+500", "0+600", "0+700", "0+800"],
      weak: [1.04, 1, .97, .9, .86, .94, 1, 1.03], wet: [.95, 1, 1.05, 1.2, 1.35, 1.15, 1, .95],
      people: [40, 60, 90, 140, 160, 110, 70, 40], unit: "people downstream", lossPerHour: 250000, lossLabel: "plant stoppage", blast: false,
      thr: [.1, .4, 1.5], who: "Dam safety officer", unitName: "section" },
  };
  // rainfall scenarios over 72 h (mm per hour)
  function rainScenario(kind, live) {
    const r = new Float32Array(72);
    if (kind === "live" && live) for (let h = 0; h < 72; h++) r[h] = live[h] || 0;
    else if (kind === "monsoon") for (let h = 0; h < 72; h++) r[h] = h < 6 ? 2 : h < 30 ? 4 + 3 * Math.sin(h / 3) ** 2 : h < 36 ? 16 : h < 48 ? 3 : 0;
    else if (kind === "cloudburst") for (let h = 0; h < 72; h++) r[h] = h >= 18 && h < 21 ? [32, 48, 26][h - 18] : h >= 21 && h < 26 ? 4 : 0;
    else if (kind === "steady") for (let h = 0; h < 72; h++) r[h] = h < 48 ? 3.2 : 0;
    return r;
  }
  // actions: { blastStop, dewaterAt (h or null), unloadAt (h or null), evac: "none" | "now" | "L1" | "L2" | "L3", targeted: bool }
  function simulate(cs, rain, act, opt = {}) {
    const C = CASES[cs], n = C.zones.length, steps = 72 / DT, rf = opt.rf ?? 1, dphi = opt.dphi ?? 0;
    const st = C.zones.map((_, i) => ({ m: C.m0 * (opt.m0f ?? 1), D: 0, disp: 0, failed: null, v: 0 }));
    const series = C.zones.map(() => ({ fs: [], v: [], disp: [], m: [], tarp: [] })), rainS = [], ppv = [];
    const tanb = Math.tan(C.beta * Math.PI / 180), sb = Math.sin(C.beta * Math.PI / 180), cb = Math.cos(C.beta * Math.PI / 180);
    let evacAt = act.evac === "now" ? 0 : null; const zoneEvac = new Array(n).fill(act.evac === "now" ? 0 : null);
    let firstLevel = [null, null, null, null], failures = [];
    for (let s = 0; s <= steps; s++) {
      const t = s * DT, h = Math.min(71, Math.floor(t)), r = rain[h] * rf;
      const blasting = C.blast && !act.blastStop && (t % 24 >= 13.5 && t % 24 < 13.5 + DT * 1.01);
      rainS.push(r); ppv.push(blasting ? 18 + 6 * Math.random() : 0);
      let levelNow = 0;
      for (let i = 0; i < n; i++) {
        const z = st[i]; if (z.failed !== null) { series[i].fs.push(.8); series[i].v.push(80); series[i].disp.push(z.disp); series[i].m.push(z.m); series[i].tarp.push(3); continue; }
        const kout = C.kout * (act.dewaterAt !== null && act.dewaterAt !== undefined && t >= act.dewaterAt + 6 ? 3.2 : 1);
        z.m += (C.kin * C.wet[i] * r / 10 * (1 - z.m) - kout * (z.m - C.m0)) * DT; z.m = Math.max(0, Math.min(1, z.m));
        const c = C.c * C.weak[i], phi = (C.phi + dphi) * Math.PI / 180;
        let fs = c / (C.gamma * C.z * sb * cb) + (1 - z.m * GW / C.gamma) * Math.tan(phi) / tanb;
        if (act.unloadAt !== null && act.unloadAt !== undefined && t >= act.unloadAt + 12) fs += .05;
        if (blasting) fs -= .04;
        // creep: rate rises exponentially as FS falls; below ~1.02 damage accumulates and the slope accelerates
        if (fs < 1.02) z.D += (1.02 - fs) * .9 * DT; else z.D = Math.max(0, z.D - .002 * DT);
        const vb = .015 * Math.exp(26 * (1.14 - fs));
        z.v = Math.min(120, vb / Math.max(.02, 1 - z.D)); z.disp += z.v * DT;
        if (z.D >= .98 || z.v >= 60) { z.failed = t; failures.push({ i, t }); }
        const lvl = z.v >= C.thr[2] ? 3 : z.v >= C.thr[1] ? 2 : z.v >= C.thr[0] ? 1 : 0;
        series[i].fs.push(fs); series[i].v.push(z.v); series[i].disp.push(z.disp); series[i].m.push(z.m); series[i].tarp.push(lvl);
        levelNow = Math.max(levelNow, lvl);
        // trigger-based evacuation
        const trig = act.evac === "L1" ? 1 : act.evac === "L2" ? 2 : act.evac === "L3" ? 3 : 9;
        const inspect = act.evac === "visual" && (t % 12) >= 6 && (t % 12) < 6 + DT * 1.01 && z.disp > 25;   // walk-over inspection twice a day sees cracks once ~25 mm has opened
        if (lvl >= trig || inspect) { if (act.targeted) { for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) if (zoneEvac[k] === null) zoneEvac[k] = t; } else if (evacAt === null) evacAt = t; }
      }
      for (let L = 1; L <= 3; L++) if (levelNow >= L && firstLevel[L] === null) firstLevel[L] = t;
    }
    // consequences
    const ev = i => { const a = act.targeted ? zoneEvac[i] : evacAt; return a; };
    let exposed = 0, closureH = 0;
    failures.forEach(f => { const a = ev(f.i); if (a === null || a + .5 > f.t) exposed += C.people[f.i]; });   // 30 min to clear a zone
    if (act.targeted) closureH = zoneEvac.reduce((s, a) => s + (a === null ? 0 : (72 - a) / n), 0);
    else closureH = evacAt === null ? 0 : 72 - evacAt;
    if (!act.targeted && evacAt === null && failures.length) closureH += 24;            // unplanned stoppage after a failure
    const actionCost = (act.dewaterAt !== null && act.dewaterAt !== undefined ? (cs === "tailings" ? 900000 : 650000) : 0) + (act.unloadAt !== null && act.unloadAt !== undefined ? 400000 : 0) + (act.blastStop && C.blast ? 72 / 24 * 150000 : 0);
    const lossCost = closureH * C.lossPerHour + actionCost + failures.length * (cs === "tailings" ? 25000000 : cs === "road" ? 3000000 : 8000000);
    return { series, rain: rainS, ppv, failures, firstLevel, exposed, closureH, cost: lossCost, actionCost, evacAt, zoneEvac, steps };
  }
  // inverse-velocity forecast on one zone up to step s
  function inverseVelocity(ser, s, win = 72) {
    const a = Math.max(0, s - win), pts = []; for (let k = a; k <= s; k++) { const v = ser.v[k]; if (v > 1e-3) pts.push([k * DT, 1 / v]); }
    if (pts.length < 12) return null;
    const n = pts.length, mx = pts.reduce((q, p) => q + p[0], 0) / n, my = pts.reduce((q, p) => q + p[1], 0) / n;
    let sxy = 0, sxx = 0; pts.forEach(([x, y]) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; });
    const b = sxy / sxx, a0 = my - b * mx; if (b >= -1e-4) return { trend: "stable", b };
    const tf = -a0 / b; let res = 0; pts.forEach(([x, y]) => res += (y - (a0 + b * x)) ** 2); const se = Math.sqrt(res / Math.max(1, n - 2));
    return { trend: "accelerating", tf, a: a0, b, se, span: Math.abs(se / b) };
  }
  const FUT = []; for (const rf of [.7, 1, 1.4]) for (const dphi of [-2, 0, 2]) FUT.push({ rf, dphi, central: rf === 1 && dphi === 0 });
  function assess(cs, rain, act) {
    const res = FUT.map(f => { const r = simulate(cs, rain, act, f); const status = r.exposed > 0 ? "red" : r.failures.length ? "amber" : "green"; return { ...f, r, status }; });
    const c = res.find(x => x.central).r;
    return { central: c, futures: res.map(x => ({ rf: x.rf, dphi: x.dphi, central: x.central, status: x.status, exposed: x.r.exposed, failures: x.r.failures.length, cost: x.r.cost })),
      safe: res.filter(x => x.status !== "red").length, green: res.filter(x => x.status === "green").length,
      expCost: res.reduce((s, x) => s + x.r.cost, 0) / res.length, maxExposed: Math.max(...res.map(x => x.r.exposed)) };
  }
  return { CASES, rainScenario, simulate, inverseVelocity, assess, FUT, DT };
})();
if (typeof window !== "undefined") window.ECHO_GROUND = ECHO_GROUND;
if (typeof module !== "undefined") module.exports = ECHO_GROUND;
