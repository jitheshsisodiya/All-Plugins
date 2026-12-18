import { describe, expect, it } from "vitest";
import { mask, reidentify, splitStreamChunk, verhoeffValid } from "./masking";

const dict = [
  { value: "Sharma Textiles Pvt Ltd", type: "ORG" as const },
  { value: "Vardhman Yarns", type: "ORG" as const },
  { value: "Rahul Sharma", type: "PERSON" as const },
];

describe("mask", () => {
  const text = "Sharma Textiles Private Limited (GSTIN 24AACAH1137H1ZA, PAN AACAH1137H) owes Vardhman Yarns ₹4,82,150. " +
    "Contact Rahul Sharma at rahul@sharmatex.example or +91 98123 45678. Bank a/c no. 001234567890, IFSC HDFC0001234.";
  const r = mask(text, dict);

  it("replaces every known name and identifier with a typed token", () => {
    expect(r.masked).not.toMatch(/Sharma|Vardhman|AACAH1137H|rahul@|98123|001234567890|HDFC0001234/);
    expect(r.masked).toContain("«ORG_001»");
    expect(r.masked).toContain("«GSTIN_001»");
    expect(r.masked).toContain("«PAN_001»");
    expect(r.report).toMatchObject({ ORG: 2, PERSON: 1, GSTIN: 1, PAN: 1, EMAIL: 1, PHONE: 1, ACCOUNT: 1, IFSC: 1 });
  });
  it("keeps amounts, which the analysis needs", () => {
    expect(r.masked).toContain("₹4,82,150");
  });
  it("matches company-name variants to one entry and one token", () => {
    const v = mask("Sharma Textiles Pvt. Ltd. and Sharma Textiles Private Limited", dict);
    expect(v.masked).toBe("«ORG_001» and «ORG_001»");
  });
  it("reports no leaks for a fully masked text", () => {
    expect(r.leaks).toEqual([]);
  });
  it("only masks Aadhaar-shaped numbers that pass the Verhoeff check", () => {
    expect(mask("Ref 2345 6789 0125", []).masked).toBe("Ref 2345 6789 0125");
    expect(verhoeffValid("2345 6789 0125")).toBe(false);
    const valid = "4991 1866 5246"; // a Verhoeff-valid test number
    expect(verhoeffValid(valid)).toBe(true);
    expect(mask(`Aadhaar ${valid}`, []).masked).toBe("Aadhaar «AADHAAR_001»");
  });
});

describe("reidentify", () => {
  const { map } = mask("Sharma Textiles Pvt Ltd owes Vardhman Yarns", dict);
  it("restores exact and variant tokens", () => {
    const out = reidentify("«ORG_002» confirmed a balance different from [ORG_001]'s books; org_002 to reconcile.", map);
    expect(out.text).toBe("Vardhman Yarns confirmed a balance different from Sharma Textiles Pvt Ltd's books; Vardhman Yarns to reconcile.");
    expect(out.restored).toBe(3);
    expect(out.unknown).toEqual([]);
  });
  it("flags tokens the model invented", () => {
    const out = reidentify("Also notify «ORG_009».", map);
    expect(out.unknown).toEqual(["«ORG_009»"]);
    expect(out.text).toContain("«ORG_009»");
  });
  it("round-trips any masked text exactly", () => {
    const original = "Rahul Sharma of Sharma Textiles Pvt Ltd wrote to Vardhman Yarns.";
    const m = mask(original, dict);
    expect(reidentify(m.masked, m.map).text).toBe(original);
  });
});

describe("splitStreamChunk", () => {
  it("holds back a partial token at the end of a chunk", () => {
    expect(splitStreamChunk("Balance with «ORG_0")).toEqual({ emit: "Balance with ", hold: "«ORG_0" });
    expect(splitStreamChunk("Balance with «ORG_001»")).toEqual({ emit: "Balance with «ORG_001»", hold: "" });
    expect(splitStreamChunk("Balance of ₹4,82,150")).toEqual({ emit: "Balance of ₹4,82,150", hold: "" });
  });
});
