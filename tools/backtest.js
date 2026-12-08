// Backtest ECHO's forecaster on the real replay cases, as if live (one reading at a time).
// Run from the echo-site folder:  node tools/backtest.js [path/to/forecast.js]   (default: this version's)
global.window = global;
const path = require("path");
require(process.argv[2] ? path.resolve(process.argv[2]) : "../assets/forecast.js"); require("../assets/cases.js");
const FC = window.ECHO_FC;
for (const cs of window.ECHO_CASES) {
  const rp = FC.replay(cs), sc = FC.score(rp), S = rp.steps;
  const early = S.filter(s => rp.F - s.now > 60 && s.lvl >= 2).length;  // Prepare or higher more than 60 days out
  const modes = [...new Set(S.map(s => s.mode || "fits"))].join("+");
  console.log(`\n== ${cs.name}: ${S.length} readings replayed, mode ${modes}`);
  const f = x => x === null ? "never" : `${x.toFixed(1)} days before failure`;
  console.log(`first Watch: ${f(sc.firstWatch)} | first Prepare: ${f(sc.firstPrepare)} | first Clear: ${f(sc.firstClear)}`);
  console.log(`act-by deadlines issued: ${sc.actSteps}, before the real failure: ${sc.actOk} | Prepare+ more than 60 days out: ${early}`);
  console.log("last readings (level, days left):", S.slice(-14).map(s => `${s.lvl}@${(rp.F - s.now).toFixed(1)}`).join(" "));
}
