// ECHO agent connector.
// Agents always run on deterministic rules over the simulators. If a Claude API key is connected
// (kept only in this browser), the Critic and Recommender agents also write their reasoning with Claude,
// using only the numbers the simulator produced. Production deployments route this through a server.
window.ECHOAI = (() => {
  const K = "echo.anthropic.key", M = "echo.anthropic.model";
  const store = { get: k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } },
    set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
  let sample = null;
  (async () => { try { if (window.claude && typeof window.claude.use === "function") sample = await window.claude.use("sample"); } catch (e) {} })();
  const has = () => !!(sample || store.get(K));
  async function ask(system, user, maxTokens = 1200) {
    if (sample) { const r = await sample([{ role: "user", content: system + "\n\n" + user }], { modelTier: "default" }); return r.text; }
    const key = store.get(K); if (!key) return null;
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model: store.get(M) || "claude-sonnet-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }) });
    if (!r.ok) throw new Error(`Claude API returned ${r.status}`);
    const j = await r.json(); return (j.content || []).map(c => c.text || "").join("");
  }
  const json = t => { const a = t.indexOf("{"), b = t.lastIndexOf("}"); return JSON.parse(t.slice(a, b + 1)); };
  function mount(btn, onChange) {
    const dlg = document.createElement("dialog"); dlg.className = "aidlg";
    dlg.innerHTML = `<form method="dialog"><h3>Connect Claude agents</h3>
      <p>ECHO's agents always run on fixed rules over the simulation. With a Claude API key, the Critic and the Recommender also reason and write in plain language, using only the simulator's numbers.</p>
      <label>Anthropic API key<input type="password" name="k" autocomplete="off" placeholder="sk-ant-…"></label>
      <label>Model<select name="m"><option value="claude-sonnet-5-5">Claude Sonnet 5.5 (fast)</option><option value="claude-opus-5-5">Claude Opus 5.5 (deepest)</option><option value="claude-haiku-5-5">Claude Haiku 5.5 (cheapest)</option></select></label>
      <p class="fine">The key is stored only in this browser and sent only to api.anthropic.com. For a production deployment, route calls through your own server instead.</p>
      <div class="row"><button value="clear" class="ghost">Disconnect</button><span></span><button value="cancel" class="ghost">Cancel</button><button value="save" class="solid">Save</button></div></form>`;
    document.body.appendChild(dlg);
    const paint = () => { btn.classList.toggle("on", has()); btn.querySelector("span").textContent = sample ? "Claude agents: live" : has() ? "Claude agents: connected" : "Rule-based agents"; };
    btn.addEventListener("click", () => { dlg.querySelector("[name=k]").value = store.get(K); dlg.querySelector("[name=m]").value = store.get(M) || "claude-sonnet-5-5"; dlg.showModal(); });
    dlg.addEventListener("close", () => { const v = dlg.returnValue;
      if (v === "save") { store.set(K, dlg.querySelector("[name=k]").value.trim()); store.set(M, dlg.querySelector("[name=m]").value); }
      if (v === "clear") store.set(K, ""); paint(); onChange && onChange(); });
    setTimeout(paint, 300); paint();
  }
  return { has, ask, json, mount };
})();
