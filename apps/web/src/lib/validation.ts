// Format checks for identifiers that gate regulated steps. They check shape only: the issuing portal
// (ICAI for UDIN, GSTN for ARN, the IT department for PAN) remains the source of truth.

/** UDIN: 18 characters. 2-digit year + 6-digit ICAI membership number + 10 characters from the UDIN portal. */
export const isUdin = (v: string) => /^(2[5-9])\d{6}[A-Z0-9]{10}$/.test(v.trim().toUpperCase());

/** GST acknowledgement reference number: AA + 2-digit state code + MMYY + 7 characters (15 in all). */
export const isGstArn = (v: string) => {
  const m = /^AA(\d{2})(\d{2})(\d{2})[0-9A-Z]{7}$/.exec(v.trim().toUpperCase());
  return !!m && Number(m[1]) >= 1 && Number(m[1]) <= 38 && Number(m[2]) >= 1 && Number(m[2]) <= 12;
};

export type Constitution = "Private Ltd" | "LLP" | "Partnership" | "Individual" | "Trust" | "Proprietorship";
/** The 4th character of a PAN says who holds it. */
export const panHolderCode: Record<Constitution, string> = { "Private Ltd": "C", LLP: "F", Partnership: "F", Individual: "P", Trust: "T", Proprietorship: "P" };
export const isPan = (v: string) => /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/.test(v.trim().toUpperCase());
export const panMatches = (pan: string, type: Constitution) => isPan(pan) && pan.trim().toUpperCase()[3] === panHolderCode[type];
