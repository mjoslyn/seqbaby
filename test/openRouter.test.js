// OpenRouter as a second way to run a compose turn (lib/openRouter.js): the
// request and the reply translated both ways, the routing by model id, and a
// whole turn run through it against a scripted endpoint.
import test from "node:test";
import assert from "node:assert/strict";
import {
  OPENROUTER_URL, fromChat, isOpenRouterError, isOpenRouterModel, openRouterClient, openRouterModels, routedClient, takeLine, toChatRequest,
} from "../lib/openRouter.js";
import { allowedModels, pickedModel, COMPOSE_MODELS } from "../lib/composeModels.js";
import { turnCost } from "../lib/composePricing.js";
import { turnSpend } from "../lib/data/composeTurns.js";
import { describeTurnFailure, isOutOfCredit } from "../lib/composeKey.js";
import { runComposeTurn } from "../mcp/composeTurn.mjs";
import * as sb from "../public/js/songBuilder.js";

/** A response whose body streams these chunks as server-sent events. */
const sse = (chunks, { split = 0 } = {}) => {
  const text = `: OPENROUTER PROCESSING\n\n${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`;
  const bytes = new TextEncoder().encode(text);
  // Cut anywhere, a multi-byte character included: the reader has to cope.
  const parts = split ? [bytes.slice(0, split), bytes.slice(split)] : [bytes];
  return new Response(new ReadableStream({ start(c) { for (const p of parts) c.enqueue(p); c.close(); } }), { status: 200 });
};
const delta = (d, more = {}) => ({ choices: [{ delta: d, ...more }] });

test("which ids are OpenRouter's, and the deploy's list of them", () => {
  assert.equal(isOpenRouterModel("openai/gpt-5"), true);
  assert.equal(isOpenRouterModel("claude-sonnet-5-5"), false);
  assert.equal(isOpenRouterModel(null), false);
  assert.deepEqual(
    openRouterModels("openai/gpt-5, google/gemini-2.5-pro:free\nopenai/gpt-5 claude-opus-5-5 bad/<id>").map((m) => m.id),
    ["openai/gpt-5", "google/gemini-2.5-pro:free"],
  );
  assert.deepEqual(openRouterModels(undefined), []);
});

test("the menu: OpenRouter models join the pickers' list and nobody else's", () => {
  const or = openRouterModels("openai/gpt-5");
  assert.equal(allowedModels({ picker: true }), COMPOSE_MODELS);
  const menu = allowedModels({ picker: true, openRouter: or });
  assert.equal(menu.length, COMPOSE_MODELS.length + 1);
  assert.equal(pickedModel("openai/gpt-5", menu), "openai/gpt-5");
  assert.equal(pickedModel("openai/other", menu), null);
  assert.ok(!allowedModels({ unlocked: true, openRouter: or }).some((m) => m.id === "openai/gpt-5"));
  assert.deepEqual(allowedModels({ openRouter: or }), []);
});

test("a request is translated: system, tools, tool calls and their results", () => {
  const body = toChatRequest({
    model: "openai/gpt-5",
    max_tokens: 1000,
    output_config: { effort: "xhigh" },
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: "be a composer", cache_control: { type: "ephemeral" } }],
    tools: [{ name: "add_track", description: "adds one", input_schema: { type: "object", properties: {} } }],
    messages: [
      { role: "user", content: "a kick please" },
      { role: "assistant", content: [
        { type: "openrouter_reasoning", details: [{ type: "reasoning.encrypted", data: "abc" }] },
        { type: "text", text: "On it." },
        { type: "tool_use", id: "c1", name: "add_track", input: { engine: "dm:808-kick" } },
      ] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "added", is_error: false }] },
    ],
  });
  assert.equal(body.model, "openai/gpt-5");
  assert.equal(body.stream, true);
  assert.deepEqual(body.reasoning, { effort: "high" });
  assert.equal(body.cache_control, undefined);
  assert.deepEqual(body.tools[0], { type: "function", function: { name: "add_track", description: "adds one", parameters: { type: "object", properties: {} } } });
  assert.deepEqual(body.messages.map((m) => m.role), ["system", "user", "assistant", "tool"]);
  const a = body.messages[2];
  assert.equal(a.content, "On it.");
  assert.deepEqual(a.tool_calls, [{ id: "c1", type: "function", function: { name: "add_track", arguments: '{"engine":"dm:808-kick"}' } }]);
  assert.deepEqual(a.reasoning_details, [{ type: "reasoning.encrypted", data: "abc" }]);
  assert.deepEqual(body.messages[3], { role: "tool", tool_call_id: "c1", content: "added" });
});

