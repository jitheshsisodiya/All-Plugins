// Prompts and simulated model answers for the assistant demo. The answers are written with tokens, the way
// a model sees the request after masking; one deliberately uses the [ORG_001] variant and one an unknown
// token, so the re-identification step can be seen handling both.
import type { DictionaryEntry } from "../lib/masking";
import type { Client } from "../data/types";

export interface Scenario {
  id: string;
  label: string;
  prompt: (c: Client) => string;
  /** t(realValue) gives the token the masker assigned, so the answer refers to the same entities. */
  answer: (t: (v: string) => string, c: Client) => string;
}

const reg = (c: Client, kind: string) => c.registrations.find((r) => r.kind === kind)?.value;
const contact = (c: Client) => c.contacts[0] ?? { name: "the client", email: "", phone: "", role: "" };

/** What the platform already knows for this client: Layer A of detection. Ledger names come from imported books. */
export function dictionaryFor(c: Client): DictionaryEntry[] {
  return [
    { value: c.name, type: "ORG" },
    ...(c.group !== "Independent" && !c.group.endsWith("Family") ? [{ value: c.group, type: "ORG" as const }] : []),
    ...c.contacts.map((p) => ({ value: p.name, type: "PERSON" as const })),
    { value: "Vardhman Yarns", type: "ORG" }, // a supplier ledger name from the imported trial balance (sample)
  ];
}

export const scenarios: Scenario[] = [
  {
    id: "confirmations",
    label: "Draft an email chasing supplier confirmations",
    prompt: (c) => {
      const p = contact(c);
      return `Draft a polite email to ${p.name} (${p.email}, ${p.phone}) at ${c.name} asking for the pending supplier balance confirmations for FY 2025-26. The confirmation from Vardhman Yarns differs by ₹4,82,150 and we need their ledger to reconcile. Company PAN ${reg(c, "PAN") ?? "not on file"}${reg(c, "GSTIN") ? `, GSTIN ${reg(c, "GSTIN")}` : ""}.`;
    },
    answer: (t, c) => {
      const p = contact(c);
      // The subject line uses the [ORG_001] bracket variant some models produce; re-identification accepts it.
      return `Subject: Pending supplier balance confirmations, FY 2025-26 – ${t(c.name).replace("«", "[").replace("»", "]")}

Dear ${t(p.name)},

Thank you for your support during the audit fieldwork for ${t(c.name)}.

We are still awaiting balance confirmations from some suppliers. In particular, the confirmation received from ${t("Vardhman Yarns")} shows a difference of ₹4,82,150 against the books. Could you please share the supplier's ledger account for the year so that we can reconcile the difference?

For your reference, our request relates to PAN ${t(reg(c, "PAN") ?? "")}. If you would prefer us to contact the supplier directly, please confirm the email address we should use, or let us know at ${t(p.email)}.

We would be grateful to receive this by 24 December.

Warm regards,
Ananya Mehta
Engagement Partner`;
    },
  },
  {
    id: "gst-reminder",
    label: "Write a short GSTR-3B approval reminder",
    prompt: (c) => {
      const p = contact(c);
      return `Write a short, friendly WhatsApp-length reminder to ${p.name} of ${c.name} that the November 2026 GSTR-3B summary for GSTIN ${reg(c, "GSTIN") ?? "(no GSTIN on file)"} needs their approval by 20 December. Mention the portal link will follow.`;
    },
    answer: (t, c) => {
      const p = contact(c);
      return `Hello ${t(p.name)}, a quick reminder that the November 2026 GSTR-3B summary for ${t(c.name)} (GSTIN ${t(reg(c, "GSTIN") ?? "")}) is ready for your approval. Please approve it by 20 December so we can file on time. We'll send the secure portal link shortly. Thank you! – «PERSON_009»`;
    },
  },
  {
    id: "summary",
    label: "Summarise the client relationship for a partner",
    prompt: (c) => `Summarise the relationship with ${c.name} (${c.group}) for a partner review in five bullet points. Services: ${c.services.join(", ")}. Main contact ${contact(c).name}, ${contact(c).role}. Client since ${c.since.slice(0, 4)}. Outstanding fees and the oldest overdue invoice should be flagged.`,
    answer: (t, c) => `• ${t(c.name)} has been a client since ${c.since.slice(0, 4)} and is part of ${c.group === "Independent" ? "no wider group" : t(c.group)}.
• Services this year: ${c.services.join(", ")}.
• Day-to-day contact is ${t(contact(c).name)} (${contact(c).role}).
• Outstanding fees should be reviewed against the oldest overdue invoice before new work is accepted.
• Suggested next step: a short call with ${t(contact(c).name)} to agree the collection plan and the remaining deliverables.`,
  },
];
