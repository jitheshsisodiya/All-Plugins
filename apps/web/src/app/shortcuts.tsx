import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, Kbd } from "@firmos/ui";
import { getPrefs, setPrefs } from "./prefs";
import { openCreate } from "./create";

const OPEN_EVENT = "firmos:shortcuts";

export const shortcutList: { keys: string[]; label: string; group: string }[] = [
  { keys: ["Ctrl", "K"], label: "Search and run commands", group: "Anywhere" },
  { keys: ["Ctrl", "J"], label: "Open or close the AI assistant", group: "Anywhere" },
  { keys: ["["], label: "Collapse or expand the sidebar", group: "Anywhere" },
  { keys: ["?"], label: "Show this list", group: "Anywhere" },
  { keys: ["C"], label: "New task", group: "Create" },
  { keys: ["G", "H"], label: "Go to Home", group: "Go to" },
  { keys: ["G", "D"], label: "Go to Firm dashboard", group: "Go to" },
  { keys: ["G", "C"], label: "Go to Clients", group: "Go to" },
  { keys: ["G", "W"], label: "Go to Engagements", group: "Go to" },
  { keys: ["G", "S"], label: "Go to GST", group: "Go to" },
  { keys: ["G", "A"], label: "Go to Approvals", group: "Go to" },
  { keys: ["Enter"], label: "Open the focused table row", group: "Tables" },
  { keys: ["Esc"], label: "Close a dialog, drawer or menu", group: "Tables" },
];

const goTo: Record<string, string> = { h: "/", d: "/dashboard", c: "/clients", w: "/work", s: "/gst", a: "/approvals" };

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/** Global keyboard shortcuts. Single-letter keys are ignored while typing or while a dialog is open. */
export function useShortcuts() {
  const navigate = useNavigate();
  const pendingG = useRef<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "k") { e.preventDefault(); setPrefs({ commandOpen: !getPrefs().commandOpen }); return; }
      if (mod && k === "j") { e.preventDefault(); setPrefs({ assistantOpen: !getPrefs().assistantOpen }); return; }
      if (mod || e.altKey || isTyping(e.target) || document.querySelector("[role=dialog],[role=menu]")) return;
      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        if (goTo[k]) { e.preventDefault(); navigate({ to: goTo[k] }); }
        return;
      }
      if (k === "g") { pendingG.current = window.setTimeout(() => { pendingG.current = null; }, 1200); return; }
      if (e.key === "[") { setPrefs({ sidebarCollapsed: !getPrefs().sidebarCollapsed }); return; }
      if (e.key === "?") { window.dispatchEvent(new CustomEvent(OPEN_EVENT)); return; }
      if (k === "c" && getPrefs().role !== "admin") { e.preventDefault(); openCreate("task"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  const groups = [...new Set(shortcutList.map((s) => s.group))];
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts" description="On a Mac, use ⌘ in place of Ctrl.">
      <div className="grid gap-5 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g}>
            <h3 className="mb-2 text-xs font-semibold text-slate-500">{g}</h3>
            <ul className="space-y-1.5">
              {shortcutList.filter((s) => s.group === g).map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-3 text-[13px] text-slate-700">
                  {s.label}
                  <span className="flex shrink-0 gap-1">{s.keys.map((k, i) => <Kbd key={i}>{k}</Kbd>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
