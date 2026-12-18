// A fictitious TallyPrime Trial Balance export, for trying the upload in the prototype
// (the artifact viewer blocks downloads, so the sample is built here rather than offered as a file).
// Laid out the way TallyPrime writes the report: a DSPACCNAME row, then DSPACCINFO with the closing
// debit (negative, Tally's sign) or credit, saved as UTF-16LE with a byte-order mark.

const debits: [string, string][] = [
  ["Plant & Machinery", "48,75,000.00"], ["Furniture & Fixtures", "6,40,250.00"], ["Stock-in-Hand", "32,18,400.00"],
  ["Sundry Debtors", "41,62,375.50"], ["HDFC Bank Current A/c", "8,94,120.25"], ["Cash", "1,26,480.00"],
  ["Purchases", "1,12,45,600.00"], ["Wages", "18,36,000.00"], ["Power & Fuel", "9,72,340.00"], ["Rent", "7,20,000.00"],
  ["Input CGST", "2,14,560.00"], ["Input SGST", "2,14,560.00"],
];
const credits: [string, string][] = [
  ["Share Capital", "50,00,000.00"], ["Reserves & Surplus", "22,48,915.75"], ["Term Loan - SBI", "28,60,000.00"],
  ["Sundry Creditors", "36,71,204.00"], ["Output CGST", "3,81,420.00"], ["Output SGST", "3,81,420.00"],
  ["Duties & Taxes Payable", "64,000.00"], ["Sales", "1,45,12,726.00"],
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const row = (name: string, dr: string, cr: string) =>
  `<DSPACCNAME>\r\n <DSPDISPNAME>${esc(name)}</DSPDISPNAME>\r\n</DSPACCNAME>\r\n<DSPACCINFO>\r\n <DSPCLDRAMT>\r\n  <DSPCLDRAMTA>${dr}</DSPCLDRAMTA>\r\n </DSPCLDRAMT>\r\n <DSPCLCRAMT>\r\n  <DSPCLCRAMTA>${cr}</DSPCLCRAMTA>\r\n </DSPCLCRAMT>\r\n</DSPACCINFO>\r\n`;

export const SAMPLE_EXPORT_NAME = "TrialBal-sample.xml";

export function sampleExportXml(): string {
  const body = [...debits.map(([n, a]) => row(n, `-${a}`, "")), ...credits.map(([n, a]) => row(n, "", a))].join("");
  return `<ENVELOPE>\r\n${body}</ENVELOPE>\r\n`;
}

/** The sample as TallyPrime saves it: UTF-16LE with a byte-order mark. */
export function sampleExportBytes(): Uint8Array {
  const text = "\uFEFF" + sampleExportXml();
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i * 2] = c & 0xff; out[i * 2 + 1] = c >> 8; }
  return out;
}
