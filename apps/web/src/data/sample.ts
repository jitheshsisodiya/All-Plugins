// FICTITIOUS SAMPLE DATA for the prototype only. No real clients, people or identifiers.
// Production code reads from the API (see src/data/api.ts); nothing here ships to production.
import type {
  Activity, Approval, Client, Connector, DocItem, Engagement, GatewayDevice, GstReturn, Invoice, LeadLine,
  Notification, Person, ReviewNote, Task, WorkingPaper,
} from "./types";

/** The prototype runs on a fixed "today" so that due dates and ageing stay coherent. */
export const TODAY = "2026-12-18";
export const CURRENT_FY = "2026-27";

export const people: Person[] = [
  { id: "p1", name: "Ananya Mehta", title: "Partner", department: "Audit", capacity: 40, logged: 34 },
  { id: "p2", name: "Rohan Iyer", title: "Partner", department: "Direct Tax", capacity: 40, logged: 31 },
  { id: "p3", name: "Sneha Kapoor", title: "Manager", department: "Audit", capacity: 45, logged: 47 },
  { id: "p4", name: "Vikram Nair", title: "Manager", department: "GST", capacity: 45, logged: 42 },
  { id: "p5", name: "Neha Das", title: "Senior", department: "Audit", capacity: 45, logged: 44 },
  { id: "p6", name: "Arjun Patil", title: "Senior", department: "GST", capacity: 45, logged: 39 },
  { id: "p7", name: "Priya Joshi", title: "Executive", department: "Books", capacity: 45, logged: 41 },
  { id: "p8", name: "Karthik Reddy", title: "Article Assistant", department: "Audit", capacity: 45, logged: 36 },
  { id: "p9", name: "Meera Shah", title: "Manager", department: "MIS", capacity: 45, logged: 38 },
  { id: "p10", name: "Farhan Qureshi", title: "Executive", department: "Direct Tax", capacity: 45, logged: 43 },
];

