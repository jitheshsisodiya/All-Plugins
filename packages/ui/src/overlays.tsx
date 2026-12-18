import { useState, type ReactNode } from "react";
import * as D from "@radix-ui/react-dialog";
import * as M from "@radix-ui/react-dropdown-menu";
import * as P from "@radix-ui/react-popover";
import * as T from "@radix-ui/react-tooltip";
import * as Tb from "@radix-ui/react-tabs";
import { X } from "lucide-react";
import { Button, cn } from "./primitives";
import { Input } from "./forms";

/* ---------- Dialog ---------- */
export function Dialog({ open, onOpenChange, title, description, children, footer, size = "md" }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg";
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-[1px] animate-fade-in" />
        <D.Content
          className={cn(
            "fixed top-[12vh] left-1/2 z-50 flex max-h-[80vh] w-[calc(100vw-2rem)] -translate-x-1/2 flex-col rounded-xl border border-slate-200 bg-white shadow-[var(--shadow-pop)] animate-pop-in focus:outline-none",
            { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" }[size],
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <div>
              <D.Title className="text-base font-semibold text-slate-900">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-[13px] text-slate-500">{description}</D.Description> : <D.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</D.Description>}
            </div>
            <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X className="size-4" /></Button></D.Close>
          </div>
          {children && <div className="overflow-y-auto px-5 py-4">{children}</div>}
          {footer && <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/**
 * Confirmation for consequential actions. With `typeToConfirm`, the user must type the given text
 * (used for irreversible or regulated actions such as sign-off).
 */
export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel, tone = "primary", typeToConfirm, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; body: ReactNode; confirmLabel: string; tone?: "primary" | "danger"; typeToConfirm?: string; onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ok = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase();
  const close = (o: boolean) => { if (!o) setTyped(""); onOpenChange(o); };
  return (
    <Dialog open={open} onOpenChange={close} title={title} size="sm"
      footer={<>
        <Button onClick={() => close(false)}>Cancel</Button>
        <Button variant={tone === "danger" ? "danger" : "primary"} disabled={!ok} onClick={() => { onConfirm(); close(false); }}>{confirmLabel}</Button>
      </>}
    >
      <div className="space-y-3 text-sm text-slate-700">
        {body}
        {typeToConfirm && (
          <label className="block">
            <span className="mb-1 block text-[13px] text-slate-600">Type <strong className="font-semibold text-slate-900">{typeToConfirm}</strong> to confirm</span>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus aria-label={`Type ${typeToConfirm} to confirm`} />
          </label>
        )}
      </div>
    </Dialog>
  );
}

/** Slide-over panel from the right, used for record details without leaving the list. */
export function Drawer({ open, onOpenChange, title, subtitle, children, footer, width = 520 }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-slate-900/20 animate-fade-in" />
        <D.Content style={{ maxWidth: width }} className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white shadow-[var(--shadow-pop)] animate-slide-in focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <div className="min-w-0">
              <D.Title className="truncate text-base font-semibold text-slate-900">{title}</D.Title>
              <D.Description className={subtitle ? "mt-0.5 text-[13px] text-slate-500" : "sr-only"}>{subtitle ?? "Details"}</D.Description>
            </div>
            <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X className="size-4" /></Button></D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/* ---------- Menu ---------- */
export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export function MenuContent({ children, align = "end", className }: { children: ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <M.Portal>
      <M.Content align={align} sideOffset={6} className={cn("z-50 min-w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-[var(--shadow-pop)] animate-pop-in", className)}>
        {children}
      </M.Content>
    </M.Portal>
  );
}
export function MenuItem({ children, icon, shortcut, onSelect, danger, disabled }: { children: ReactNode; icon?: ReactNode; shortcut?: string; onSelect?: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <M.Item disabled={disabled} onSelect={onSelect} className={cn("flex h-8 cursor-default items-center gap-2 rounded-md px-2 text-[13px] outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-slate-100", danger ? "text-red-700" : "text-slate-700")}>
      {icon && <span className="text-slate-500 [&>svg]:size-4">{icon}</span>}
      <span className="flex-1">{children}</span>
      {shortcut && <span className="text-[11px] text-slate-400">{shortcut}</span>}
    </M.Item>
  );
}
export function MenuCheckItem({ children, checked, onCheckedChange }: { children: ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void }) {
  return (
    <M.CheckboxItem checked={checked} onCheckedChange={onCheckedChange} onSelect={(e) => e.preventDefault()} className="flex h-8 cursor-default items-center gap-2 rounded-md px-2 text-[13px] text-slate-700 outline-none select-none data-[highlighted]:bg-slate-100">
      <span className={cn("flex size-4 items-center justify-center rounded border", checked ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300")}>
        {checked && <svg viewBox="0 0 12 12" className="size-3" aria-hidden><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      {children}
    </M.CheckboxItem>
  );
}
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2 pt-2 pb-1 text-[11px] font-semibold text-slate-500">{children}</M.Label>;
export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-slate-100" />;

/* ---------- Popover ---------- */
export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export function PopoverContent({ children, className, align = "end" }: { children: ReactNode; className?: string; align?: "start" | "end" | "center" }) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={8} className={cn("z-50 rounded-xl border border-slate-200 bg-white shadow-[var(--shadow-pop)] animate-pop-in focus:outline-none", className)}>
        {children}
      </P.Content>
    </P.Portal>
  );
}

/* ---------- Tooltip ---------- */
export const TooltipProvider = T.Provider;
export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <T.Root delayDuration={300}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-50 max-w-xs rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow-lg animate-fade-in">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

/* ---------- Tabs (state can be controlled from the URL) ---------- */
type TabDef = { value: string; label: ReactNode; count?: number };
/** Root and list separately, so the list can sit in a page header and the panels in the page body. */
export const TabsRoot = ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) =>
  <Tb.Root value={value} onValueChange={onValueChange}>{children}</Tb.Root>;
export function TabList({ tabs, className }: { tabs: TabDef[]; className?: string }) {
  return (
    <Tb.List className={cn("flex gap-1 overflow-x-auto border-b border-slate-200", className)} aria-label="Sections">
      {tabs.map((t) => (
        <Tb.Trigger key={t.value} value={t.value} className="relative -mb-px flex h-9 shrink-0 items-center gap-1.5 border-b-2 border-transparent px-2.5 text-[13px] font-medium text-slate-600 hover:text-slate-900 data-[state=active]:border-brand-700 data-[state=active]:text-slate-900">
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600">{t.count}</span>}
        </Tb.Trigger>
      ))}
    </Tb.List>
  );
}
export function Tabs({ value, onValueChange, tabs, children }: { value: string; onValueChange: (v: string) => void; tabs: TabDef[]; children: ReactNode }) {
  return <TabsRoot value={value} onValueChange={onValueChange}><TabList tabs={tabs} />{children}</TabsRoot>;
}
export const TabPanel = ({ value, children, className }: { value: string; children: ReactNode; className?: string }) => (
  <Tb.Content value={value} className={cn("pt-4 focus:outline-none", className)}>{children}</Tb.Content>
);