test("a stream is folded into an Anthropic message", () => {
  const acc = { text: "", calls: [], reasoning: [], finish: null, usage: null, model: null };
  const lines = [
    ": keep alive",
    `data: ${JSON.stringify(delta({ reasoning_details: [{ type: "reasoning.text", index: 0, text: "thin" }] }))}`,
    `data: ${JSON.stringify(delta({ reasoning_details: [{ type: "reasoning.text", index: 0, text: "king", signature: "sig" }] }))}`,
    `data: ${JSON.stringify(delta({ content: "Here " }))}`,
    `data: ${JSON.stringify(delta({ content: "goes." }))}`,
    `data: ${JSON.stringify(delta({ tool_calls: [{ index: 0, id: "call_1", function: { name: "set_tempo", arguments: '{"bp' } }] }))}`,
    `data: ${JSON.stringify(delta({ tool_calls: [{ index: 0, function: { arguments: 'm":128}' } }, { index: 1, id: "call_2", function: { name: "new_song", arguments: "" } }] }))}`,
    `data: ${JSON.stringify(delta({}, { finish_reason: "tool_calls" }))}`,
    `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 }, cost: 0.0123 } })}`,
    "data: [DONE]",
  ];
  for (const l of lines) takeLine(acc, l);
  const msg = fromChat(acc);
  assert.equal(msg.stop_reason, "tool_use");
  assert.deepEqual(msg.content[0], { type: "openrouter_reasoning", details: [{ type: "reasoning.text", index: 0, text: "thinking", signature: "sig" }] });
  assert.deepEqual(msg.content[1], { type: "text", text: "Here goes." });
  assert.deepEqual(msg.content[2], { type: "tool_use", id: "call_1", name: "set_tempo", input: { bpm: 128 } });
  assert.deepEqual(msg.content[3].input, {});
  assert.deepEqual(msg.usage, { input_tokens: 200, output_tokens: 50, cache_read_input_tokens: 800, cache_creation_input_tokens: 0, cost_usd: 0.0123 });
});

test("stop reasons: a length cut, a refusal, an error in the stream", () => {
  const acc = () => ({ text: "", calls: [], reasoning: [], finish: null, usage: null, model: null });
  const cut = acc();
  takeLine(cut, `data: ${JSON.stringify(delta({ tool_calls: [{ index: 0, id: "a", function: { name: "set_steps", arguments: '{"track":0,"ste' } }] }, { finish_reason: "length" }))}`);
  const m = fromChat(cut);
  assert.equal(m.stop_reason, "max_tokens");
  assert.equal(m.content.at(-1).type, "tool_use");
  assert.deepEqual(m.content.at(-1).input, {});
  const no = acc();
  takeLine(no, `data: ${JSON.stringify(delta({ content: "no" }, { finish_reason: "content_filter" }))}`);
  assert.equal(fromChat(no).stop_reason, "refusal");
  const done = acc();
  takeLine(done, `data: ${JSON.stringify(delta({ content: "ok" }, { finish_reason: "stop" }))}`);
  assert.equal(fromChat(done).stop_reason, "end_turn");
  assert.throws(() => takeLine(acc(), `data: ${JSON.stringify({ error: { code: 502, message: "provider fell over" } })}`), /OpenRouter 502: provider fell over/);
});

test("the client: one POST, the key as a bearer, a body cut mid-character", async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, init });
    return sse([delta({ content: "caf\u00e9 \u2014 done" }, { finish_reason: "stop" })], { split: 60 });
  };
  const c = openRouterClient({ apiKey: "sk-or-test", fetch });
  const msg = await c.messages.stream({ model: "x/y", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }).finalMessage();
  assert.equal(msg.content[0].text, "caf\u00e9 \u2014 done");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, OPENROUTER_URL);
  assert.equal(seen[0].init.headers.authorization, "Bearer sk-or-test");
  assert.equal(JSON.parse(seen[0].init.body).model, "x/y");
});

