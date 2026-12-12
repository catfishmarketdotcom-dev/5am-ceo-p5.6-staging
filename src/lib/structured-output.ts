import type { z } from "zod";

export const STRUCTURED_OUTPUT_RULES = `Return only valid JSON matching the requested contract. Do not use markdown fences, commentary, or a bare array when an object envelope is requested. Never add fictional records to fill the schema.`;

export type StructuredOutputCode = "EMPTY_RESPONSE" | "INVALID_JSON" | "SCHEMA_MISMATCH";

/** A safe, provider-independent failure. Raw model text is never included. */
export class StructuredOutputError extends Error {
  constructor(public readonly code: StructuredOutputCode, message: string) {
    super(message);
    this.name = "StructuredOutputError";
  }
}

type ParseOptions = { prepare?: (value: unknown) => unknown };

function withoutTrailingCommas(input: string): string {
  let out = "";
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
      out += char;
      continue;
    }
    if (char === ",") {
      let next = i + 1;
      while (next < input.length && /\s/.test(input[next]!)) next++;
      if (input[next] === "}" || input[next] === "]") continue;
    }
    out += char;
  }
  return out;
}

function parseJson(candidate: string): { ok: true; value: unknown } | { ok: false } {
  for (const text of [candidate, withoutTrailingCommas(candidate)]) {
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch {
      // Try the narrowly scoped trailing-comma repair, then reject malformed JSON.
    }
  }
  return { ok: false };
}

/** Return balanced object/array candidates while ignoring braces inside JSON strings. */
function embeddedJsonCandidates(text: string): string[] {
  const candidates: string[] = [];
  for (let start = 0; start < text.length && candidates.length < 20; start++) {
    const opening = text[start];
    if (opening !== "{" && opening !== "[") continue;
    const stack = [opening === "{" ? "}" : "]"];
    let quoted = false;
    let escaped = false;
    for (let i = start + 1; i < text.length; i++) {
      const char = text[i]!;
      if (quoted) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') quoted = false;
        continue;
      }
      if (char === '"') {
        quoted = true;
        continue;
      }
      if (char === "{") stack.push("}");
      else if (char === "[") stack.push("]");
      else if (char === "}" || char === "]") {
        if (stack.pop() !== char) break;
        if (stack.length === 0) {
          candidates.push(text.slice(start, i + 1));
          start = i;
          break;
        }
      }
    }
  }
  return candidates;
}

/**
 * Validates model output before any caller can persist it. `prepare` may only
 * normalise transport shapes (for example, wrapping a legacy bare array); the
 * supplied schema remains the final authority and no records are fabricated.
 */
export function normalizeStructuredOutput<T>(raw: unknown, schema: z.ZodType<T>, options: ParseOptions = {}): T {
  const prepare = options.prepare ?? ((value: unknown) => value);
  if (typeof raw !== "string") {
    if (raw === null || raw === undefined) throw new StructuredOutputError("EMPTY_RESPONSE", "The AI returned an empty response.");
    const parsed = schema.safeParse(prepare(raw));
    if (!parsed.success) throw new StructuredOutputError("SCHEMA_MISMATCH", "The AI response did not match the required output contract.");
    return parsed.data;
  }

  const text = raw.trim();
  if (!text) throw new StructuredOutputError("EMPTY_RESPONSE", "The AI returned an empty response.");
  const unfenced = text.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();
  const candidates = [text, unfenced, ...embeddedJsonCandidates(unfenced)];
  let parsedAny = false;
  for (const candidate of [...new Set(candidates)]) {
    const json = parseJson(candidate);
    if (!json.ok) continue;
    parsedAny = true;
    const parsed = schema.safeParse(prepare(json.value));
    if (parsed.success) return parsed.data;
  }
  if (parsedAny) throw new StructuredOutputError("SCHEMA_MISMATCH", "The AI response did not match the required output contract.");
  throw new StructuredOutputError("INVALID_JSON", "The AI response did not contain readable JSON.");
}
