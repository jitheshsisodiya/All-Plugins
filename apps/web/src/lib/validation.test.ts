import { describe, expect, it } from "vitest";
import { isGstArn, isPan, isUdin, panMatches } from "./validation";
import * as S from "../data/sample";

describe("UDIN", () => {
  it("accepts an 18-character UDIN with year and membership number", () => {
    expect(isUdin("26123456ABCDE12345")).toBe(true);
    expect(isUdin(" 26123456abcde12345 ")).toBe(true);
  });
  it("rejects wrong length, year or characters", () => {
    expect(isUdin("26123456ABCDE1234")).toBe(false);
    expect(isUdin("19123456ABCDE12345")).toBe(false);
    expect(isUdin("26-23456ABCDE12345")).toBe(false);
  });
});

describe("GST ARN", () => {
  it("accepts the 15-character format", () => expect(isGstArn("AA2412260012345")).toBe(true));
  it("rejects bad state codes, months and lengths", () => {
    expect(isGstArn("AA9912260012345")).toBe(false);
    expect(isGstArn("AA2413260012345")).toBe(false);
    expect(isGstArn("AA241226001234")).toBe(false);
  });
  it("every filed return in the sample data carries a valid ARN", () => {
    for (const r of S.gstReturns.filter((x) => x.status === "Filed")) expect(isGstArn(r.arn ?? "")).toBe(true);
  });
});

describe("PAN", () => {
  it("checks shape and the holder-type character", () => {
    expect(isPan("AAACX1234Y")).toBe(true);
    expect(isPan("AAAXX1234Y")).toBe(false);
    expect(panMatches("AAACX1234Y", "Private Ltd")).toBe(true);
    expect(panMatches("AAACX1234Y", "Individual")).toBe(false);
  });
  it("every sample client's PAN matches its constitution", () => {
    for (const c of S.clients) expect(panMatches(c.registrations.find((r) => r.kind === "PAN")!.value, c.type)).toBe(true);
  });
});