type Seed = [string, string, Client["type"], string, string, string, Client["services"], number, number, number, Client["health"], Client["aiPolicy"], string];
const seeds: Seed[] = [
  ["Sharma Textiles Pvt Ltd", "Sharma Group", "Private Ltd", "Ananya Mehta", "Sneha Kapoor", "Surat", ["Audit", "GST", "Direct Tax"], 1840000, 420000, 74, "watch", "masked", "2017-06-12"],
  ["Sharma Exports LLP", "Sharma Group", "LLP", "Ananya Mehta", "Vikram Nair", "Surat", ["GST", "Books"], 620000, 85000, 21, "good", "masked", "2019-04-02"],
  ["Kaveri Agro Foods Pvt Ltd", "Kaveri Group", "Private Ltd", "Rohan Iyer", "Sneha Kapoor", "Mysuru", ["Audit", "Direct Tax", "MIS"], 2260000, 0, 0, "good", "masked", "2015-09-18"],
  ["Sahyadri Auto Components Pvt Ltd", "Sahyadri Group", "Private Ltd", "Ananya Mehta", "Sneha Kapoor", "Pune", ["Audit", "GST", "Advisory"], 3120000, 960000, 118, "risk", "internal", "2014-07-01"],
  ["Deccan Solar Systems Pvt Ltd", "Independent", "Private Ltd", "Rohan Iyer", "Meera Shah", "Hyderabad", ["MIS", "Books", "GST"], 1380000, 120000, 35, "good", "masked", "2021-01-11"],
  ["Varahi Polymers Pvt Ltd", "Independent", "Private Ltd", "Ananya Mehta", "Vikram Nair", "Vapi", ["Audit", "GST"], 980000, 240000, 62, "watch", "masked", "2018-03-23"],
  ["Meridian Edutech LLP", "Independent", "LLP", "Rohan Iyer", "Meera Shah", "Bengaluru", ["Books", "MIS", "Direct Tax"], 760000, 0, 0, "good", "masked", "2022-08-09"],
  ["Konark Steel Traders", "Konark Group", "Partnership", "Rohan Iyer", "Vikram Nair", "Bhubaneswar", ["GST", "Direct Tax", "Books"], 540000, 64000, 48, "good", "masked", "2016-11-30"],
  ["Anvaya Healthcare Pvt Ltd", "Independent", "Private Ltd", "Ananya Mehta", "Sneha Kapoor", "Kochi", ["Audit", "Advisory", "Direct Tax"], 2740000, 310000, 41, "good", "prohibited", "2020-05-14"],
  ["Saptagiri Constructions Pvt Ltd", "Saptagiri Group", "Private Ltd", "Rohan Iyer", "Sneha Kapoor", "Tirupati", ["Audit", "GST", "ROC"], 1560000, 520000, 96, "risk", "masked", "2017-02-20"],
  ["Nilgiri Tea Estates Pvt Ltd", "Independent", "Private Ltd", "Ananya Mehta", "Meera Shah", "Coonoor", ["Audit", "MIS"], 1120000, 0, 0, "good", "masked", "2013-10-05"],
  ["Patel & Sons", "Patel Family", "Partnership", "Rohan Iyer", "Vikram Nair", "Ahmedabad", ["GST", "Direct Tax"], 310000, 28000, 15, "good", "masked", "2019-12-01"],
  ["Dr. Radhika Menon", "Menon Family", "Individual", "Rohan Iyer", "Farhan Qureshi", "Kochi", ["Direct Tax"], 85000, 0, 0, "good", "internal", "2020-07-17"],
  ["Sunrise Charitable Trust", "Independent", "Trust", "Ananya Mehta", "Sneha Kapoor", "Nagpur", ["Audit", "Direct Tax"], 240000, 60000, 55, "watch", "masked", "2018-06-25"],
  ["Orbit Fintech Pvt Ltd", "Independent", "Private Ltd", "Ananya Mehta", "Meera Shah", "Mumbai", ["Advisory", "MIS", "ROC"], 2980000, 450000, 33, "good", "internal", "2023-02-14"],
  ["Tarang Media Pvt Ltd", "Independent", "Private Ltd", "Rohan Iyer", "Vikram Nair", "Mumbai", ["GST", "Books", "ROC"], 690000, 145000, 67, "watch", "masked", "2021-09-03"],
  ["Vasundhara Organics LLP", "Kaveri Group", "LLP", "Rohan Iyer", "Vikram Nair", "Mandya", ["GST", "Books"], 420000, 0, 0, "good", "masked", "2022-04-21"],
  ["Coastal Marine Exports Pvt Ltd", "Independent", "Private Ltd", "Ananya Mehta", "Sneha Kapoor", "Visakhapatnam", ["Audit", "GST", "Direct Tax"], 1680000, 280000, 52, "good", "masked", "2016-08-08"],
];
const stateCode: Record<string, string> = { Surat: "24", Vapi: "24", Ahmedabad: "24", Mysuru: "29", Mandya: "29", Bengaluru: "29", Pune: "27", Mumbai: "27", Nagpur: "27", Hyderabad: "36", Bhubaneswar: "21", Kochi: "32", Coonoor: "33", Tirupati: "37", Visakhapatnam: "37" };
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const panFor = (i: number, type: Client["type"]) => {
  const fourth = { "Private Ltd": "C", LLP: "F", Partnership: "F", Individual: "P", Trust: "T", Proprietorship: "P" }[type];
  return `AA${letters[i % 24]}${fourth}${letters[(i * 7) % 24]}${String(1000 + i * 137).slice(-4)}${letters[(i * 11) % 24]}`; // 4th character = holder type
};
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export const clients: Client[] = seeds.map(([name, group, type, partner, manager, city, services, feesYtd, outstanding, oldestDueDays, health, aiPolicy, since], i) => {
  const pan = panFor(i, type);
  const first = name.split(" ")[0]!.replace(/[^A-Za-z]/g, "");
  const regs: Client["registrations"] = [{ kind: "PAN", value: pan }];
  if (services.includes("GST")) regs.push({ kind: "GSTIN", value: `${stateCode[city] ?? "27"}${pan}1Z${letters[i % 24]}` });
  if (type === "Private Ltd") regs.push({ kind: "CIN", value: `U${17100 + i * 311}GJ${2010 + (i % 12)}PTC${String(100000 + i * 7919).slice(0, 6)}` });
  if (type === "LLP") regs.push({ kind: "LLPIN", value: `AA${letters[i % 24]}-${String(1000 + i * 59).slice(-4)}` });
  if (type !== "Individual") regs.push({ kind: "TAN", value: `${pan.slice(0, 4)}${String(10000 + i * 431).slice(-5)}${letters[(i * 3) % 24]}` });
  return {
    id: slug(name), name, group, type, partner, manager, city, services, feesYtd, outstanding, oldestDueDays, health, aiPolicy, since,
    registrations: regs,
    contacts: [
      { name: type === "Individual" ? name : `${["Rahul", "Kavita", "Suresh", "Lakshmi", "Imran", "Deepa"][i % 6]} ${first}`, role: type === "Individual" ? "Self" : "Director / CFO", email: `accounts@${slug(first)}.example`, phone: `+91 98${String(10000000 + i * 1234567).slice(0, 8)}` },
      ...(type === "Individual" ? [] : [{ name: `${["Anil", "Pooja", "Ganesh", "Ritu"][i % 4]} ${["Kulkarni", "Verma", "Pillai", "Bose"][i % 4]}`, role: "Accounts Manager", email: `finance@${slug(first)}.example`, phone: `+91 99${String(20000000 + i * 7654321).slice(0, 8)}` }]),
    ],
  };
});
export const clientById = (id: string) => clients.find((c) => c.id === id);

