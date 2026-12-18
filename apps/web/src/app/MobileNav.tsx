import { Link, useRouterState } from "@tanstack/react-router";
import { Briefcase, CheckCheck, Home, Search, Sparkles } from "lucide-react";
import { cn } from "@firmos/ui";
import { can, setPrefs, usePrefs } from "./prefs";

/** Bottom navigation below the md breakpoint. The full menu is in the top bar's menu button. */
export function MobileNav() {
  const { role } = usePrefs();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const item = "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium";
  const links = [
    { to: "/", label: "Home", icon: Home, show: true },
    { to: "/work", label: "Work", icon: Briefcase, show: can.clientData(role) },
    { to: "/approvals", label: "Approvals", icon: CheckCheck, show: role === "partner" || role === "manager" },
  ].filter((l) => l.show);
  return (
    <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden">
      {links.map((l) => {
        const active = l.to === "/" ? path === "/" : path.startsWith(l.to);
        return (
          <Link key={l.to} to={l.to} aria-current={active ? "page" : undefined} className={cn(item, active ? "text-brand-700" : "text-slate-500")}>
            <l.icon className="size-5" aria-hidden />{l.label}
          </Link>
        );
      })}
      <button type="button" className={cn(item, "text-slate-500")} onClick={() => setPrefs({ commandOpen: true })}><Search className="size-5" aria-hidden />Search</button>
      <button type="button" className={cn(item, "text-slate-500")} onClick={() => setPrefs({ assistantOpen: true })}><Sparkles className="size-5" aria-hidden />Assistant</button>
    </nav>
  );
}
