import { Outlet, useRouterState } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { CommandPalette } from "./CommandPalette";
import { AssistantPanel } from "./Assistant";
import { CreateDialogs } from "./CreateDialogs";
import { ShortcutsDialog, useShortcuts } from "./shortcuts";
import { MobileNav } from "./MobileNav";
import { usePrefs } from "./prefs";

function PrototypeBar() {
  const { slowNetwork, failRequests } = usePrefs();
  const live = useRouterState({ select: (s) => s.location.pathname.startsWith("/integrations/zoho-books") || (s.location.pathname.startsWith("/clients/") && (s.location.search as { tab?: string }).tab === "zoho") });
  return (
    <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1 text-xs text-amber-900">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate"><strong className="font-semibold">Prototype.</strong> {live
        ? "The Zoho Books parts of this page are real: they call the platform server whose address you give, and show what it reads from Zoho Books. Everything else is sample data."
        : "Every client, person and number here is fictitious sample data, held in your browser only. Nothing is sent anywhere."}</span>
      {(slowNetwork || failRequests) && <span className="ml-auto shrink-0 rounded bg-amber-200/70 px-1.5 font-medium">{[slowNetwork && "Slow network", failRequests && "Failing requests"].filter(Boolean).join(" · ")} on</span>}
    </div>
  );
}

export function Shell() {
  const { assistantOpen } = usePrefs();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useShortcuts();
  return (
    <div className="flex min-h-dvh bg-slate-50">
      <a href="#main" className="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30">
          <PrototypeBar />
          <Topbar />
        </div>
        {/* key: each page mounts fresh, so its own loading state shows on navigation */}
        <main id="main" key={pathname} className="@container min-w-0 flex-1 pb-20 md:pb-8 animate-fade-in">
          <Outlet />
        </main>
      </div>
      {assistantOpen && <AssistantPanel />}
      <CommandPalette />
      <CreateDialogs />
      <ShortcutsDialog />
      <MobileNav />
    </div>
  );
}
