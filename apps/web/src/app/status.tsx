import { Badge, type Tone } from "@firmos/ui";
import type { Client, ConnectorStatus, EngagementStage, ReturnStatus, WpStatus } from "../data/types";

// One mapping from status to tone, used on every screen, so a colour always means the same thing.
const stageTone: Record<EngagementStage, Tone> = { Acceptance: "neutral", Planning: "info", Fieldwork: "brand", Review: "violet", Completion: "warning", Reporting: "warning", Archived: "success" };
const wpTone: Record<WpStatus, Tone> = { "Not started": "neutral", "In progress": "info", "Ready for review": "warning", Reviewed: "success" };
const returnTone: Record<ReturnStatus, Tone> = { "Not started": "neutral", "Data awaited": "danger", "In progress": "info", Review: "violet", "Client approval": "warning", Filed: "success" };
const connectorTone: Record<ConnectorStatus, Tone> = { "Not built": "neutral", "In development": "warning", "Sandbox-tested": "info", Live: "success" };
const healthTone: Record<Client["health"], Tone> = { good: "success", watch: "warning", risk: "danger" };
const healthLabel: Record<Client["health"], string> = { good: "Good", watch: "Watch", risk: "At risk" };

export const StageBadge = ({ stage }: { stage: EngagementStage }) => <Badge tone={stageTone[stage]} dot>{stage}</Badge>;
export const WpBadge = ({ status }: { status: WpStatus }) => <Badge tone={wpTone[status]} dot>{status}</Badge>;
export const ReturnBadge = ({ status }: { status: ReturnStatus }) => <Badge tone={returnTone[status]} dot>{status}</Badge>;
export const ConnectorBadge = ({ status }: { status: ConnectorStatus }) => <Badge tone={connectorTone[status]} dot>{status}</Badge>;
export const HealthBadge = ({ health }: { health: Client["health"] }) => <Badge tone={healthTone[health]} dot>{healthLabel[health]}</Badge>;
export const AiPolicyBadge = ({ policy }: { policy: Client["aiPolicy"] }) =>
  policy === "masked" ? <Badge tone="neutral">AI: masked</Badge> : policy === "internal" ? <Badge tone="info">AI: private model</Badge> : <Badge tone="danger">AI: off</Badge>;

export const stages: EngagementStage[] = ["Acceptance", "Planning", "Fieldwork", "Review", "Completion", "Reporting", "Archived"];
export const returnStatuses: ReturnStatus[] = ["Not started", "Data awaited", "In progress", "Review", "Client approval", "Filed"];
