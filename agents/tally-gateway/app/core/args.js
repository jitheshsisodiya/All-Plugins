"use strict";
const { TallyError } = require("./tally.js");
// direct: the local program may ask for more rows or items at once than a chat should.
function checkArgs(schema, args, path = "", direct = false) {
  for (const k of schema.required || []) if (args[k] === undefined || args[k] === "") throw new TallyError(`Missing "${path}${k}".`);
  for (const [k, v] of Object.entries(args)) {
    const s = schema.properties[k];
    if (!s) throw new TallyError(`Unknown field "${path}${k}".`);
    const t = s.type, ok = t === "string" ? typeof v === "string" : t === "integer" ? Number.isInteger(v) : t === "number" ? Number.isFinite(v) : t === "boolean" ? typeof v === "boolean" : t === "array" ? Array.isArray(v) : t === "object" ? v && typeof v === "object" && !Array.isArray(v) : true;
    if (t === "object" && ok && s.properties) checkArgs(s, v, `${path}${k}.`, direct);
    if (!ok) throw new TallyError(`"${path}${k}" must be a ${t}.`);
    if (s.enum && !s.enum.includes(v)) throw new TallyError(`"${path}${k}" must be one of: ${s.enum.join(", ")}.`);
    if ((s.minimum !== undefined && v < s.minimum) || (s.maximum !== undefined && v > (direct ? 1e6 : s.maximum))) throw new TallyError(`"${path}${k}" is out of range.`);
    if (t === "array") {
      if ((s.minItems && v.length < s.minItems) || (s.maxItems && v.length > (direct ? Math.max(500, s.maxItems) : s.maxItems))) throw new TallyError(`"${path}${k}" must have ${s.minItems || 0} to ${s.maxItems || "any number of"} items.`);
      if (s.items?.properties) v.forEach((x, i) => { if (!x || typeof x !== "object") throw new TallyError(`"${path}${k}" item ${i + 1} is not valid.`); checkArgs(s.items, x, `${path}${k}[${i + 1}].`, direct); });
    }
  }
}
module.exports = { checkArgs };
