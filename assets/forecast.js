/* ECHO forecaster: decision-grade failure forecasting from a displacement series.
   1. Velocity from trailing linear fits over 3 window lengths.
   2. Inverse-velocity (Fukuzono) fits over 4 look-back lengths: 12 ensemble members.
      A member counts as "accelerating" if 1/v falls with r² ≥ 0.5.
   3. Earliest credible failure (ECF) = 10th percentile of accelerating members (needs ≥ half of members).
   4. Forecast-bias futures: inverse velocity is known to run late on some slopes and early on others,
      so every member is also played at 0.5×, 0.75×, 1×, 1.25× and 1.5× its time-to-failure.
   5. Act-by (last safe moment) = now + shortest biased ECF − clearance time − safety margin.
   6. Levels: 1 watch, 2 prepare and restrict, 3 clear now (the act-by falls before the next reading).
   7. Trend filter (v10), used when the record is noisy: readings scatter by at least half the typical
      step between them (e.g. satellite image correlation). Differencing noise then creates false
      velocities, so instead the displacement curve itself is fitted with the integrated inverse-velocity
      law d = c − k·ln(tf − t), over the last 16, 24 and 32 readings. A window counts as accelerating only if
      the curve beats a straight line by Δχ² ≥ 6 at the record's own noise level, and still by ≥ 4 when any
      single reading is dropped (one bad image cannot raise the level). In this mode failure times are not
      credible, so no act-by deadline is set and the level stops at 2: noisy data alone never orders a clearance. */
