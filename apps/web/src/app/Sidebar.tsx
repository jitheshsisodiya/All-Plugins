import { Link, useRouterState } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn, Kbd, Tooltip } from "@firmos/ui";
import { setPrefs, usePrefs } from "./prefs";
import { visibleNav, type NavItem } from "./nav";

function isActive(item: NavItem, path: string) {
  if (item.to === "/") return path === "/";
  const target = item.params ? Object.entries(item.params).reduce((s, [k, v]) => s.replace(`$${k}`, v), item.to) : item.to;
  return path === target || path.startsWith(`${target}/`) || (item.to === "/engagements/$engagementId" && path.startsWith("/engagements/"));
}

export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { role } = usePrefs();
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-2">
      {visibleNav(role).map((g, gi) => (
        <div key={gi} className={cn(gi > 0 && "mt-4")}>
          {g.label && !collapsed && <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-400">{g.label}</p>}
          {g.label && collapsed && <div className="mx-2 mb-2 h-px bg-slate-200" />}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(item, path);
              const link = (
                <Link to={item.to} params={item.params} onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors",
                    active ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900", collapsed && "justify-center px-0")}>
                  <item.icon className={cn("size-4 shrink-0", active ? "text-brand-700" : "text-slate-400")} aria-hidden />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                  {collapsed && <span className="sr-only">{item.label}</span>}
                </Link>
              );
              return <li key={item.label}>{collapsed ? <Tooltip content={item.label} side="right">{link}</Tooltip> : link}</li>;
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const { sidebarCollapsed: collapsed } = usePrefs();
  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 md:flex", collapsed ? "w-14" : "w-60")}>
      <div className={cn("flex h-14 items-center gap-2 border-b border-slate-200 px-3", collapsed && "justify-center px-0")}>
        <span className="flex size-7 items-center justify-center rounded-md bg-brand-700 text-[13px] font-bold text-white" aria-hidden>F</span>
        {!collapsed && <span className="text-[15px] font-semibold tracking-tight text-slate-900">Firm OS</span>}
      </div>
      <SidebarNav collapsed={collapsed} />
      <div className={cn("border-t border-slate-200 p-2", collapsed && "flex justify-center")}>
        <button type="button" onClick={() => setPrefs({ sidebarCollapsed: !collapsed })}
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeftOpen className="mx-auto size-4" /> : <><PanelLeftClose className="size-4" /><span className="flex-1 text-left">Collapse</span><Kbd>[</Kbd></>}
        </button>
      </div>
    </aside>
  );
}
