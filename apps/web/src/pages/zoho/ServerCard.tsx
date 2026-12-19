import { useState, type FormEvent } from "react";
import { CircleCheck, Server, Unplug } from "lucide-react";
import { Badge, Button, Card, CardHeader, Code, Field, Input } from "@firmos/ui";
import { normaliseServerAddress, type PlatformError } from "../../lib/platformApi";
import { setPrefs } from "../../app/prefs";

interface Health { isFetching: boolean; isSuccess: boolean; isError: boolean; error: PlatformError | Error | null; refetch: () => void }

/** Where the platform server is, and whether this browser can reach it. */
export function ServerCard({ saved, health }: { saved: string; health: Health }) {
  const [text, setText] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const base = normaliseServerAddress(saved);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = normaliseServerAddress(text);
    if (!next) {
      setError("Use http://localhost:8000 for a server on this computer, or an https:// address.");
      return;
    }
    setError(null);
    setText(next);
    if (next === base) health.refetch();
    else setPrefs({ serverUrl: next });
  };

  const state = !base ? null
    : health.isFetching ? <Badge tone="neutral">Checking…</Badge>
    : health.isSuccess ? <Badge tone="success" dot>Reachable</Badge>
    : health.isError ? <Badge tone="danger" dot>Not reachable</Badge>
    : null;

  return (
    <Card>
      <CardHeader title="Platform server" description="This site reaches Zoho only through the firm's platform server, which holds the Zoho sign-in. The server is not hosted yet, so for now it runs on a developer's own computer." actions={state} />
      <form onSubmit={submit} className="flex flex-col gap-3 px-4 pb-4 sm:flex-row sm:items-end">
        <Field label="Server address" error={error ?? undefined} className="flex-1 sm:max-w-md">
          {(a) => <Input {...a} icon={<Server />} value={text} onChange={(e) => setText(e.target.value)} placeholder="http://localhost:8000" spellCheck={false} autoComplete="off" />}
        </Field>
        <div className="flex gap-2">
          <Button type="submit" variant={base ? "secondary" : "primary"} disabled={health.isFetching}>{base ? "Check again" : "Check server"}</Button>
          {base && <Button type="button" icon={<Unplug className="size-3.5" />} onClick={() => { setText(""); setPrefs({ serverUrl: "" }); }}>Forget</Button>}
        </div>
      </form>
      {base && health.isError && (
        <div className="border-t border-slate-100 px-4 py-3 text-[13px] text-slate-700">
          <p className="font-medium text-slate-900">{health.error?.message}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Start the server on this computer: <Code>uvicorn firmos_api.app:app --host 127.0.0.1 --port 8000</Code> in <Code>apps/api</Code>.</li>
            <li>In the server's <Code>.env</Code>, set <Code>FIRMOS_WEB_ORIGIN={window.location.origin}</Code> so it accepts calls from this site, then restart it.</li>
            <li>If the browser asks whether this site may reach devices on your local network, allow it.</li>
          </ul>
        </div>
      )}
      {!base && (
        <p className="flex items-start gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <CircleCheck className="mt-0.5 size-3.5 shrink-0" />The address is kept in this browser only. Setting up the server is described in apps/api/README.md in the repository.
        </p>
      )}
    </Card>
  );
}
