// P5.6 outbound signing, format v1. Client-safe: no secrets are read here; callers pass keys in.
export const SIGNATURE_VERSION = "v1";
export const TIMESTAMP_TOLERANCE_SECONDS = 300;
export const REPLAY_WINDOW_SECONDS = 86_400;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Deterministic JSON: sorted keys, no whitespace. Serialise once; send and hash the same string. */
export function canonicalJson(value: unknown): string {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') throw new Error('Unsupported JSON value');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Non-finite JSON number');
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

export async function sha256Hex(body: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(body)));
}

export function stringToSign(timestamp: number, eventId: string, deliveryId: string, bodyHash: string): string {
  return `${SIGNATURE_VERSION}\n${timestamp}\n${eventId}\n${deliveryId}\n${bodyHash}`;
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export type SignedHeaders = Record<string, string>;

export async function signDelivery(input: { body: string; eventId: string; deliveryId: string; keyId: string; secret: string; now?: number }): Promise<SignedHeaders> {
  if (![input.eventId,input.deliveryId,input.keyId].every(v => /^[A-Za-z0-9_.-]{1,200}$/.test(v))) throw new Error('Invalid signing identifier');
  const ts = Math.floor((input.now ?? Date.now()) / 1000);
  const msg = stringToSign(ts, input.eventId, input.deliveryId, await sha256Hex(input.body));
  const sig = hex(await crypto.subtle.sign("HMAC", await hmacKey(input.secret), enc.encode(msg)));
  return {
    "X-5AM-Signature-Version": SIGNATURE_VERSION,
    "X-5AM-Event-Id": input.eventId,
    "X-5AM-Delivery-Id": input.deliveryId,
    "X-5AM-Timestamp": String(ts),
    "X-5AM-Key-Id": input.keyId,
    "X-5AM-Signature": `${SIGNATURE_VERSION}=${sig}`,
  };
}

export type VerifyResult = { ok: true; eventId: string } | { ok: false; reason: "version" | "unknown_key" | "malformed" | "expired" | "signature" | "replayed" };

/** Reference receiver verifier. `seen` is the receiver's replay cache (event id -> unix seconds first seen). */
export async function verifyDelivery(input: { body: string; headers: Record<string, string | undefined>; keys: Record<string, string>; seen?: Map<string, number>; now?: number }): Promise<VerifyResult> {
  const h = (n: string) => input.headers[n] ?? input.headers[n.toLowerCase()];
  if (h("X-5AM-Signature-Version") !== SIGNATURE_VERSION) return { ok: false, reason: "version" };
  const keyId = h("X-5AM-Key-Id"); const eventId = h("X-5AM-Event-Id"); const deliveryId = h("X-5AM-Delivery-Id");
  const ts = Number(h("X-5AM-Timestamp")); const sigHeader = h("X-5AM-Signature") ?? "";
  if (!keyId || !Object.hasOwn(input.keys, keyId)) return { ok: false, reason: "unknown_key" };
  const secret = input.keys[keyId];
  if (!secret) return { ok: false, reason: "unknown_key" };
  const m = /^v1=([0-9a-f]{64})$/.exec(sigHeader);
  if (!eventId || !deliveryId || !/^[A-Za-z0-9_.-]{1,200}$/.test(eventId) || !/^[A-Za-z0-9_.-]{1,200}$/.test(deliveryId) || !/^\d{1,12}$/.test(h('X-5AM-Timestamp') ?? '') || !Number.isInteger(ts) || !m || !m[1]) return { ok: false, reason: "malformed" };
  const now = Math.floor((input.now ?? Date.now()) / 1000);
  if (Math.abs(now - ts) > TIMESTAMP_TOLERANCE_SECONDS) return { ok: false, reason: "expired" };
  const pairs = m[1].match(/../g);
  if (!pairs) return { ok: false, reason: 'malformed' };
  const sigBytes = new Uint8Array(pairs.map((x) => parseInt(x, 16)));
  const msg = stringToSign(ts, eventId, deliveryId, await sha256Hex(input.body));
  // crypto.subtle.verify performs a constant-time comparison.
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), sigBytes, enc.encode(msg));
  if (!valid) return { ok: false, reason: "signature" };
  if (input.seen) {
    for (const [id, t] of input.seen) if (now - t > REPLAY_WINDOW_SECONDS) input.seen.delete(id);
    if (input.seen.has(eventId)) return { ok: false, reason: "replayed" };
    input.seen.set(eventId, now);
  }
  return { ok: true, eventId };
}
