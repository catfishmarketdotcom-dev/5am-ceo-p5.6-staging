// D4-A offline compatibility probe for the Lovable AI Gateway SDK. NOT part of the app and NOT an inference test.
// Every request is answered by an in-memory stand-in; the real gateway is never contacted and the real key is never read.
// The SDK is deliberately not a project dependency (model selection awaits owner approval). Run from a scratch folder:
//   mkdir -p /tmp/d4a/sdk && cd /tmp/d4a/sdk && bun add @lovable.dev/ai-gateway@latest
//   cp <repo>/scripts/discovery-pilot/gemini-compat.test.js . && bun test gemini-compat.test.js
import { test, expect } from 'bun:test';
delete process.env.LOVABLE_API_KEY;
const sdk = await import('@lovable.dev/ai-gateway');
const KEY = 'offline-test-key';
const MODELS = ['google/gemini-3.8-flash', 'google/gemini-3.1-flash-lite', 'google/gemini-4-hydrogen'];
const log = []; let reply;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (new URL(url).hostname !== 'ai.gateway.lovable.dev') throw new Error(`Unexpected host ${url}`);
  log.push({ url, method: init.method, headers: Object.fromEntries(new Headers(init.headers).entries()), body: JSON.parse(init.body) });
  return reply();
};
const sse = (frames) => new Response(new ReadableStream({ start(c) { for (const f of frames) c.enqueue(new TextEncoder().encode(`data: ${typeof f === 'string' ? f : JSON.stringify(f)}\n\n`)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const chunk = (delta, finish = null, usage) => ({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'mock', choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}) });
const http = (status, body, headers = {}) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** Candidate extraction adapter shape for D4-B review. It lives only in this probe. */
async function extract(model, { system, prompt, maxOutputTokens }, options = {}) {
  const stream = await sdk.streamChatCompletion({
    model, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
    max_completion_tokens: maxOutputTokens, response_format: { type: 'json_object' }, stream_options: { include_usage: true },
  }, { apiKey: KEY, maxRetries: 0, ...options });
  let text = '', finishReason = null, usage = null;
  for await (const event of stream) {
    const choice = event.choices?.[0];
    if (typeof choice?.delta?.content === 'string') text += choice.delta.content;
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    if (event.usage) usage = event.usage;
  }
  return { text, finishReason, inputTokens: usage?.prompt_tokens ?? null, outputTokens: usage?.completion_tokens ?? null };
}
const input = { system: 'Return JSON.', prompt: 'synthetic page text', maxOutputTokens: 4096 };
const failure = async (r, options) => { reply = r; const n = log.length; try { await extract(MODELS[0], input, options); return { requests: log.length - n }; } catch (e) { return { e, json: e.toJSON?.(), requests: log.length - n }; } };

test('request encoding: streaming chat completions, the output-token field and usage reporting are sent as written, for each candidate model', async () => {
  for (const model of MODELS) {
    reply = () => sse([chunk({ role: 'assistant', content: '{"findings":' }), chunk({ content: '[]}' }), chunk({}, 'stop'), chunk({}, null, { prompt_tokens: 1200, completion_tokens: 30, total_tokens: 1230 }), '[DONE]']);
    expect(await extract(model, input)).toEqual({ text: '{"findings":[]}', finishReason: 'stop', inputTokens: 1200, outputTokens: 30 });
    const sent = log.at(-1);
    expect([sent.url, sent.method]).toEqual(['https://ai.gateway.lovable.dev/v1/chat/completions', 'POST']);
    expect(sent.headers['lovable-api-key']).toBe(KEY);
    expect(sent.body).toMatchObject({ model, stream: true, max_completion_tokens: 4096, response_format: { type: 'json_object' }, stream_options: { include_usage: true } });
    expect(sent.body.max_tokens).toBeUndefined();
  }
});
test('an answer cut off by the output limit is reported as finish_reason "length" with its usage', async () => {
  reply = () => sse([chunk({ content: '{"findings":[' }), chunk({}, 'length'), chunk({}, null, { prompt_tokens: 1200, completion_tokens: 4096, total_tokens: 5296 }), '[DONE]']);
  expect(await extract(MODELS[0], input)).toEqual({ text: '{"findings":[', finishReason: 'length', inputTokens: 1200, outputTokens: 4096 });
});
test('FINDING: a stream that simply stops raises no error, and missing usage is silent — the caller must require a normal finish', async () => {
  reply = () => sse([chunk({ content: '{"find' })]);
  expect(await extract(MODELS[0], input)).toEqual({ text: '{"find', finishReason: null, inputTokens: null, outputTokens: null });
  reply = () => sse([chunk({ content: '{}' }), chunk({}, 'stop'), '[DONE]']);
  expect(await extract(MODELS[0], input)).toEqual({ text: '{}', finishReason: 'stop', inputTokens: null, outputTokens: null });
});
test('failures surface as GatewayError: error frame in the stream, malformed frame, HTTP errors and a dropped connection', async () => {
  let f = await failure(() => sse([chunk({ content: '{"find' }), { error: { message: 'upstream failed', type: 'server_error', code: 'provider_error' } }]));
  expect([f.e instanceof sdk.GatewayError, f.e.constructor.name, f.json.outcome]).toEqual([true, 'OperationFailedError', 'failed']);
  f = await failure(() => sse(['{not json']));
  expect([f.e.constructor.name, f.json.outcome]).toEqual(['InvalidResponseError', 'unknown']);
  const seen = {};
  for (const [status, type, headers] of [[400, 'invalid_request_error'], [401, 'unauthorized'], [402, 'payment_required'], [403, 'permission_denied'], [404, 'not_found'], [429, 'rate_limit', { 'retry-after': '1' }], [500, 'server_error'], [503, 'server_error']]) {
    f = await failure(http(status, { error: { message: 'synthetic', type } }, headers));
    expect(f.e instanceof sdk.GatewayError).toBe(true); expect([f.json.httpStatus, f.requests]).toEqual([status, 1]);
    seen[status] = f.e.constructor.name;
  }
  // Recorded as observed with SYNTHETIC error bodies. The real gateway's bodies decide the class; this is not evidence of live behaviour.
  console.log('error classes for synthetic bodies:', JSON.stringify(seen));
  expect(seen[400]).toBe('RequestRejectedError'); expect(seen[403]).toBe('PermissionDeniedError'); expect(seen[429]).toBe('RateLimitError');
  f = await failure(() => { throw new TypeError('fetch failed'); });
  expect([f.e.constructor.name, f.json.outcome, f.requests]).toEqual(['NetworkError', 'unknown', 1]);
});
test('an inference request that fails with a server error is not replayed automatically, even with the default retry settings', async () => {
  const f = await failure(http(500, { error: { message: 'synthetic' } }), { maxRetries: 2, retryWaitBudgetMs: 2000 });
  expect([f.requests, f.json.attemptCount]).toEqual([1, 1]);
});
