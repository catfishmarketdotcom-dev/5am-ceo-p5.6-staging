// Test-only preload. No application/provider module may be imported before this fence.
import { mock, afterAll } from "bun:test";
import { syncBuiltinESMExports } from "node:module";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import dns from "node:dns";
import dgram from "node:dgram";
import http2 from "node:http2";
import childProcess from "node:child_process";

if (process.env.B1_KERNEL_FENCE !== "1") throw new Error("B1 requires its kernel-fenced runner");
export const limits = Object.freeze({ ai: 100, search: 200, inputTokens: 30000, outputTokens: 10000, executions: 100 });
export const totals = { ai: 0, search: 0, inputTokens: 0, outputTokens: 0, executions: 0 };
export const prohibited = Object.fromEntries([
  "network", "database", "auth", "provider", "n8n", "dispatchDue", "dispatchCanonical",
  "queue", "recoveryReplay", "cron", "webhook", "email", "whatsapp", "publish", "delivery", "connectionTest",
].map((name) => [name, 0]));
const denied = [];
const operations = [];
const budgetBreaches = [];
let callingTest = "preload/import";
let expectedProbe = false;
export const timeline = ["kernel fence verified", "javascript network guard installing"];
export function setCallingTest(name) { callingTest = name; }
export function take(name, amount = 1, counter = totals) {
  if (!(name in limits) || !Number.isFinite(amount) || amount < 0) throw new Error("B1 invalid budget counter");
  if ((counter[name] ?? 0) + amount > limits[name]) {
    if (counter === totals) budgetBreaches.push({ test: callingTest, name });
    throw new Error(`B1 budget exceeded: ${name}`);
  }
  counter[name] = (counter[name] ?? 0) + amount;
}
export function logOperation(operation) {
  operations.push(Object.freeze(structuredClone({ test: callingTest, ...operation })));
}
export function operationSnapshot() { return structuredClone(operations); }
export function denialSnapshot() { return structuredClone(denied); }
function destination(value) {
  try {
    const u = new URL(value instanceof Request ? value.url : String(value));
    return `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ""}`;
  } catch {
    const host = typeof value === "object" ? value?.hostname ?? value?.host : value;
    return typeof host === "string" && /^[a-z0-9.-]+$/i.test(host) ? `host:${host}` : "non-url destination (details withheld)";
  }
}
export function forbid(boundary, target) {
  const event = Object.freeze({ test: callingTest, boundary, destination: destination(target), expectedProbe });
  denied.push(event);
  if (!expectedProbe) prohibited[boundary in prohibited ? boundary : "network"]++;
  throw new Error(`B1 denied ${boundary}`);
}
export function probe(fn) {
  expectedProbe = true;
  try { return fn(); } finally { expectedProbe = false; }
}
const block = (target, name, boundary = "network") => {
  if (typeof target?.[name] === "function") target[name] = (...args) => forbid(boundary, args[0]);
};
globalThis.fetch = (...args) => forbid("network", args[0]);
if (globalThis.WebSocket) globalThis.WebSocket = class { constructor(url) { forbid("network", url); } };
if (globalThis.EventSource) globalThis.EventSource = class { constructor(url) { forbid("network", url); } };
if (globalThis.XMLHttpRequest) globalThis.XMLHttpRequest = class { constructor() { forbid("network"); } };
for (const target of [http, https]) for (const name of ["request", "get"]) block(target, name);
for (const name of ["connect", "createConnection"]) block(net, name);
block(net.Socket.prototype, "connect"); block(net.Server.prototype, "listen");
block(tls, "connect"); block(http2, "connect");
block(dgram, "createSocket");
for (const target of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype, Bun.dns]) {
  for (const name of Object.getOwnPropertyNames(target)) if (/^(lookup|resolve|reverse)/.test(name)) block(target, name);
}
// Bun.fetch is readonly; the inherited syscall fence denies its native socket path.
for (const name of ["connect", "listen", "udpSocket", "serve"]) block(Bun, name);
block(Bun.dns, "lookup");
for (const name of ["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync", "fork"]) block(childProcess, name);
for (const name of ["spawn", "spawnSync"]) block(Bun, name);
syncBuiltinESMExports();
// Bun retains some named builtin exports; replace those module surfaces as well.
for (const [name, target] of [["http", http], ["https", https], ["net", net], ["tls", tls], ["dns", dns], ["dgram", dgram], ["http2", http2], ["child_process", childProcess]]) {
  for (const prefix of ["node:", ""]) mock.module(`${prefix}${name}`, () => ({ ...target, default: target }));
}
mock.module("node:dns/promises", () => ({ ...dns.promises, default: dns.promises }));
mock.module("dns/promises", () => ({ ...dns.promises, default: dns.promises }));
mock.module("@supabase/supabase-js", () => ({ createClient: () => forbid("database") }));
mock.module("postgres", () => ({ default: () => forbid("database") }));
mock.module("undici", () => ({ fetch: () => forbid("network"), request: () => forbid("network"), Client: class { constructor() { forbid("network"); } } }));
mock.module("../../src/lib/n8n.server", () => Object.fromEntries(["dispatchDue", "postToWorkflow", "testN8nConnection", "handleInbound"].map((name) => [name, () => forbid(name === "dispatchDue" ? name : "n8n")])));
mock.module("../../src/lib/automation/dispatcher.server", () => ({ dispatchCanonical: () => forbid("dispatchCanonical") }));
mock.module("../../src/lib/automation/transport.server", () => ({ sendSigned: () => forbid("delivery"), signedN8nDelivery: () => forbid("n8n"), recordSend: () => forbid("delivery") }));
// Only hard-coded dummy credentials are made available to application code in this process.
process.env.LOVABLE_API_KEY = "B1-DUMMY-IN-MEMORY";
process.env.FIRECRAWL_API_KEY = "B1-DUMMY-IN-MEMORY";
timeline.push("javascript network guard installed");
afterAll(() => {
  if (budgetBreaches.length) throw new Error("B1 resource budget breached, even if runtime caught the error");
  if (Object.values(prohibited).some((v) => v !== 0)) throw new Error("B1 prohibited boundary invoked; inspect denial log");
  console.log("B1_FENCE_EVIDENCE", JSON.stringify({ timeline, prohibited, expectedDenials: denied.filter((d) => d.expectedProbe), totals }));
});
