// OpenRouter as a second way to run a compose turn, so a turn can be tried on
// models that are not Anthropic's.
//
// Compose talks to a model through one call shape, the Anthropic SDK's
// `client.messages.stream(params).finalMessage()` (mcp/composeTurn.mjs, the
// critic and the planner). This file is a client of that shape that sends the
// request to OpenRouter's chat completions endpoint instead and hands the
// reply back as an Anthropic message, so none of the three learned anything.
//
// Which client a request goes to is the model id's: an OpenRouter id has a
// vendor in front of a slash ("openai/gpt-5", "google/gemini-2.5-pro"), an
// Anthropic one has none. routedClient picks per request, so one turn can
// plan on one side and build on the other.
//
// Plain JS with no imports, for lib/composeModels.js's reasons: the route,
// the studio page, the compose job's Durable Object and node --test read it.

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/** Whether a model id is OpenRouter's (vendor/model) rather than Anthropic's. */
export const isOpenRouterModel = (id) => typeof id === "string" && id.includes("/");

const MODEL_ID = /^[A-Za-z0-9._:-]+\/[A-Za-z0-9._:\/-]+$/;

/** The deploy's COMPOSE_OPENROUTER_MODELS (ids split by commas, spaces or
 *  newlines) as menu entries: well-formed ids only, distinct, forty at most. */
export function openRouterModels(list) {
  const ids = String(list || "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length <= 80 && MODEL_ID.test(s));
  return ids
    .filter((id, i) => ids.indexOf(id) === i)
    .slice(0, 40)
    .map((id) => ({ id, label: id }));
}

// A reply's reasoning as OpenRouter sent it, kept as a block of its own in the
// Anthropic-shaped content so it goes back with the next request: some models
// refuse a tool result whose call arrives without the reasoning that made it.
const REASONING = "openrouter_reasoning";

const textOf = (blocks) => blocks.filter((b) => b && b.type === "text").map((b) => b.text || "").join("\n");

/** An Anthropic messages request as an OpenRouter chat completions body. */
export function toChatRequest(p) {
  const messages = [];
  const system = typeof p.system === "string" ? p.system : textOf(Array.isArray(p.system) ? p.system : []);
  if (system) messages.push({ role: "system", content: system });
  for (const m of p.messages || []) {
    if (typeof m.content === "string") {
      messages.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks = Array.isArray(m.content) ? m.content : [];
    const text = textOf(blocks);
    if (m.role === "assistant") {
      const calls = blocks
        .filter((b) => b.type === "tool_use")
        .map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      const kept = blocks.find((b) => b.type === REASONING);
      messages.push({
        role: "assistant",
        content: text || (calls.length ? null : ""),
        ...(calls.length ? { tool_calls: calls } : {}),
        ...(kept ? { reasoning_details: kept.details } : {}),
      });
      continue;
    }
    // A user turn: each tool result is a message of its own, then any words.
    for (const b of blocks) {
      if (b.type !== "tool_result") continue;
      messages.push({ role: "tool", tool_call_id: b.tool_use_id, content: typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? "") });
    }
    if (text) messages.push({ role: "user", content: text });
  }
  const effort = p.output_config?.effort;
  return {
    model: p.model,
    messages,
    stream: true,
    usage: { include: true },
    ...(p.max_tokens ? { max_tokens: p.max_tokens } : {}),
    ...(effort ? { reasoning: { effort: effort === "low" || effort === "medium" ? effort : "high" } } : {}),
    ...(p.tools?.length
      ? { tools: p.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) }
      : {}),
  };
}

const STOP = { length: "max_tokens", tool_calls: "tool_use", content_filter: "refusal" };

/** What a stream added up to, as an Anthropic message. */
export function fromChat(acc) {
  const content = [];
  const details = acc.reasoning.filter(Boolean);
  if (details.length) content.push({ type: REASONING, details });
  if (acc.text) content.push({ type: "text", text: acc.text });
  const stamp = Date.now().toString(36);
  acc.calls.filter(Boolean).forEach((c, i) => {
    let input = {};
    try {
      const parsed = JSON.parse(c.args || "{}");
      if (parsed && typeof parsed === "object") input = parsed;
    } catch {
      // Arguments that do not parse: a call the length limit cut, which the
      // turn refuses by its stop reason, or a model's mistake, which the tool
      // then answers with what it needed.
    }
    content.push({ type: "tool_use", id: c.id || `or_${stamp}_${i}`, name: c.name || "", input });
  });
  const u = acc.usage || {};
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  const written = u.prompt_tokens_details?.cache_write_tokens || 0;
  const hasCalls = content.some((b) => b.type === "tool_use");
  return {
    role: "assistant",
    model: acc.model,
    content,
    stop_reason: STOP[acc.finish] || (hasCalls ? "tool_use" : "end_turn"),
    usage: {
      // OpenAI's prompt count includes what was read from a cache; Anthropic's
      // input count does not.
      input_tokens: Math.max(0, (u.prompt_tokens || 0) - cached - written),
      output_tokens: u.completion_tokens || 0,
      cache_read_input_tokens: cached,
      cache_creation_input_tokens: written,
      // What OpenRouter says the request cost, in dollars: there is no price
      // table for its models here (lib/composePricing.js).
      ...(typeof u.cost === "number" ? { cost_usd: u.cost } : {}),
    },
  };
}

