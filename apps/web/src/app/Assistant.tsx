import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Ban, Check, ChevronDown, Copy, Lock, RotateCcw, Send, ShieldCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { Badge, Button, cn, Code, EmptyState, Field, Select, Skeleton, Textarea, toast } from "@firmos/ui";
import { mask, reidentify, splitStreamChunk, type MaskResult, type Segment } from "../lib/masking";
import { useAcceptAiDraft, useClients, useEngagements } from "../data/api";
import type { Client } from "../data/types";
import { dictionaryFor, scenarios } from "./assistantScenarios";
import { can, roleUser, setPrefs, usePrefs } from "./prefs";

type Phase = "compose" | "review" | "streaming" | "done";

/** Highlight «TOKENS» in masked text so the reader sees exactly what replaced what. */
function MaskedText({ text }: { text: string }) {
  const parts = text.split(/(«[A-Z]+_\d{3}»)/g);
  return (
    <p className="font-mono text-[12px] leading-5 whitespace-pre-wrap text-slate-700">
      {parts.map((p, i) => /^«[A-Z]+_\d{3}»$/.test(p) ? <mark key={i} className="rounded bg-violet-100 px-0.5 text-violet-800">{p}</mark> : p)}
    </p>
  );
}
function RestoredText({ segments, streaming }: { segments: Segment[]; streaming?: boolean }) {
  return (
    <p className="text-[13px] leading-6 whitespace-pre-wrap text-slate-800">
      {segments.map((s, i) => s.restored ? <mark key={i} className="rounded bg-emerald-100 px-0.5 text-emerald-900" title="Restored from the token vault">{s.text}</mark>
        : s.unknown ? <mark key={i} className="rounded bg-amber-100 px-0.5 text-amber-900" title="Not a token from this request: left as-is for review">{s.text}</mark> : s.text)}
      {streaming && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-slate-400 align-text-bottom" aria-hidden />}
    </p>
  );
}

function useContextClientId() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const engagements = useEngagements();
  const client = /^\/clients\/([^/]+)/.exec(path)?.[1];
  const eng = /^\/engagements\/([^/]+)/.exec(path)?.[1];
  return client ?? engagements.data?.find((e) => e.id === eng)?.clientId;
}