export const engagements: Engagement[] = [
  { id: "e-stx-sa", clientId: "sharma-textiles-pvt-ltd", name: "Statutory Audit", department: "Audit", fy: "2025-26", stage: "Fieldwork", partner: "Ananya Mehta", manager: "Sneha Kapoor", team: ["Neha Das", "Karthik Reddy"], due: "2027-01-15", budgetHours: 320, actualHours: 198, fee: 650000, billed: 325000 },
  { id: "e-stx-ta", clientId: "sharma-textiles-pvt-ltd", name: "Tax Audit (Form 3CD)", department: "Direct Tax", fy: "2025-26", stage: "Completion", partner: "Rohan Iyer", manager: "Sneha Kapoor", team: ["Farhan Qureshi"], due: "2026-12-31", budgetHours: 90, actualHours: 84, fee: 180000, billed: 90000 },
  { id: "e-stx-gst", clientId: "sharma-textiles-pvt-ltd", name: "GST Compliance (monthly)", department: "GST", fy: "2026-27", stage: "Fieldwork", partner: "Ananya Mehta", manager: "Vikram Nair", team: ["Arjun Patil"], due: "2027-03-31", budgetHours: 140, actualHours: 96, fee: 216000, billed: 144000 },
  { id: "e-sac-sa", clientId: "sahyadri-auto-components-pvt-ltd", name: "Statutory Audit", department: "Audit", fy: "2025-26", stage: "Review", partner: "Ananya Mehta", manager: "Sneha Kapoor", team: ["Neha Das", "Karthik Reddy"], due: "2026-12-28", budgetHours: 420, actualHours: 461, fee: 950000, billed: 475000 },
  { id: "e-sac-dd", clientId: "sahyadri-auto-components-pvt-ltd", name: "Vendor Due Diligence", department: "Advisory", fy: "2026-27", stage: "Fieldwork", partner: "Ananya Mehta", manager: "Meera Shah", team: ["Neha Das"], due: "2027-02-10", budgetHours: 260, actualHours: 120, fee: 1400000, billed: 420000 },
  { id: "e-kav-sa", clientId: "kaveri-agro-foods-pvt-ltd", name: "Statutory Audit", department: "Audit", fy: "2025-26", stage: "Reporting", partner: "Rohan Iyer", manager: "Sneha Kapoor", team: ["Neha Das"], due: "2026-12-22", budgetHours: 300, actualHours: 286, fee: 720000, billed: 720000 },
  { id: "e-kav-mis", clientId: "kaveri-agro-foods-pvt-ltd", name: "Monthly MIS", department: "MIS", fy: "2026-27", stage: "Fieldwork", partner: "Rohan Iyer", manager: "Meera Shah", team: ["Priya Joshi"], due: "2027-03-31", budgetHours: 120, actualHours: 74, fee: 360000, billed: 240000 },
  { id: "e-dss-books", clientId: "deccan-solar-systems-pvt-ltd", name: "Bookkeeping & Closing", department: "Books", fy: "2026-27", stage: "Fieldwork", partner: "Rohan Iyer", manager: "Meera Shah", team: ["Priya Joshi"], due: "2027-03-31", budgetHours: 200, actualHours: 128, fee: 420000, billed: 315000 },
  { id: "e-anv-ind", clientId: "anvaya-healthcare-pvt-ltd", name: "Ind AS Transition", department: "Advisory", fy: "2026-27", stage: "Planning", partner: "Ananya Mehta", manager: "Sneha Kapoor", team: ["Neha Das"], due: "2027-03-15", budgetHours: 340, actualHours: 60, fee: 1650000, billed: 330000 },
  { id: "e-sap-roc", clientId: "saptagiri-constructions-pvt-ltd", name: "ROC Annual Filings", department: "ROC", fy: "2025-26", stage: "Completion", partner: "Rohan Iyer", manager: "Vikram Nair", team: ["Arjun Patil"], due: "2026-12-30", budgetHours: 24, actualHours: 20, fee: 45000, billed: 0 },
  { id: "e-orb-vcfo", clientId: "orbit-fintech-pvt-ltd", name: "Virtual CFO", department: "Advisory", fy: "2026-27", stage: "Fieldwork", partner: "Ananya Mehta", manager: "Meera Shah", team: ["Priya Joshi"], due: "2027-03-31", budgetHours: 480, actualHours: 310, fee: 2400000, billed: 1600000 },
  { id: "e-mdr-itr", clientId: "dr-radhika-menon", name: "Income Tax Return", department: "Direct Tax", fy: "2026-27", stage: "Acceptance", partner: "Rohan Iyer", manager: "Farhan Qureshi", team: ["Farhan Qureshi"], due: "2027-07-31", budgetHours: 8, actualHours: 0, fee: 25000, billed: 0 },
];
export const engagementById = (id: string) => engagements.find((e) => e.id === id);

