// Reversible masking for AI requests (docs/05-ai-and-data-masking.md § 5.4), the browser-side
// reference version used by the prototype. Production runs the same steps in the AI Gateway service,
// with NER as a third detection layer and the token map held encrypted on the server.

export type EntityType = "ORG" | "PERSON" | "GSTIN" | "PAN" | "AADHAAR" | "EMAIL" | "PHONE" | "IFSC" | "ACCOUNT" | "CIN";
export interface DictionaryEntry { value: string; type: EntityType }
export interface MaskResult {
  masked: string;
  /** token → real value. Never logged, never sent. */
  map: Map<string, string>;
  report: Partial<Record<EntityType, number>>;
  /** Anything that still looks like an identifier after masking. Non-empty means: do not send. */
  leaks: string[];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Verhoeff checksum, used by Aadhaar numbers. */
const vD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const vP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
export function verhoeffValid(num: string): boolean {
  let c = 0;
  const digits = num.replace(/\D/g, "").split("").reverse().map(Number);
  digits.forEach((d, i) => { c = vD[c]![vP[i % 8]![d]!]!; });
  return c === 0;
}

/** Validated patterns. Order matters: GSTIN before PAN (a GSTIN contains a PAN). */
const patterns: { type: EntityType; re: RegExp; valid?: (m: string) => boolean }[] = [
  { type: "GSTIN", re: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g },
  { type: "CIN", re: /\b[UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b/g },
  { type: "PAN", re: /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/g },
  { type: "IFSC", re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  { type: "EMAIL", re: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g },
  { type: "AADHAAR", re: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g, valid: verhoeffValid },
  { type: "PHONE", re: /(?:\+91[ -]?)?\b[6-9]\d{4}[ -]?\d{5}\b/g },
  { type: "ACCOUNT", re: /(?<=\b(?:a\/c|account|acct)(?:\s*(?:no\.?|number))?\s*[:#-]?\s*)\d{9,18}\b/gi },
];

/** Company-name variants: "Pvt Ltd", "Pvt. Ltd.", "Private Limited" all match one dictionary entry. */
function entryPattern(value: string): string {
  const core = value.trim().replace(/\s+(pvt\.?|private)\s+(ltd\.?|limited)\.?$/i, "").replace(/\s+(ltd\.?|limited)\.?$/i, "").replace(/\s+llp$/i, "");
  const suffix = value.trim().slice(core.length).trim();
  const body = core.split(/\s+/).map(esc).join("\\s+");
  if (!suffix) return body;
  const s = /llp/i.test(suffix) ? "LLP" : /pvt|private/i.test(suffix) ? "(?:Pvt\\.?|Private)\\s+(?:Ltd\\.?|Limited)\\.?" : "(?:Ltd\\.?|Limited)\\.?";
  return `${body}(?:\\s+${s})?`;
}

const TOKEN = (type: EntityType, n: number) => `«${type}_${String(n).padStart(3, "0")}»`;

export function mask(text: string, dictionary: DictionaryEntry[]): MaskResult {
  const map = new Map<string, string>();
  const byValue = new Map<string, string>();
  const counters: Partial<Record<EntityType, number>> = {};
  const tokenFor = (type: EntityType, value: string, canonical = value) => {
    const key = `${type}|${canonical.toLowerCase()}`;
    let tok = byValue.get(key);
    if (!tok) {
      counters[type] = (counters[type] ?? 0) + 1;
      tok = TOKEN(type, counters[type]!);
      byValue.set(key, tok);
      map.set(tok, canonical);
    }
    return tok;
  };

  let out = text;
  // Layer A: names the platform already knows for this client (longest first, so "Sharma Textiles Pvt Ltd" beats "Sharma").
  [...dictionary].sort((a, b) => b.value.length - a.value.length).forEach((e) => {
    out = out.replace(new RegExp(`(?<![\\w«])${entryPattern(e.value)}(?![\\w»])`, "gi"), () => tokenFor(e.type, e.value));
  });
  // Layer B: validated identifier patterns.
  for (const p of patterns) {
    out = out.replace(p.re, (m) => (p.valid && !p.valid(m) ? m : tokenFor(p.type, m)));
  }
  // Leak scan on what would be sent: any remaining match blocks the request.
  const leaks = patterns.flatMap((p) => [...out.matchAll(new RegExp(p.re.source, p.re.flags))].map((m) => m[0]).filter((m) => !p.valid || p.valid(m)));
  return { masked: out, map, report: counters, leaks };
}

export interface Segment { text: string; restored?: boolean; unknown?: boolean }
export interface Reidentified { text: string; segments: Segment[]; restored: number; unknown: string[] }

/**
 * Put real values back into the model's answer. Tolerates the variants models sometimes produce
 * («ORG_001», [ORG_001], ORG_001, lower case). Tokens not in the map are left visible and reported.
 */
export function reidentify(answer: string, map: Map<string, string>): Reidentified {
  const types = "ORG|PERSON|GSTIN|PAN|AADHAAR|EMAIL|PHONE|IFSC|ACCOUNT|CIN";
  const re = new RegExp(`[«\\[]?\\b(${types})_(\\d{3})\\b[»\\]]?`, "gi");
  const segments: Segment[] = [];
  const unknown: string[] = [];
  let last = 0, restored = 0;
  for (const m of answer.matchAll(re)) {
    const tok = `«${m[1]!.toUpperCase()}_${m[2]}»`;
    segments.push({ text: answer.slice(last, m.index) });
    const real = map.get(tok);
    if (real) { segments.push({ text: real, restored: true }); restored++; }
    else { segments.push({ text: m[0], unknown: true }); unknown.push(m[0]); }
    last = m.index! + m[0].length;
  }
  segments.push({ text: answer.slice(last) });
  const clean = segments.filter((s) => s.text);
  return { text: clean.map((s) => s.text).join(""), segments: clean, restored, unknown };
}

/** Streaming helper: hold back a trailing partial token so a chunk boundary never shows half a token. */
export function splitStreamChunk(buffer: string): { emit: string; hold: string } {
  const m = /[«\[]?[A-Z]{0,7}_?\d{0,3}$/.exec(buffer);
  if (m && m[0].length > 0 && /[«\[_]|[A-Z]{2,}/.test(m[0]) && !/[»\]]$/.test(m[0])) return { emit: buffer.slice(0, m.index), hold: m[0] };
  return { emit: buffer, hold: "" };
}