function Step({ n, title, children, tone = "neutral" }: { n: number; title: string; children: ReactNode; tone?: "neutral" | "ok" | "warn" }) {
  return (
    <section className="relative pl-7">
      <span className={cn("absolute top-0 left-0 flex size-5 items-center justify-center rounded-full text-[11px] font-semibold",
        tone === "ok" ? "bg-emerald-100 text-emerald-800" : tone === "warn" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600")}>{n}</span>
      <h3 className="mb-2 text-[13px] font-semibold text-slate-900">{title}</h3>
      {children}
    </section>
  );
}

export function AssistantPanel() {
  const { role } = usePrefs();
  const clients = useClients();
  const routeClientId = useContextClientId();
  const [clientId, setClientId] = useState<string | undefined>();
  const [scenarioId, setScenarioId] = useState(scenarios[0]!.id);
  const [prompt, setPrompt] = useState("");
  const [phase, setPhase] = useState<Phase>("compose");
  const [masked, setMasked] = useState<MaskResult | null>(null);
  const [raw, setRaw] = useState("");
  const [shown, setShown] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [traceId, setTraceId] = useState("");
  const accept = useAcceptAiDraft();
  const timer = useRef<number | null>(null);

  const activeId = clientId ?? routeClientId ?? "sharma-textiles-pvt-ltd";
  const client: Client | undefined = clients.data?.find((c) => c.id === activeId);
  const scenario = scenarios.find((s) => s.id === scenarioId)!;

  // Reset the draft when the client or the task changes.
  useEffect(() => { if (client) { setPrompt(scenario.prompt(client)); setPhase("compose"); setMasked(null); } }, [client?.id, scenarioId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  const restored = useMemo(() => (masked ? reidentify(shown, masked.map) : null), [shown, masked]);
  const close = () => setPrefs({ assistantOpen: false });

  const prepare = () => {
    if (!client) return;
    setMasked(mask(prompt, dictionaryFor(client)));
    setPhase("review");
  };

  const send = () => {
    if (!masked || !client) return;
    const reverse = new Map([...masked.map].map(([tok, val]) => [val.toLowerCase(), tok]));
    const answer = scenario.answer((v) => reverse.get(v.toLowerCase()) ?? v, client);
    setRaw(answer); setShown(""); setPhase("streaming");
    setTraceId(`AI-${Date.now().toString(36).toUpperCase().slice(-6)}`);
    // Simulated stream: chunks arrive at arbitrary boundaries; partial tokens are held back until complete.
    let pos = 0, hold = "";
    timer.current = window.setInterval(() => {
      const chunk = answer.slice(pos, pos + 7);
      pos += 7;
      const out = splitStreamChunk(hold + chunk);
      hold = out.hold;
      setShown((s) => s + out.emit);
      if (pos >= answer.length) {
        setShown((s) => s + hold);
        window.clearInterval(timer.current!); timer.current = null;
        setPhase("done");
      }
    }, 18);
  };

  const reset = () => { if (timer.current) window.clearInterval(timer.current); setPhase("compose"); setMasked(null); setShown(""); };

  const copy = async () => {
    try { await navigator.clipboard.writeText(restored?.text ?? ""); toast.success("Draft copied. It still needs your review before it is sent."); }
    catch { toast.error("This browser blocked clipboard access. Select the text and copy it instead."); }
  };

  const body = () => {
    if (!can.clientData(role)) return <EmptyState icon={<Lock className="size-5" />} title="No client data for this role" body="Super administrators manage the platform but have no default access to client data, so the assistant has nothing to work on." />;
    if (clients.isLoading) return <div className="space-y-3 p-4"><Skeleton className="h-8 w-full" /><Skeleton className="h-28 w-full" /></div>;
    if (clients.isError || !client) return <EmptyState title="Clients could not be loaded" body="Turn off 'Fail requests' in the profile menu and open the assistant again." />;

    const policyBlocked = client.aiPolicy === "prohibited";
    return (
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Client">{(p) => (
            <Select {...p} value={client.id} onChange={(e) => setClientId(e.target.value)}>
              {clients.data!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}</Field>
          <Field label="Task">{(p) => (
            <Select {...p} value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
              {scenarios.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          )}</Field>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          AI policy for this client:
          {client.aiPolicy === "masked" && <Badge tone="success" dot>External model, masked</Badge>}
          {client.aiPolicy === "internal" && <Badge tone="info" dot>Firm's private model only</Badge>}
          {client.aiPolicy === "prohibited" && <Badge tone="danger" dot>AI not permitted</Badge>}
        </div>

        {policyBlocked ? (
          <div role="alert" className="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-900">
            <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div><p className="font-semibold">AI is switched off for {client.name}.</p><p className="mt-0.5">The engagement terms do not permit AI processing of this client's information, so the gateway refuses every request before anything is masked or sent. A partner can change the policy on the client's profile.</p></div>
          </div>
        ) : (
          <>
            <Step n={1} title="Your request (with real names, as you would write it)">
              <Textarea value={prompt} onChange={(e) => { setPrompt(e.target.value); if (phase !== "compose") reset(); }} rows={6} aria-label="Request to the assistant" className="text-[13px]" />
              {phase === "compose" && <Button variant="primary" className="mt-2" icon={<ShieldCheck className="size-4" />} onClick={prepare} disabled={!prompt.trim()}>Mask and review</Button>}
            </Step>

            {masked && (
              <Step n={2} title="What would leave the firm" tone={masked.leaks.length ? "warn" : "ok"}>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><MaskedText text={masked.masked} /></div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Object.entries(masked.report).map(([type, n]) => <Badge key={type} tone="violet">{n} × {type}</Badge>)}
                  {Object.keys(masked.report).length === 0 && <span className="text-xs text-slate-500">Nothing identifying was found.</span>}
                </div>
                {masked.leaks.length > 0 ? (
                  <p role="alert" className="mt-2 flex gap-2 text-[13px] text-amber-900"><TriangleAlert className="mt-0.5 size-4 shrink-0" />Still looks identifying: {masked.leaks.map((l) => <Code key={l}>{l}</Code>)}. The gateway blocks the request until this is fixed.</p>
                ) : (
                  <p className="mt-2 flex gap-2 text-[13px] text-emerald-800"><Check className="mt-0.5 size-4 shrink-0" />Leak scan passed. Metadata (file names, author, user and client ids) is stripped before this point. The token map stays in the firm, encrypted, for 24 hours.</p>
                )}
                <p className="mt-1.5 text-xs text-slate-500">This browser demo runs the dictionary and pattern layers. Production adds name recognition (NER) for people and companies the platform does not know yet.</p>
                {phase === "review" && (
                  <div className="mt-3 flex gap-2">
                    <Button variant="primary" icon={<Send className="size-4" />} onClick={send} disabled={masked.leaks.length > 0}>
                      {client.aiPolicy === "internal" ? "Send to private model (simulated)" : "Send (simulated)"}
                    </Button>
                    <Button onClick={reset}>Edit request</Button>
                  </div>
                )}
              </Step>
            )}

            {(phase === "streaming" || phase === "done") && restored && (
              <Step n={3} title="Answer, with real names put back automatically" tone="ok">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Badge tone="warning" dot>AI draft · needs your review</Badge>
                    <span className="text-xs text-slate-500">Simulated answer · trace <Code>{traceId}</Code></span>
                  </div>
                  <RestoredText segments={restored.segments} streaming={phase === "streaming"} />
                </div>
                {phase === "done" && (
                  <>
                    <p className="mt-2 text-xs text-slate-600">
                      <mark className="rounded bg-emerald-100 px-0.5 text-emerald-900">{restored.restored} values restored</mark>
                      {restored.unknown.length > 0 && <> · <mark className="rounded bg-amber-100 px-0.5 text-amber-900">{restored.unknown.length} unknown token left as written</mark> (the model invented it; check before use)</>}
                    </p>
                    <button type="button" onClick={() => setShowRaw(!showRaw)} className="mt-2 flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900" aria-expanded={showRaw}>
                      <ChevronDown className={cn("size-3.5 transition-transform", showRaw && "rotate-180")} />What the model actually returned
                    </button>
                    {showRaw && <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3"><MaskedText text={raw} /></div>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button variant="primary" icon={<Check className="size-4" />} loading={accept.isPending}
                        onClick={() => accept.mutate({ clientId: client.id, traceId, task: scenario.label.toLowerCase(), reviewer: roleUser[role] }, {
                          onSuccess: () => { toast.success("Reviewed draft saved to the client's activity, with its trace id."); reset(); },
                          onError: (e) => toast.error(`Not saved. Nothing was changed. Reference ${e.message}`),
                        })}>I've reviewed it – save to activity</Button>
                      <Button icon={<Copy className="size-4" />} onClick={copy}>Copy</Button>
                      <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={reset}>Start again</Button>
                    </div>
                  </>
                )}
              </Step>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <aside aria-label="AI assistant" className="fixed inset-0 z-40 flex flex-col bg-white animate-slide-in lg:sticky lg:top-0 lg:z-20 lg:h-dvh lg:w-[440px] lg:shrink-0 lg:border-l lg:border-slate-200">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-4">
        <span className="flex size-7 items-center justify-center rounded-md bg-violet-100 text-violet-700"><Sparkles className="size-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900">AI assistant</h2>
          <p className="truncate text-xs text-slate-500">Masks client data before it leaves, restores it after</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close assistant" onClick={close}><X className="size-4" /></Button>
      </div>
      <div className="flex-1 overflow-y-auto">{body()}</div>
    </aside>
  );
}