let t = 0;
const task = (title: string, clientId: string, assignee: string, due: string, priority: Task["priority"], department: Task["department"], engagementId?: string, done = false): Task =>
  ({ id: `t${++t}`, title, clientId, assignee, due, priority, department, engagementId, done });
export const tasks: Task[] = [
  task("Review inventory valuation working paper (C2)", "sharma-textiles-pvt-ltd", "Ananya Mehta", "2026-12-18", "high", "Audit", "e-stx-sa"),
  task("Approve fee proposal: Anvaya Ind AS phase 2", "anvaya-healthcare-pvt-ltd", "Ananya Mehta", "2026-12-18", "normal", "Advisory", "e-anv-ind"),
  task("Clear review notes before sign-off", "sahyadri-auto-components-pvt-ltd", "Ananya Mehta", "2026-12-19", "high", "Audit", "e-sac-sa"),
  task("Sign audit report and record UDIN", "kaveri-agro-foods-pvt-ltd", "Ananya Mehta", "2026-12-21", "high", "Audit", "e-kav-sa"),
  task("Call CFO on unreconciled supplier balances", "sharma-textiles-pvt-ltd", "Ananya Mehta", "2026-12-22", "normal", "Audit", "e-stx-sa"),
  task("Review DD findings draft: inventory and capex", "sahyadri-auto-components-pvt-ltd", "Ananya Mehta", "2026-12-23", "normal", "Advisory", "e-sac-dd"),
  task("Partner review: tax audit report Form 3CD", "sharma-textiles-pvt-ltd", "Ananya Mehta", "2026-12-24", "normal", "Direct Tax", "e-stx-ta"),
  task("Prepare GSTR-3B for November", "konark-steel-traders", "Arjun Patil", "2026-12-20", "high", "GST"),
  task("2B vs purchase register reconciliation", "sharma-textiles-pvt-ltd", "Arjun Patil", "2026-12-19", "high", "GST", "e-stx-gst"),
  task("Bank reconciliation: November", "deccan-solar-systems-pvt-ltd", "Priya Joshi", "2026-12-17", "normal", "Books", "e-dss-books"),
  task("Review B1 revenue cut-off and conclude on note rn2", "sharma-textiles-pvt-ltd", "Sneha Kapoor", "2026-12-19", "high", "Audit", "e-stx-sa"),
  task("Finalise CARO 2020 reporting draft (G1)", "sharma-textiles-pvt-ltd", "Sneha Kapoor", "2026-12-23", "normal", "Audit", "e-stx-sa"),
  task("Send review summary to partner", "sahyadri-auto-components-pvt-ltd", "Sneha Kapoor", "2026-12-18", "normal", "Audit", "e-sac-sa"),
  task("Complete sales sample testing B2 (13 items left)", "sharma-textiles-pvt-ltd", "Karthik Reddy", "2026-12-19", "high", "Audit", "e-stx-sa"),
  task("Reconcile Vardhman Yarns confirmation difference (rn3)", "sharma-textiles-pvt-ltd", "Karthik Reddy", "2026-12-20", "high", "Audit", "e-stx-sa"),
  task("Start fixed asset additions vouching (E1)", "sharma-textiles-pvt-ltd", "Karthik Reddy", "2026-12-24", "normal", "Audit", "e-stx-sa"),
  task("Send MIS pack for November", "kaveri-agro-foods-pvt-ltd", "Meera Shah", "2026-12-15", "normal", "MIS", "e-kav-mis", true),
];

