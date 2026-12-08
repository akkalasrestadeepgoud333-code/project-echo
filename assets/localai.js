// ECHO free on-device AI (optional).
// Runs an open-weight language model inside the browser with WebLLM over WebGPU: no key, no server, no cost.
// The model only rewrites the engine's numbers as a briefing; it never produces a forecast or a threshold.
// Status: prototype. Needs Chrome or Edge with WebGPU and about 1 GB of free disk for the first download.
window.ECHOLOCAL = (() => {
  const MODEL = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
  const LIB = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.83/+esm";
  let engine = null, loading = null;
  const supported = () => typeof navigator !== "undefined" && !!navigator.gpu;
  async function load(onProgress) {
    if (engine) return engine;
    if (!supported()) throw new Error("This browser has no WebGPU. Use Chrome or Edge on a computer with a graphics chip.");
    if (!loading) loading = (async () => {
      const webllm = await import(LIB);
      engine = await webllm.CreateMLCEngine(MODEL, { initProgressCallback: p => onProgress && onProgress(p.text || "", p.progress || 0) });
      return engine;
    })();
    try { return await loading; } catch (e) { loading = null; throw e; }
  }
  async function ask(system, user, maxTokens = 450) {
    const e = await load();
    const r = await e.chat.completions.create({ messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.2, max_tokens: maxTokens });
    return r.choices?.[0]?.message?.content || "";
  }
  // flag numbers in the AI text that do not appear in the engine's facts
  function unverifiedNumbers(text, facts) {
    const known = new Set((JSON.stringify(facts).match(/-?\d+(\.\d+)?/g) || []).map(n => String(+n)));
    return (text.match(/-?\d+(\.\d+)?/g) || []).filter(n => !known.has(String(+n)) && +n > 1);
  }
  return { supported, load, ask, unverifiedNumbers, MODEL, ready: () => !!engine };
})();