test("the client retries a 429 and a 500, and says what a refusal was", async () => {
  let n = 0;
  const flaky = async () => (++n < 3 ? new Response("busy", { status: n === 1 ? 429 : 500 }) : sse([delta({ content: "ok" })]));
  const ok = await openRouterClient({ apiKey: "k", fetch: flaky, wait: 1 }).messages.stream({ model: "x/y", messages: [] }).finalMessage();
  assert.equal(ok.content[0].text, "ok");
  assert.equal(n, 3);
  const broke = async () => new Response(JSON.stringify({ error: { message: "Insufficient credits" } }), { status: 402 });
  await assert.rejects(
    openRouterClient({ apiKey: "k", fetch: broke }).messages.stream({ model: "x/y", messages: [] }).finalMessage(),
    (e) => {
      assert.match(e.message, /^OpenRouter 402: Insufficient credits/);
      assert.equal(isOpenRouterError(e), true);
      // It reads as out of credit, which is why the job asks whose error it is
      // before switching the whole site's compose off.
      assert.equal(isOutOfCredit(e), true);
      assert.match(describeTurnFailure(e, false), /OpenRouter account is out of credit/);
      return true;
    },
  );
  assert.equal(isOpenRouterError(new Error("401 invalid x-api-key")), false);
});

test("the router sends each request to its model's side", async () => {
  const said = (who) => ({ messages: { stream: () => ({ finalMessage: async () => who }) } });
  const both = routedClient({ anthropic: said("a"), openRouter: said("o") });
  assert.equal(await both.messages.stream({ model: "claude-haiku-5-5" }).finalMessage(), "a");
  assert.equal(await both.messages.stream({ model: "openai/gpt-5" }).finalMessage(), "o");
  await assert.rejects(routedClient({ anthropic: said("a") }).messages.stream({ model: "openai/gpt-5" }).finalMessage(), /no OpenRouter key/);
  await assert.rejects(routedClient({ openRouter: said("o") }).messages.stream({ model: "claude-haiku-5-5" }).finalMessage(), /no Anthropic key/);
});

test("a model with no price costs what its requests reported", () => {
  assert.equal(turnCost("openai/gpt-5", { in: 1000, out: 10, usd: 0.25 }), 0.25);
  assert.equal(turnCost("openai/gpt-5", { in: 1000, out: 10 }), null);
  // A priced model is still priced from the table, whatever was reported.
  assert.equal(turnCost("claude-haiku-5-5", { in: 1e6, out: 0, usd: 99 }), 0.1);
  const s = turnSpend("openai/gpt-5", { in: 10, out: 5, cacheRead: 0, cacheWrite: 0, usd: 0.5, critic: { model: "claude-haiku-5-5", in: 1e6, out: 0, cacheRead: 0, cacheWrite: 0 } });
  assert.equal(s.usd, 0.6);
});

test("a whole turn runs through OpenRouter: calls made, results sent back, cost kept", async () => {
  const bodies = [];
  const replies = [
    [
      delta({ tool_calls: [{ index: 0, id: "c1", function: { name: "add_track", arguments: JSON.stringify({ engine: "dm:808-kick", name: "boom" }) } }] }),
      delta({}, { finish_reason: "tool_calls" }),
      { choices: [], usage: { prompt_tokens: 500, completion_tokens: 20, cost: 0.01 } },
    ],
    [
      delta({ content: "Added a kick track." }, { finish_reason: "stop" }),
      { choices: [], usage: { prompt_tokens: 600, completion_tokens: 10, cost: 0.02 } },
    ],
  ];
  const fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return sse(replies[Math.min(bodies.length - 1, replies.length - 1)]);
  };
  const session = JSON.parse(JSON.stringify(sb.newSong()));
  const before = session.tracks.length;
  const out = await runComposeTurn({
    client: openRouterClient({ apiKey: "k", fetch }),
    model: "openai/gpt-5",
    message: "add a kick track, no notes yet",
    session,
    critic: false,
  });
  assert.equal(out.model, "openai/gpt-5");
  assert.equal(out.session.tracks.length, before + 1);
  assert.equal(out.session.tracks.at(-1).name, "boom");
  assert.ok(bodies[0].tools.length > 20);
  assert.equal(bodies[0].messages[0].role, "system");
  // The second request carries the call and its result in OpenAI's shape.
  const second = bodies[1].messages;
  const call = second.find((m) => m.role === "assistant" && m.tool_calls);
  assert.equal(call.tool_calls[0].id, "c1");
  assert.equal(second.find((m) => m.role === "tool").tool_call_id, "c1");
  // The turn's own checks may send it back for more rounds; each is counted.
  const more = bodies.length - 1;
  assert.equal(out.usage.in, 500 + 600 * more);
  assert.equal(Math.round(out.usage.usd * 100), 1 + 2 * more);
  assert.equal(turnSpend(out.model, out.usage).usd, Math.round(out.usage.usd * 1e6) / 1e6);
});