export const workingPapers: WorkingPaper[] = [
  { id: "wp1", ref: "A1", area: "Planning", title: "Understanding the entity and its environment", preparer: "Neha Das", reviewer: "Sneha Kapoor", status: "Reviewed", evidence: 6, updated: "2026-11-04" },
  { id: "wp2", ref: "A2", area: "Planning", title: "Materiality and performance materiality", preparer: "Sneha Kapoor", reviewer: "Ananya Mehta", status: "Reviewed", evidence: 2, updated: "2026-11-06" },
  { id: "wp3", ref: "A3", area: "Planning", title: "Risk assessment and audit strategy", preparer: "Sneha Kapoor", reviewer: "Ananya Mehta", status: "Reviewed", evidence: 4, updated: "2026-11-08" },
  { id: "wp4", ref: "B1", area: "Revenue", title: "Revenue cut-off testing", preparer: "Neha Das", reviewer: "Sneha Kapoor", status: "Ready for review", evidence: 18, updated: "2026-12-14" },
  { id: "wp5", ref: "B2", area: "Revenue", title: "Sales sample testing (MUS, 40 items)", preparer: "Karthik Reddy", reviewer: "Neha Das", status: "In progress", evidence: 27, updated: "2026-12-17" },
  { id: "wp6", ref: "C1", area: "Inventory", title: "Physical verification attendance", preparer: "Neha Das", reviewer: "Sneha Kapoor", status: "Reviewed", evidence: 9, updated: "2026-11-28" },
  { id: "wp7", ref: "C2", area: "Inventory", title: "Inventory valuation (NRV and costing)", preparer: "Neha Das", reviewer: "Ananya Mehta", status: "Ready for review", evidence: 12, updated: "2026-12-16" },
  { id: "wp8", ref: "D1", area: "Payables", title: "Supplier balance confirmations", preparer: "Karthik Reddy", reviewer: "Neha Das", status: "In progress", evidence: 21, updated: "2026-12-17" },
  { id: "wp9", ref: "E1", area: "Fixed assets", title: "Additions vouching and capitalisation", preparer: "Karthik Reddy", reviewer: "Neha Das", status: "Not started", evidence: 0, updated: "2026-12-01" },
  { id: "wp10", ref: "F1", area: "Related parties", title: "Related party transactions (AS 18 / Sec 188)", preparer: "Neha Das", reviewer: "Ananya Mehta", status: "In progress", evidence: 5, updated: "2026-12-15" },
  { id: "wp11", ref: "G1", area: "Reporting", title: "CARO 2020 reporting", preparer: "Sneha Kapoor", reviewer: "Ananya Mehta", status: "Not started", evidence: 0, updated: "2026-12-01" },
];

export const reviewNotes: ReviewNote[] = [
  { id: "rn1", wpRef: "C2", text: "NRV workings use October selling prices; update to post-balance-sheet sales in April–May and re-test the 12 slow-moving items.", by: "Ananya Mehta", to: "Neha Das", raised: "2026-12-16", severity: "high", cleared: false },
  { id: "rn2", wpRef: "B1", text: "Two invoices dated 30 March were dispatched on 3 April (LR copies). Quantify the cut-off error and conclude on materiality.", by: "Sneha Kapoor", to: "Neha Das", raised: "2026-12-15", severity: "high", cleared: false },
  { id: "rn3", wpRef: "D1", text: "Confirmation from Vardhman Yarns differs by ₹4,82,150. Obtain the supplier's ledger and reconcile.", by: "Neha Das", to: "Karthik Reddy", raised: "2026-12-17", severity: "normal", cleared: false },
  { id: "rn4", wpRef: "A3", text: "Add fraud risk on revenue recognition explicitly (SA 240).", by: "Ananya Mehta", to: "Sneha Kapoor", raised: "2026-11-07", severity: "normal", cleared: true, response: "Added at A3 para 4.2 with linked procedures B1, B2." },
];

export const leadLines: LeadLine[] = [
  { id: "l1", head: "Revenue from operations", schedule: "Statement of P&L · Note 22", cy: -486420000, py: -438910000, mapped: true },
  { id: "l2", head: "Cost of materials consumed", schedule: "Statement of P&L · Note 23", cy: 312880000, py: 286140000, mapped: true },
  { id: "l3", head: "Employee benefits expense", schedule: "Statement of P&L · Note 25", cy: 41260000, py: 37820000, mapped: true },
  { id: "l4", head: "Finance costs", schedule: "Statement of P&L · Note 26", cy: 18940000, py: 11280000, mapped: true },
  { id: "l5", head: "Inventories", schedule: "Balance Sheet · Note 9", cy: 98420000, py: 81360000, mapped: true },
  { id: "l6", head: "Trade receivables", schedule: "Balance Sheet · Note 10", cy: 112640000, py: 84120000, mapped: true },
  { id: "l7", head: "Trade payables", schedule: "Balance Sheet · Note 18", cy: -76350000, py: -71880000, mapped: true },
  { id: "l8", head: "Short-term borrowings", schedule: "Balance Sheet · Note 16", cy: -142800000, py: -96400000, mapped: true },
  { id: "l9", head: "Suspense – unidentified receipts", schedule: "Not mapped", cy: 1284000, py: 0, mapped: false },
];

