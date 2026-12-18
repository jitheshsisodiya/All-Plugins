// Which "create" dialog is open. Any screen, the + New menu, the command palette or a shortcut can open one.
import { useSyncExternalStore } from "react";

export type CreateKind = "task" | "time" | "engagement" | "client" | "request";
interface CreateState { kind: CreateKind | null; clientId?: string }

let state: CreateState = { kind: null };
const listeners = new Set<() => void>();
export function openCreate(kind: CreateKind | null, clientId?: string) {
  state = { kind, clientId };
  listeners.forEach((l) => l());
}
export const useCreate = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