window.ECHO_FC = (() => {
  const BIAS = [0.5, 0.75, 1, 1.25, 1.5];
  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const quant = (a, p) => { const s = [...a].sort((x, y) => x - y), k = (s.length - 1) * p, i = Math.floor(k); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i); };
  function linfit(xs, ys) { const n = xs.length; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n;
    let sxx = 0, sxy = 0, ss = 0; for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); ss += (ys[i] - my) ** 2; }
    if (!sxx) return null; const b = sxy / sxx, a = my - b * mx; let res = 0; for (let i = 0; i < n; i++) res += (ys[i] - (a + b * xs[i])) ** 2; return { a, b, r2: ss > 0 ? 1 - res / ss : 0 }; }
  function velocity(t, d, vw) { const out = []; for (let i = 0; i < t.length; i++) { const xs = [], ys = [];
      for (let j = 0; j <= i; j++) if (t[i] - t[j] <= vw + 1e-9) { xs.push(t[j]); ys.push(d[j]); }
      if (xs.length < 3 || t[i] - xs[0] < vw * 0.5) continue; const f = linfit(xs, ys); if (f) out.push([t[i], f.b]); } return out; }
  // noise level of a record, from the data itself: robust scatter of each reading about the line joining its neighbours
  function noiseSigma(t, d) { const r = [];
    for (let i = 1; i < t.length - 1; i++) { const w = (t[i] - t[i - 1]) / ((t[i + 1] - t[i - 1]) || 1); r.push(d[i] - (d[i - 1] + w * (d[i + 1] - d[i - 1]))); }
    if (r.length < 3) return 0; const m = median(r); return 1.4826 * median(r.map(x => Math.abs(x - m))) / Math.sqrt(1.5); }
  // fit d = c − k·ln(tf − t) by profiling tf; compare with a straight line
  function curveFit(t, d, now) { const n = t.length, span = now - t[0] || 1, lin = linfit(t, d); if (!lin) return null;
    let sL = 0; for (let i = 0; i < n; i++) sL += (d[i] - lin.a - lin.b * t[i]) ** 2;
    let best = null; const prof = [];
    for (let j = 0; j < 300; j++) { const tf = now + span * 0.01 * Math.pow(1.025, j), x = t.map(ti => -Math.log(tf - ti)), f = linfit(x, d);
      if (!f || f.b <= 0) continue; let s = 0; for (let i = 0; i < n; i++) s += (d[i] - f.a - f.b * x[i]) ** 2;
      prof.push([tf, s]); if (!best || s < best.s) best = { tf, s, k: f.b, c: f.a }; }
    return { lin, sL, best, prof }; }
  function trendMember(t, d, now, sigma) { const r = curveFit(t, d, now); if (!r) return null;
    const out = { n: t.length, vLin: r.lin.b, acc: false, gain: 0, jack: 0 }; if (!r.best) return out;
    const s2 = Math.max(sigma * sigma, r.best.s / Math.max(1, t.length - 3), 1e-12); out.gain = (r.sL - r.best.s) / s2;
    let jack = Infinity; for (let i = 0; i < t.length; i++) { const q = curveFit(t.filter((_, j) => j !== i), d.filter((_, j) => j !== i), now);
      jack = Math.min(jack, q && q.best ? (q.sL - q.best.s) / s2 : 0); }
    out.jack = jack; out.acc = out.gain >= 6 && jack >= 4;
    if (out.acc) { const ok = r.prof.filter(p => p[1] <= r.best.s + 4 * s2).map(p => p[0]);
      Object.assign(out, { tf: r.best.tf, lo: Math.min(...ok), hi: Math.max(...ok), v: r.best.k / (r.best.tf - now), c: r.best.c, k: r.best.k, x0: t[0] }); }
    return out; }
  const TREND_N = [16, 24, 32];
  // t: days, d: displacement. prec: measurement precision (same unit as d). clear/margin: days.
  function assess(t, d, prec, clear, margin) {
    const now = t[t.length - 1], gaps = []; for (let i = Math.max(1, t.length - 14); i < t.length; i++) gaps.push(t[i] - t[i - 1]);
    const dtm = Math.max(0.04, gaps.length ? median(gaps) : 1); let members = 0; const tf = [], fits = [];
    for (const kv of [3, 5, 8]) { const vs = velocity(t, d, kv * dtm);
      for (const kf of [6, 9, 12, 16]) { members++; const xs = [], ys = [];
        for (const [x, v] of vs) if (v > 0 && now - x <= kf * dtm) { xs.push(x); ys.push(1 / v); }
        if (xs.length < 4) continue; const f = linfit(xs, ys);
        if (f && f.b < 0 && f.r2 >= 0.5) { const t_f = Math.max(now, -f.a / f.b); tf.push(t_f); fits.push({ kv, kf, a: f.a, b: f.b, r2: f.r2, tf: t_f, x0: xs[0] }); } } }
    const vS = velocity(t, d, 4 * dtm), vL = velocity(t, d, 16 * dtm);
    // latest velocity estimate within two sampling intervals; long-term rate falls back to the record's average rate
    const lastV = (arr) => arr.length && now - arr[arr.length - 1][0] <= 2 * dtm ? arr[arr.length - 1][1] : null;
    const vs_ = Math.max(0, lastV(vS) ?? (lastV(velocity(t, d, 8 * dtm)) ?? 0));
    const vl_ = lastV(vL) ?? (now - t[0] >= 4 * dtm ? (d[d.length - 1] - d[0]) / (now - t[0]) : vs_);
    const floor = prec / (4 * dtm), R = Math.max(0, vs_) / Math.max(vl_, floor), facc = tf.length / members;
    const ecf = facc >= 0.5 ? quant(tf, 0.1) : null;
    const actBy = ecf === null ? null : now + Math.min(...BIAS.map(b => b * (ecf - now))) - clear - margin;
    let lvl = 0; if (R >= 1.5 || facc >= 0.25) lvl = 1; if (facc >= 0.5 && R >= 1.5) lvl = 2; if (lvl === 2 && actBy !== null && actBy - now <= dtm) lvl = 3;
    // share of scenarios (member × bias) failing within h days; non-accelerating members never fail inside the horizon
    const pWithin = h => { let n = 0; for (const x of tf) for (const b of BIAS) if (b * (x - now) <= h) n++; return n / (members * BIAS.length); };
    // the "textbook" single forecast: one inverse-velocity line (5-sample velocity, 9-sample look-back)
    const tb = fits.find(f => f.kv === 5 && f.kf === 9) || null;
    const noisy = floor > Math.max(vs_, 1e-9) * 0.5;
    // record-level noise check: switch to the trend filter when readings scatter by ≥ half the typical step
    const steps = []; for (let i = Math.max(1, t.length - 32); i < t.length; i++) steps.push(Math.abs(d[i] - d[i - 1]));
    const sigma = noiseSigma(t, d), typStep = steps.length ? median(steps) : 0;
    if (t.length >= 12 && sigma >= 0.5 * typStep) {
      const trend = TREND_N.filter(N => t.length >= N).map(N => trendMember(t.slice(-N), d.slice(-N), now, sigma)).filter(Boolean);
      const accM = trend.filter(m => m.acc), tMembers = TREND_N.length, tfacc = accM.length / tMembers;
      // filtered velocity: straight-line rate over the last 16 readings (or fewer), long-term rate over the last 32
      const vShort = Math.max(0, linfit(t.slice(-16), d.slice(-16))?.b ?? 0), vLongT = linfit(t.slice(-32), d.slice(-32))?.b ?? vShort;
      const vF = vShort; // the curve's own end slope is not used: it inherits the unreliable failure time
      const RF = vF / Math.max(vLongT, sigma / Math.max(dtm * 16, 1e-9));
      let lvlT = 0; if (RF >= 1.5 || tfacc >= 0.25) lvlT = 1; if (tfacc >= 0.5 && RF >= 1.5) lvlT = 2;
      return { mode: "trend", now, dtm, v: vF, vLong: vLongT, R: RF, facc: tfacc, members, tf: [], fits: [], ecf: null, p50: null, p90: null,
        actBy: null, lvl: lvlT, pWithin: () => 0, textbook: null, noisy: true, sigma, typStep, trend, trendAcc: accM.length, trendMembers: tMembers };
    }
    return { mode: "fits", sigma, typStep, now, dtm, v: vs_, vLong: vl_, R, facc, members, tf, fits, ecf, p50: tf.length ? quant(tf, 0.5) : null, p90: tf.length ? quant(tf, 0.9) : null,
      actBy, lvl, pWithin, textbook: tb ? tb.tf : null, noisy };
  }
  // run over a series step by step, as if live. series: [[isoDate|days, value]]
  function replay(cs) {
    const T0 = new Date(cs.data[0][0]).getTime(), t = cs.data.map(p => (new Date(p[0]).getTime() - T0) / 864e5), d = cs.data.map(p => p[1]);
    const F = cs.failure ? (new Date(cs.failure).getTime() - T0) / 864e5 : null, steps = [];
    for (let k = 8; k <= t.length; k++) steps.push(assess(t.slice(0, k), d.slice(0, k), cs.precision, cs.clearH / 24, cs.marginH / 24));
    return { T0, t, d, F, steps };
  }
  // honest scorecard for a replayed real case
  function score(rp) { const S = rp.steps, F = rp.F; if (F === null) return null;
    const first = L => { const s = S.find(x => x.lvl >= L); return s ? F - s.now : null; };
    const withAct = S.filter(s => s.actBy !== null), actOk = withAct.filter(s => s.actBy < F).length;
    const withTb = S.filter(s => s.textbook !== null && F - s.now <= 14), tbLate = withTb.filter(s => s.textbook > F).length;
    return { firstWatch: first(1), firstPrepare: first(2), firstClear: first(3), actSteps: withAct.length, actOk, tbSteps: withTb.length, tbLate };
  }
  return { assess, replay, score, BIAS, quant, median, velocity, linfit, noiseSigma, curveFit };
})();
if (typeof module !== "undefined") module.exports = window.ECHO_FC;