// Reasoning arrives in pieces by index; the strings are joined and the rest
// (type, id, format, signature) is whatever the last piece said.
function addReasoning(list, piece) {
  const i = Number.isInteger(piece.index) ? piece.index : list.length ? list.length - 1 : 0;
  const cur = list[i] || (list[i] = {});
  for (const [k, v] of Object.entries(piece)) {
    if (v == null) continue;
    if ((k === "text" || k === "summary" || k === "data") && typeof v === "string") cur[k] = (cur[k] || "") + v;
    else cur[k] = v;
  }
}

/** Fold one server-sent line into the reply so far. Throws on an error event. */
export function takeLine(acc, line) {
  if (!line.startsWith("data:")) return;
  const data = line.slice(5).trim();
  if (!data || data === "[DONE]") return;
  let chunk;
  try {
    chunk = JSON.parse(data);
  } catch {
    return;
  }
  if (chunk.error) throw new Error(`OpenRouter ${chunk.error.code ?? "error"}: ${chunk.error.message ?? "the request failed"}`);
  if (chunk.model) acc.model = chunk.model;
  if (chunk.usage) acc.usage = chunk.usage;
  const choice = chunk.choices?.[0];
  if (!choice) return;
  if (choice.error) throw new Error(`OpenRouter ${choice.error.code ?? "error"}: ${choice.error.message ?? "the request failed"}`);
  if (choice.finish_reason) acc.finish = choice.finish_reason;
  const d = choice.delta || {};
  if (typeof d.content === "string") acc.text += d.content;
  for (const r of d.reasoning_details || []) addReasoning(acc.reasoning, r);
  for (const c of d.tool_calls || []) {
    const i = Number.isInteger(c.index) ? c.index : 0;
    const cur = acc.calls[i] || (acc.calls[i] = { id: "", name: "", args: "" });
    if (c.id) cur.id = c.id;
    if (c.function?.name) cur.name = c.function.name;
    if (typeof c.function?.arguments === "string") cur.args += c.function.arguments;
  }
}

async function readStream(res) {
  const acc = { text: "", calls: [], reasoning: [], finish: null, usage: null, model: null };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      takeLine(acc, buf.slice(0, i).trim());
      buf = buf.slice(i + 1);
    }
  }
  takeLine(acc, buf.trim());
  return acc;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A client of the Anthropic SDK's shape that runs on OpenRouter.
 * @param {{ apiKey: string, fetch?: typeof fetch, referer?: string, title?: string, retries?: number, wait?: number }} opts
 */
export function openRouterClient({ apiKey, fetch: f = globalThis.fetch, referer = "", title = "seqbaby", retries = 2, wait = 1000 }) {
  const send = async (params) => {
    const body = JSON.stringify(toChatRequest(params));
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await f(OPENROUTER_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            ...(referer ? { "http-referer": referer } : {}),
            ...(title ? { "x-title": title } : {}),
          },
          body,
        });
      } catch (e) {
        if (attempt < retries) { await sleep(wait * (attempt + 1)); continue; }
        throw new Error(`OpenRouter: ${e?.message ?? e}`);
      }
      if (res.ok) return fromChat(await readStream(res));
      // Too many requests or the far side falling over: worth another go.
      if ((res.status === 429 || res.status >= 500) && attempt < retries) { await sleep(wait * (attempt + 1)); continue; }
      let said = "";
      try {
        const t = await res.text();
        try { said = JSON.parse(t)?.error?.message || t; } catch { said = t; }
      } catch {
        // no body to read
      }
      throw new Error(`OpenRouter ${res.status}: ${String(said).slice(0, 500) || "the request failed"}`);
    }
  };
  return { messages: { stream: (params) => ({ finalMessage: () => send(params) }) } };
}

/**
 * One client over both: each request goes to OpenRouter or to Anthropic by
 * its model id. Either side may be missing; a request for it then fails
 * saying which key it wanted.
 */
export function routedClient({ anthropic = null, openRouter = null }) {
  return {
    messages: {
      stream(params) {
        const viaRouter = isOpenRouterModel(params.model);
        const c = viaRouter ? openRouter : anthropic;
        if (c) return c.messages.stream(params);
        const err = new Error(viaRouter ? `OpenRouter: no OpenRouter key to run ${params.model} on.` : `no Anthropic key to run ${params.model} on.`);
        return { finalMessage: () => Promise.reject(err) };
      },
    },
  };
}

/** Whether a failure came from the OpenRouter side (its errors say so). */
export const isOpenRouterError = (err) => /^OpenRouter\b/.test(String(err?.message ?? err));
