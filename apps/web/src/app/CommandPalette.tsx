import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import * as D from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Briefcase, Building2, Clock, FolderInput, Keyboard, ListPlus, Search, Sparkles, UserCog } from "lucide-react";
import { Kbd } from "@firmos/ui";
import { useClients, useEngagements } from "../data/api";
import { openCreate } from "./create";
import { visibleNav } from "./nav";
import { can, roleLabels, setPrefs, usePrefs } from "./prefs";
import type { Role } from "../data/types";

function Item({ children, icon, hint, value, onSelect }: { children: ReactNode; icon: ReactNode; hint?: string; value: string; onSelect: () => void }) {
  return (
    <Command.Item value={value} onSelect={onSelect}
      className="flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 text-[13px] text-slate-700 data-[selected=true]:bg-brand-50 data-[selected=true]:text-brand-900 [&_svg]:size-4 [&_svg]:text-slate-400">
      {icon}<span className="flex-1 truncate">{children}</span>{hint && <span className="text-xs text-slate-400">{hint}</span>}
    </Command.Item>
  );
}
const groupCls = "px-1 py-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-slate-500";

export function CommandPalette() {
  const { commandOpen, role } = usePrefs();
  const navigate = useNavigate();
  const clientData = can.clientData(role);
  const clients = useClients();
  const engagements = useEngagements();
  const close = () => setPrefs({ commandOpen: false });
  const run = (fn: () => void) => () => { close(); fn(); };
  const clientName = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? "";

  return (
    <D.Root open={commandOpen} onOpenChange={(o) => setPrefs({ commandOpen: o })}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-slate-900/30 animate-fade-in" />
        <D.Content className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[var(--shadow-pop)] animate-pop-in">
          <D.Title className="sr-only">Search and commands</D.Title>
          <D.Description className="sr-only">Type to find pages, clients, engagements and actions. Use the arrow keys and Enter.</D.Description>
          <Command loop label="Search and commands">
            <div className="flex items-center gap-2 border-b border-slate-100 px-3">
              <Search className="size-4 text-slate-400" aria-hidden />
              <Command.Input autoFocus placeholder="Search clients, engagements, pages or actions…" className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto pb-1">
              <Command.Empty className="px-4 py-8 text-center text-[13px] text-slate-500">No matches. Try a client name, PAN or page.</Command.Empty>
              {clientData && (
                <Command.Group heading="Actions" className={groupCls}>
                  <Item value="new task create" icon={<ListPlus />} hint="C" onSelect={run(() => openCreate("task"))}>New task</Item>
                  <Item value="log time timesheet" icon={<Clock />} onSelect={run(() => openCreate("time"))}>Log time</Item>
                  <Item value="request documents client portal" icon={<FolderInput />} onSelect={run(() => openCreate("request"))}>Request documents from a client</Item>
                  {can.seeFees(role) && <Item value="new engagement" icon={<Briefcase />} onSelect={run(() => openCreate("engagement"))}>New engagement</Item>}
                  {can.seeFees(role) && <Item value="new client onboarding" icon={<Building2 />} onSelect={run(() => openCreate("client"))}>New client</Item>}
                  <Item value="ai assistant ask" icon={<Sparkles />} hint="Ctrl J" onSelect={run(() => setPrefs({ assistantOpen: true }))}>Ask the AI assistant</Item>
                </Command.Group>
              )}
              <Command.Group heading="Go to" className={groupCls}>
                {visibleNav(role).flatMap((g) => g.items).map((i) => (
                  <Item key={i.label} value={`page ${i.label}`} icon={<i.icon />} onSelect={run(() => navigate({ to: i.to, params: i.params }))}>{i.label}</Item>
                ))}
              </Command.Group>
              {clientData && clients.data && (
                <Command.Group heading="Clients" className={groupCls}>
                  {clients.data.map((c) => (
                    <Item key={c.id} value={`client ${c.name} ${c.group} ${c.city} ${c.registrations.map((r) => r.value).join(" ")}`} icon={<Building2 />} hint={c.city}
                      onSelect={run(() => navigate({ to: "/clients/$clientId", params: { clientId: c.id } }))}>{c.name}</Item>
                  ))}
                </Command.Group>
              )}
              {clientData && engagements.data && (
                <Command.Group heading="Engagements" className={groupCls}>
                  {engagements.data.map((e) => (
                    <Item key={e.id} value={`engagement ${e.name} ${clientName(e.clientId)} ${e.fy}`} icon={<Briefcase />} hint={`FY ${e.fy}`}
                      onSelect={run(() => e.department === "Audit"
                        ? navigate({ to: "/engagements/$engagementId", params: { engagementId: e.id } })
                        : navigate({ to: "/clients/$clientId", params: { clientId: e.clientId }, search: { tab: "engagements" } }))}>
                      {e.name} · {clientName(e.clientId)}
                    </Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Prototype" className={groupCls}>
                {(Object.keys(roleLabels) as Role[]).filter((r) => r !== role).map((r) => (
                  <Item key={r} value={`switch role view as ${roleLabels[r]}`} icon={<UserCog />} onSelect={run(() => { setPrefs({ role: r }); navigate({ to: "/" }); })}>View as {roleLabels[r]}</Item>
                ))}
                <Item value="keyboard shortcuts help" icon={<Keyboard />} hint="?" onSelect={run(() => window.dispatchEvent(new CustomEvent("firmos:shortcuts")))}>Keyboard shortcuts</Item>
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