const gstClients = clients.filter((c) => c.services.includes("GST"));
const statuses: GstReturn["status"][] = ["Filed", "Filed", "Client approval", "Review", "In progress", "Data awaited", "Not started"];
export const gstReturns: GstReturn[] = gstClients.flatMap((c, i) => {
  const gstin = c.registrations.find((r) => r.kind === "GSTIN")!.value;
  const s1 = statuses[i % 2 === 0 ? 0 : (i + 1) % 3];
  const s3 = statuses[(i * 3 + 2) % statuses.length];
  return [
    { id: `g1-${c.id}`, clientId: c.id, gstin, form: "GSTR-1" as const, period: "2026-11", due: "2026-12-11", status: s1, assignee: i % 2 ? "Arjun Patil" : "Vikram Nair", ...(s1 === "Filed" ? { arn: `AA${gstin.slice(0, 2)}1226${String(100000 + i * 3571).slice(0, 6)}A` } : {}) },
    { id: `g3-${c.id}`, clientId: c.id, gstin, form: "GSTR-3B" as const, period: "2026-11", due: "2026-12-20", status: s3, assignee: i % 2 ? "Arjun Patil" : "Vikram Nair", mismatch: [0, 18450, 0, 126800, 4200, 0, 56300][i % 7], ...(s3 === "Filed" ? { arn: `AA${gstin.slice(0, 2)}1226${String(200000 + i * 3571).slice(0, 6)}B` } : {}) },
  ];
});

export const approvals: Approval[] = [
  { id: "ap1", kind: "Audit sign-off", title: "Sign audit report: Kaveri Agro Foods FY 2025-26", clientId: "kaveri-agro-foods-pvt-ltd", requestedBy: "Sneha Kapoor", requestedOn: "2026-12-17", regulated: true,
    details: [{ label: "Engagement", value: "Statutory Audit FY 2025-26" }, { label: "Opinion", value: "Unmodified" }, { label: "Open review notes", value: "0" }, { label: "EQCR", value: "Not required" }], note: "All gates passed. Draft report, CARO annexure and management representation letter are attached for your review." },
  { id: "ap2", kind: "Fee proposal", title: "Fee proposal: Anvaya Healthcare Ind AS phase 2", clientId: "anvaya-healthcare-pvt-ltd", requestedBy: "Sneha Kapoor", requestedOn: "2026-12-16", amount: 850000, regulated: false,
    details: [{ label: "Estimated hours", value: "180" }, { label: "Effective rate", value: "₹4,722 / hour" }, { label: "Firm standard rate", value: "₹4,500 / hour" }], note: "Covers opening balance sheet adjustments and first Ind AS financial statements." },
  { id: "ap3", kind: "Write-off", title: "Write off unbilled WIP: Sahyadri statutory audit", clientId: "sahyadri-auto-components-pvt-ltd", requestedBy: "Sneha Kapoor", requestedOn: "2026-12-15", amount: 184500, regulated: false,
    details: [{ label: "Budget hours", value: "420" }, { label: "Actual hours", value: "461 (110%)" }, { label: "Reason", value: "Restated inventory records, two additional site visits" }], note: "Recommend writing off 41 hours; client has agreed to an additional ₹60,000 separately." },
  { id: "ap4", kind: "Automation step", title: "Send overdue fee reminder (second) to 4 clients", requestedBy: "Automation · Collections reminders", requestedOn: "2026-12-18", regulated: false,
    details: [{ label: "Workflow", value: "Collections reminders v3" }, { label: "Clients", value: "Sahyadri, Saptagiri, Sharma Textiles, Tarang Media" }, { label: "Total overdue", value: "₹20,40,000" }], note: "Second reminders need partner approval under the firm's collections policy." },
  { id: "ap5", kind: "Leave", title: "Leave: Neha Das, 26–31 Dec (4 working days)", requestedBy: "Neha Das", requestedOn: "2026-12-14", regulated: false,
    details: [{ label: "Balance after", value: "6 days" }, { label: "Conflicts", value: "Sharma Textiles fieldwork due 15 Jan" }], note: "Karthik will continue sales sampling; review notes C2 and B1 will be cleared before leave." },
  { id: "ap6", kind: "Invoice", title: "Invoice: Orbit Fintech VCFO, December milestone", clientId: "orbit-fintech-pvt-ltd", requestedBy: "Finance team", requestedOn: "2026-12-18", amount: 200000, regulated: false,
    details: [{ label: "Milestone", value: "Monthly retainer, December" }, { label: "GST", value: "18% (₹36,000)" }], note: "Raised automatically from the engagement's billing schedule." },
];

export const notifications: Notification[] = [
  { id: "n1", title: "Review note raised on D1", body: "Neha Das raised a note on supplier confirmations for Sharma Textiles.", at: "2026-12-18T09:12", read: false },
  { id: "n2", title: "GSTR-3B due in 2 days", body: "6 clients have not approved their November return summary.", at: "2026-12-18T08:00", read: false },
  { id: "n3", title: "Example: Tally trial balance refreshed", body: "How a Sharma Textiles refresh will be reported once the Tally gateway is built. Nothing is connected in this prototype.", at: "2026-12-18T07:30", read: false },
  { id: "n4", title: "Documents received", body: "Deccan Solar uploaded 3 of 5 requested items for November closing.", at: "2026-12-17T18:44", read: true },
  { id: "n5", title: "Budget alert", body: "Sahyadri statutory audit has used 110% of budgeted hours.", at: "2026-12-17T10:05", read: true },
];

