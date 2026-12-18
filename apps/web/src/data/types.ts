// Domain types for the prototype. They mirror the schemas in docs/03-architecture.md § 3.5.
import type { ExcelLayout } from "../lib/tallyImport";

export type Role = "partner" | "manager" | "article" | "admin";
export type Department = "Audit" | "GST" | "Direct Tax" | "Books" | "ROC" | "MIS" | "Advisory";

export interface Person { id: string; name: string; title: string; department: Department | "Firm"; capacity: number; logged: number }

export interface Registration { kind: "PAN" | "GSTIN" | "TAN" | "CIN" | "LLPIN"; value: string }
export interface Contact { name: string; role: string; email: string; phone: string }

export interface Client {
  id: string;
  name: string;
  group: string;
  type: "Private Ltd" | "LLP" | "Partnership" | "Individual" | "Trust" | "Proprietorship";
  partner: string;
  manager: string;
  city: string;
  services: Department[];
  feesYtd: number;
  outstanding: number;
  oldestDueDays: number;
  health: "good" | "watch" | "risk";
  aiPolicy: "masked" | "internal" | "prohibited";
  registrations: Registration[];
  contacts: Contact[];
  since: string;
}

export type EngagementStage = "Acceptance" | "Planning" | "Fieldwork" | "Review" | "Completion" | "Reporting" | "Archived";
export interface Engagement {
  id: string;
  clientId: string;
  name: string;
  department: Department;
  fy: string;
  stage: EngagementStage;
  partner: string;
  manager: string;
  team: string[];
  due: string;
  budgetHours: number;
  actualHours: number;
  fee: number;
  billed: number;
}

export interface Task {
  id: string;
  title: string;
  clientId: string;
  engagementId?: string;
  assignee: string;
  due: string;
  priority: "high" | "normal" | "low";
  done: boolean;
  department: Department;
}

export type WpStatus = "Not started" | "In progress" | "Ready for review" | "Reviewed";
export interface WorkingPaper { id: string; ref: string; area: string; title: string; preparer: string; reviewer: string; status: WpStatus; evidence: number; updated: string }
export interface ReviewNote { id: string; wpRef: string; text: string; by: string; to: string; raised: string; severity: "high" | "normal"; cleared: boolean; response?: string }
export interface LeadLine { id: string; head: string; schedule: string; cy: number; py: number; mapped: boolean }

export type ReturnStatus = "Not started" | "Data awaited" | "In progress" | "Review" | "Client approval" | "Filed";
export interface GstReturn { id: string; clientId: string; gstin: string; form: "GSTR-1" | "GSTR-3B"; period: string; due: string; status: ReturnStatus; assignee: string; arn?: string; mismatch?: number }

export type ApprovalKind = "Fee proposal" | "Write-off" | "Audit sign-off" | "Leave" | "Automation step" | "Invoice";
export interface Approval {
  id: string;
  kind: ApprovalKind;
  title: string;
  clientId?: string;
  requestedBy: string;
  requestedOn: string;
  amount?: number;
  regulated: boolean;
  details: { label: string; value: string }[];
  note: string;
}

export interface Notification { id: string; title: string; body: string; at: string; read: boolean; to?: string }
export interface Activity { id: string; at: string; who: string; text: string; clientId?: string; engagementId?: string }

export type ConnectorStatus = "Not built" | "In development" | "Sandbox-tested" | "Live";
export interface Connector { id: string; name: string; category: string; method: string; location: "Cloud" | "Local agent" | "File"; access: "Read" | "Read + write"; status: ConnectorStatus; release: string; note: string }
/** A trial balance imported from a TallyPrime export. Amounts are whole paise, debit positive. */
export interface TallyImport {
  id: string; clientId: string; asAt: string; fileName: string; sha256: string; importedBy: string; importedAt: string;
  format: "XML" | "Excel"; excel?: ExcelLayout;
  rows: { name: string; closing: number }[]; unreadable: string[]; debit: number; credit: number; difference: number;
  /** Set when the importer saw a difference or unreadable rows and chose to import anyway. */
  acknowledged?: string;
}

export interface Invoice { id: string; number: string; clientId: string; date: string; due: string; amount: number; paid: number }
export interface DocItem { id: string; name: string; folder: string; size: string; by: string; at: string; version: number }
