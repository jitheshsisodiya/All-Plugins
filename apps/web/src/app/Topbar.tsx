import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import * as D from "@radix-ui/react-dialog";
import { Bell, CalendarRange, Check, CheckCheck, ChevronDown, Clock, FilePlus2, FolderInput, Keyboard, ListPlus, Menu as MenuIcon, Plus, Search, Sparkles, Building2, X } from "lucide-react";
import { Avatar, Button, cn, Kbd, Menu, MenuCheckItem, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Skeleton, Tooltip } from "@firmos/ui";
import { useApprovals, useMarkAllRead, useNotifications } from "../data/api";
import { openCreate } from "./create";
import { can, roleLabels, roleUser, setPrefs, usePrefs } from "./prefs";
import { SidebarNav } from "./Sidebar";
import type { Role } from "../data/types";

const FYS = ["2026-27", "2025-26", "2024-25"];

function Notifications() {
  const { data, isLoading } = useNotifications();
  const markAll = useMarkAllRead();
  const unread = data?.filter((n) => !n.read).length ?? 0;
  return (
    <Popover>
      <Tooltip content="Notifications">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Notifications, ${unread} unread`} className="relative">
            <Bell className="size-[18px]" />
            {unread > 0 && <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">{unread}</span>}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[360px] max-w-[calc(100vw-1rem)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <span className="text-sm font-semibold">Notifications</span>
          <Button variant="link" size="sm" disabled={!unread} loading={markAll.isPending} onClick={() => markAll.mutate()}>Mark all as read</Button>
        </div>
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
          {isLoading && Array.from({ length: 3 }, (_, i) => <li key={i} className="space-y-2 px-4 py-3"><Skeleton className="h-3 w-40" /><Skeleton className="h-3 w-64" /></li>)}
          {data?.map((n) => (
            <li key={n.id} className={cn("flex gap-3 px-4 py-3", !n.read && "bg-brand-50/40")}>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand-600")} aria-hidden />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-slate-900">{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</p>
                <p className="text-[13px] text-slate-600">{n.body}</p>
                <p className="mt-0.5 text-xs text-slate-400">{n.at.slice(11)} · {n.at.slice(0, 10) === "2026-12-18" ? "Today" : "Yesterday"}</p>
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild><Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu"><MenuIcon className="size-5" /></Button></D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-slate-900/30 animate-fade-in" />
        <D.Content className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-white shadow-[var(--shadow-pop)] animate-fade-in">
          <D.Title className="flex h-14 items-center justify-between border-b border-slate-200 px-4 text-[15px] font-semibold">Firm OS
            <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close menu"><X className="size-4" /></Button></D.Close>
          </D.Title>
          <D.Description className="sr-only">Main navigation</D.Description>
          <SidebarNav collapsed={false} onNavigate={() => setOpen(false)} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Topbar() {
  const prefs = usePrefs();
  const navigate = useNavigate();
  const approvals = useApprovals();
  const pending = approvals.data?.length ?? 0;
  const user = roleUser[prefs.role];
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:px-4">
      <MobileMenu />
      <button type="button" onClick={() => setPrefs({ commandOpen: true })}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[13px] text-slate-500 hover:border-slate-300 hover:bg-white sm:max-w-md">
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Search clients, engagements, actions…</span>
        <span className="ml-auto hidden gap-0.5 sm:flex"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" className="hidden sm:inline-flex" aria-label={`Financial year ${prefs.fy}`}><CalendarRange className="size-4 text-slate-500" />FY {prefs.fy}<ChevronDown className="size-3.5 text-slate-400" /></Button>
          </MenuTrigger>
          <MenuContent>
            <MenuLabel>Financial year (filters every screen)</MenuLabel>
            {FYS.map((fy) => <MenuItem key={fy} icon={fy === prefs.fy ? <Check /> : <span className="size-4" />} onSelect={() => setPrefs({ fy })}>FY {fy}</MenuItem>)}
          </MenuContent>
        </Menu>

        {can.clientData(prefs.role) && (
          <Menu>
            <MenuTrigger asChild><Button variant="primary" icon={<Plus className="size-4" />} className="max-sm:w-8 max-sm:justify-center max-sm:px-0" aria-label="Create new"><span className="max-sm:hidden">New</span></Button></MenuTrigger>
            <MenuContent>
              <MenuItem icon={<ListPlus />} shortcut="C" onSelect={() => openCreate("task")}>Task</MenuItem>
              <MenuItem icon={<Clock />} onSelect={() => openCreate("time")}>Time entry</MenuItem>
              <MenuItem icon={<FolderInput />} onSelect={() => openCreate("request")}>Document request</MenuItem>
              {can.seeFees(prefs.role) && <MenuItem icon={<FilePlus2 />} onSelect={() => openCreate("engagement")}>Engagement</MenuItem>}
              {can.seeFees(prefs.role) && <MenuItem icon={<Building2 />} onSelect={() => openCreate("client")}>Client</MenuItem>}
            </MenuContent>
          </Menu>
        )}

        {can.approve(prefs.role) && (
          <Tooltip content="Approvals waiting for you">
            <Button variant="ghost" className="relative px-2" onClick={() => navigate({ to: "/approvals" })} aria-label={`${pending} approvals waiting`}>
              <CheckCheck className="size-[18px]" />
              <span className="num text-[13px] font-semibold text-slate-700">{pending}</span>
            </Button>
          </Tooltip>
        )}
        <Notifications />
        <Tooltip content={<span>AI assistant <span className="opacity-70">(Ctrl J)</span></span>}>
          <Button variant="ghost" size="icon" aria-label="Open AI assistant" onClick={() => setPrefs({ assistantOpen: !prefs.assistantOpen })} className={cn(prefs.assistantOpen && "bg-brand-50 text-brand-800")}>
            <Sparkles className="size-[18px]" />
          </Button>
        </Tooltip>

        <Menu>
          <MenuTrigger asChild>
            <button type="button" className="ml-1 flex items-center gap-2 rounded-md p-1 hover:bg-slate-100" aria-label="Account and settings">
              <Avatar name={user} size={28} />
              <span className="hidden text-left lg:block"><span className="block text-[13px] leading-4 font-medium text-slate-900">{user}</span><span className="block text-[11px] leading-4 text-slate-500">{roleLabels[prefs.role]}</span></span>
            </button>
          </MenuTrigger>
          <MenuContent className="w-64">
            <MenuLabel>View the prototype as</MenuLabel>
            {(Object.keys(roleLabels) as Role[]).map((r) => (
              <MenuItem key={r} icon={r === prefs.role ? <Check /> : <span className="size-4" />} onSelect={() => { setPrefs({ role: r }); navigate({ to: "/" }); }}>{roleLabels[r]}</MenuItem>
            ))}
            <MenuSeparator />
            <MenuLabel>Display</MenuLabel>
            <MenuCheckItem checked={prefs.numberStyle === "indian"} onCheckedChange={(v) => setPrefs({ numberStyle: v ? "indian" : "international" })}>Lakh and crore</MenuCheckItem>
            <MenuCheckItem checked={prefs.density === "compact"} onCheckedChange={(v) => setPrefs({ density: v ? "compact" : "comfortable" })}>Compact tables</MenuCheckItem>
            <MenuSeparator />
            <MenuLabel>Prototype controls</MenuLabel>
            <MenuCheckItem checked={prefs.slowNetwork} onCheckedChange={(v) => setPrefs({ slowNetwork: v })}>Slow network (see loading states)</MenuCheckItem>
            <MenuCheckItem checked={prefs.failRequests} onCheckedChange={(v) => setPrefs({ failRequests: v })}>Fail requests (see error states)</MenuCheckItem>
            <MenuSeparator />
            <MenuItem icon={<Keyboard />} shortcut="?" onSelect={() => window.dispatchEvent(new CustomEvent("firmos:shortcuts"))}>Keyboard shortcuts</MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <Link to="/design-system" className="sr-only">Design system</Link>
    </header>
  );
}
