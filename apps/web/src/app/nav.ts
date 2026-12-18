import {
  BarChart3, BookOpen, Briefcase, Building2, Calculator, CheckCheck, ClipboardCheck, FileSpreadsheet, FileText, FolderOpen,
  Gauge, Home, Landmark, Library, Palette, PlugZap, Receipt, Scale, ShieldCheck, Users, Wrench, type LucideIcon,
} from "lucide-react";
import type { Role } from "../data/types";

export interface NavItem { label: string; to: string; icon: LucideIcon; roles?: Role[]; params?: Record<string, string> }
export interface NavGroup { label?: string; items: NavItem[] }

const staff: Role[] = ["partner", "manager", "article"];
const fees: Role[] = ["partner", "manager"];

export const navGroups: NavGroup[] = [
  { items: [
    { label: "Home", to: "/", icon: Home },
    { label: "Firm dashboard", to: "/dashboard", icon: Gauge, roles: ["partner"] },
    { label: "Approvals", to: "/approvals", icon: CheckCheck, roles: ["partner", "manager"] },
  ] },
  { label: "Work", items: [
    { label: "Clients", to: "/clients", icon: Building2, roles: staff },
    { label: "Engagements", to: "/work", icon: Briefcase, roles: staff },
  ] },
  { label: "Departments", items: [
    { label: "Audit & Assurance", to: "/engagements/$engagementId", params: { engagementId: "e-stx-sa" }, icon: ClipboardCheck, roles: staff },
    { label: "GST", to: "/gst", icon: Receipt, roles: staff },
    { label: "Direct Tax & TDS", to: "/m/$module", params: { module: "direct-tax" }, icon: Calculator, roles: staff },
    { label: "Accounting", to: "/m/$module", params: { module: "accounting" }, icon: BookOpen, roles: staff },
    { label: "Corporate Law & ROC", to: "/m/$module", params: { module: "roc" }, icon: Landmark, roles: staff },
    { label: "MIS & Reporting", to: "/m/$module", params: { module: "mis" }, icon: BarChart3, roles: staff },
    { label: "Advisory", to: "/m/$module", params: { module: "advisory" }, icon: Scale, roles: staff },
  ] },
  { label: "Firm", items: [
    { label: "Billing & Finance", to: "/m/$module", params: { module: "billing" }, icon: FileSpreadsheet, roles: fees },
    { label: "Documents", to: "/m/$module", params: { module: "documents" }, icon: FolderOpen, roles: staff },
    { label: "People", to: "/m/$module", params: { module: "people" }, icon: Users },
    { label: "Quality & Risk", to: "/m/$module", params: { module: "quality" }, icon: ShieldCheck, roles: ["partner", "manager"] },
    { label: "Knowledge Hub", to: "/m/$module", params: { module: "knowledge" }, icon: Library },
    { label: "Tools Centre", to: "/m/$module", params: { module: "tools" }, icon: Wrench },
  ] },
  { label: "Admin", items: [
    { label: "Integration Hub", to: "/integrations", icon: PlugZap, roles: ["admin", "partner"] },
    { label: "Design system", to: "/design-system", icon: Palette },
    { label: "Reports", to: "/m/$module", params: { module: "reports" }, icon: FileText, roles: ["partner", "manager"] },
  ] },
];

export const visibleNav = (role: Role) =>
  navGroups.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role)) })).filter((g) => g.items.length);

/** Modules in the blueprint that this prototype does not draw yet. Their pages say so plainly. */
export const plannedModules: Record<string, { title: string; release: string; purpose: string; features: string[] }> = {
  "direct-tax": { title: "Direct Tax & TDS", release: "Release 3", purpose: "ITR and tax-audit season tracking, TDS returns, advance tax and notices.", features: ["ITR tracker with document checklist per client", "Tax audit tracker linked to Form 3CD working papers", "TDS return preparation checklist and FVU tracking", "Advance tax reminders by instalment", "Income-tax notice register with reply deadlines"] },
  accounting: { title: "Accounting & Bookkeeping", release: "Release 3", purpose: "Client books, reconciliations, month-end and year-end closing.", features: ["Closing checklist per client and month", "Bank and GST reconciliation status", "Automated exception checks on imported ledgers", "Balance sheet schedules", "Financial statement drafts for review"] },
  roc: { title: "Corporate Law & ROC", release: "Release 3", purpose: "MCA filings, statutory registers and director KYC.", features: ["AOC-4, MGT-7, ADT-1 and DIR-3 KYC tracker", "SRN and challan records", "Board-meeting compliance calendar", "Statutory registers"] },
  mis: { title: "MIS & Financial Reporting", release: "Release 3", purpose: "Monthly MIS packs, client dashboards and consolidation.", features: ["MIS report generator from imported trial balances", "Budget vs actual", "Ratio analysis", "Consolidation across group entities", "PDF and Excel packs"] },
  advisory: { title: "Advisory, DD & Transactions", release: "Release 5", purpose: "Due diligence, IPO readiness, Ind AS transition, VCFO.", features: ["Milestones and deliverables", "Budget burn-up", "Secure data rooms", "Findings tracker"] },
  billing: { title: "Billing & Finance", release: "Release 2", purpose: "Proposals to cash: WIP, invoices, receipts, ageing and profitability.", features: ["WIP and realisation by engagement", "Milestone and retainer billing schedules", "Receivables ageing and collection workflow", "Department and client profitability"] },
  documents: { title: "Documents", release: "Release 1", purpose: "The firm's document system of record.", features: ["Standard folder structure per client, FY and engagement", "Versions, tags and full-text search", "Secure sharing with clients through the portal", "Retention and legal hold"] },
  people: { title: "People", release: "Release 1 (timesheets), Release 5 (HR depth)", purpose: "Timesheets, capacity, leave, appraisals, articleship and CPE.", features: ["Timesheets and utilisation", "Capacity vs demand for the next 8 weeks", "Leave and attendance", "Articleship records and CPE hours"] },
  quality: { title: "Quality & Risk", release: "Release 3", purpose: "Independence, conflicts, audit ceiling, EQCR and the DSC register.", features: ["Independence declarations", "Conflict checks at acceptance", "Audit ceiling per partner", "DSC register with custody log", "Peer-review evidence pack"] },
  knowledge: { title: "Knowledge Hub", release: "Release 5", purpose: "Templates, checklists, circulars and the firm's positions.", features: ["Template and checklist library", "Circulars and updates", "Search across firm knowledge (permission-filtered)"] },
  tools: { title: "Tools Centre", release: "Release 2 onwards", purpose: "Launchpad for independently deployed tools.", features: ["GST 2B reconciliation", "Bank statement extraction", "Trial balance analyser", "Audit sampling", "Working-paper generator"] },
  reports: { title: "Reports & Analytics", release: "Release 2 onwards", purpose: "Firm-wide reports with filters and scheduled exports.", features: ["Firm, department and employee reports", "Client profitability", "Pending compliance", "Billing and collections", "Excel and PDF exports"] },
};