export const activity: Activity[] = [
  { id: "a1", at: "2026-12-18T09:12", who: "Neha Das", text: "raised a review note on D1 Supplier balance confirmations", clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" },
  { id: "a2", at: "2026-12-18T07:30", who: "Tally gateway", text: "imported the trial balance for 1 Apr–30 Nov (sample)", clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" },
  { id: "a3", at: "2026-12-17T16:20", who: "Karthik Reddy", text: "uploaded 9 evidence files to B2 Sales sample testing", clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" },
  { id: "a4", at: "2026-12-16T12:02", who: "Ananya Mehta", text: "raised a high-priority note on C2 Inventory valuation", clientId: "sharma-textiles-pvt-ltd", engagementId: "e-stx-sa" },
  { id: "a5", at: "2026-12-15T11:40", who: "Rahul Sharma (client)", text: "approved the GSTR-1 summary for November", clientId: "sharma-textiles-pvt-ltd" },
  { id: "a6", at: "2026-12-12T15:10", who: "Finance team", text: "raised invoice INV/26-27/0418 for ₹1,62,500", clientId: "sharma-textiles-pvt-ltd" },
];

export const invoices: Invoice[] = [
  { id: "i1", number: "INV/26-27/0418", clientId: "sharma-textiles-pvt-ltd", date: "2026-12-12", due: "2027-01-11", amount: 162500, paid: 0 },
  { id: "i2", number: "INV/26-27/0371", clientId: "sharma-textiles-pvt-ltd", date: "2026-10-05", due: "2026-11-04", amount: 177000, paid: 0 },
  { id: "i3", number: "INV/26-27/0302", clientId: "sharma-textiles-pvt-ltd", date: "2026-08-20", due: "2026-09-19", amount: 80500, paid: 0 },
  { id: "i4", number: "INV/26-27/0244", clientId: "sharma-textiles-pvt-ltd", date: "2026-07-02", due: "2026-08-01", amount: 236000, paid: 236000 },
  { id: "i5", number: "INV/26-27/0120", clientId: "sharma-textiles-pvt-ltd", date: "2026-05-10", due: "2026-06-09", amount: 354000, paid: 354000 },
];

export const documents: DocItem[] = [
  { id: "d1", name: "Trial balance 1 Apr–30 Nov 2026.xlsx", folder: "FY 2025-26 / Statutory Audit / 02 Client data", size: "184 KB", by: "Tally gateway", at: "2026-12-18", version: 4 },
  { id: "d2", name: "Inventory valuation workings.xlsx", folder: "FY 2025-26 / Statutory Audit / 04 Working papers", size: "92 KB", by: "Neha Das", at: "2026-12-16", version: 3 },
  { id: "d3", name: "Supplier confirmations (21).pdf", folder: "FY 2025-26 / Statutory Audit / 05 Evidence", size: "6.2 MB", by: "Karthik Reddy", at: "2026-12-17", version: 1 },
  { id: "d4", name: "Engagement letter signed.pdf", folder: "FY 2025-26 / Statutory Audit / 01 Engagement", size: "412 KB", by: "Sneha Kapoor", at: "2026-06-04", version: 1 },
  { id: "d5", name: "GSTR-2B November 2026.json", folder: "FY 2026-27 / GST / November", size: "1.1 MB", by: "Arjun Patil", at: "2026-12-14", version: 1 },
  { id: "d6", name: "Board minutes Q2.pdf", folder: "FY 2025-26 / Statutory Audit / 02 Client data", size: "2.4 MB", by: "Rahul Sharma (client)", at: "2026-11-21", version: 1 },
];

export const connectors: Connector[] = [
  { id: "tally", name: "TallyPrime gateway agent", category: "Accounting", method: "XML over HTTP via local agent, outbound WSS", location: "Local agent", access: "Read + write", status: "In development", release: "R2", note: "Built on your Tally Direct connector, which works locally today outside this platform." },
  { id: "zoho-books", name: "Zoho Books", category: "Accounting", method: "REST v3 + OAuth 2.0 (India DC)", location: "Cloud", access: "Read + write", status: "Not built", release: "R3", note: "Read-only custom role per client organisation." },
  { id: "zoho-analytics", name: "Zoho Analytics", category: "Reporting", method: "REST v2 + OAuth 2.0", location: "Cloud", access: "Read + write", status: "Not built", release: "R3", note: "Push normalised MIS datasets." },
  { id: "graph", name: "Microsoft 365 (Graph)", category: "Office", method: "REST + OAuth, change notifications", location: "Cloud", access: "Read + write", status: "Not built", release: "R3", note: "Mail filing, calendar, SharePoint co-authoring." },
  { id: "entra", name: "Microsoft Entra ID sign-in", category: "Identity", method: "OIDC", location: "Cloud", access: "Read", status: "Not built", release: "Foundations", note: "Staff single sign-on with MFA." },
  { id: "sap-file", name: "SAP extract templates", category: "Accounting", method: "Standard extracts + completeness checks", location: "File", access: "Read", status: "Not built", release: "R4", note: "Tier 1 of the SAP strategy." },
  { id: "dynamics", name: "Dynamics 365 Business Central", category: "Accounting", method: "API v2.0 + OAuth", location: "Cloud", access: "Read + write", status: "Not built", release: "R5", note: "" },
  { id: "gsp", name: "GST Suvidha Provider", category: "Tax", method: "GSP REST APIs, taxpayer OTP consent", location: "Cloud", access: "Read", status: "Not built", release: "R5", note: "File-based 2B reconciliation comes first (R2)." },
  { id: "whatsapp", name: "WhatsApp Business Platform", category: "Messaging", method: "Cloud API + webhooks", location: "Cloud", access: "Read + write", status: "Not built", release: "R5", note: "Notifications and portal links only." },
  { id: "esign", name: "E-signature and DSC signing", category: "Signing", method: "Aadhaar eSign / provider APIs; local PKCS#11 for DSC", location: "Local agent", access: "Read + write", status: "Not built", release: "R5", note: "" },
];

export const gatewayDevices: GatewayDevice[] = [
  { id: "gw1", name: "OFFICE-TALLY-01", site: "Firm office · bookkeeping desk", companies: ["Deccan Solar Systems Pvt Ltd", "Meridian Edutech LLP", "Konark Steel Traders"], mode: "Read + approved writes", lastSeen: "2026-12-18T09:20", online: true },
  { id: "gw2", name: "STX-ACCOUNTS-PC", site: "Client site · Sharma Textiles, Surat", companies: ["Sharma Textiles Pvt Ltd"], mode: "Read only", lastSeen: "2026-12-18T07:31", online: true },
  { id: "gw3", name: "SAC-FIN-SERVER", site: "Client site · Sahyadri, Pune", companies: ["Sahyadri Auto Components Pvt Ltd"], mode: "Read only", lastSeen: "2026-12-16T19:02", online: false },
];

// Firm-level series for the management dashboard (FY 2026-27, April to November).
export const months = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
export const revenueByDept: { dept: string; values: number[] }[] = [
  { dept: "Audit & assurance", values: [38, 31, 44, 62, 71, 88, 54, 47].map((v) => v * 1e5) },
  { dept: "Tax (GST & direct)", values: [42, 39, 41, 58, 66, 74, 49, 45].map((v) => v * 1e5) },
  { dept: "Accounting & MIS", values: [24, 25, 25, 26, 26, 27, 27, 28].map((v) => v * 1e5) },
  { dept: "Advisory", values: [18, 22, 15, 21, 33, 28, 36, 41].map((v) => v * 1e5) },
];
export const billedVsCollected = { billed: [118, 112, 131, 162, 189, 212, 163, 158].map((v) => v * 1e5), collected: [96, 108, 114, 129, 151, 176, 168, 149].map((v) => v * 1e5) };
export const utilisation = {
  teams: ["Audit", "GST", "Direct Tax", "Books", "MIS", "Advisory"],
  weeks: ["W40", "W41", "W42", "W43", "W44", "W45", "W46", "W47", "W48", "W49", "W50", "W51"],
  values: [
    [72, 75, 81, 86, 88, 92, 95, 97, 101, 104, 99, 96],
    [84, 86, 90, 92, 79, 82, 85, 88, 90, 93, 95, 97],
    [91, 94, 88, 76, 71, 68, 70, 72, 74, 73, 75, 77],
    [80, 81, 79, 82, 83, 84, 82, 85, 86, 84, 83, 85],
    [70, 72, 74, 71, 73, 75, 76, 74, 78, 80, 79, 81],
    [64, 66, 70, 75, 78, 82, 85, 88, 84, 86, 90, 92],
  ],
};
export const ageing = [
  { bucket: "0–30 days", amount: 1840000 },
  { bucket: "31–60 days", amount: 1120000 },
  { bucket: "61–90 days", amount: 760000 },
  { bucket: "91–180 days", amount: 1480000 },
  { bucket: "Over 180 days", amount: 420000 },
];
