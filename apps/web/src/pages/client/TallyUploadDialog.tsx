import { useRef, useState, type DragEvent } from "react";
import { CircleCheck, FileUp, Loader2, TriangleAlert } from "lucide-react";
import { Button, Code, Dialog, Field, formatDate, Input, toast } from "@firmos/ui";
import { useAddTallyImport, useTallyImports } from "../../data/api";
import { TODAY } from "../../data/sample";
import { SAMPLE_EXPORT_NAME, sampleExportBytes } from "../../data/tallySample";
import { formatDrCr, importErrorText, MAX_EXPORT_BYTES, readTrialBalance, sha256Hex, TallyImportError, type ParsedTrialBalance } from "../../lib/tallyImport";
import { roleUser, usePrefs } from "../../app/prefs";

type Ready = { fileName: string; sha256: string; tb: ParsedTrialBalance };

function ExportSteps() {
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-700">
      <summary className="cursor-pointer font-medium text-slate-800">How to export the trial balance from TallyPrime</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>Open the company, then Display More Reports, then Trial Balance.</li>
        <li>Set the period you need. Show ledgers if you want ledger-level rows rather than groups.</li>
        <li>Press Alt+E (Export), choose Current, set the file format to XML (Data Interchange) and export.</li>
        <li>Upload the .xml file here.</li>
      </ol>
      <p className="mt-2 text-xs text-slate-500">Menu names can differ between TallyPrime releases.</p>
    </details>
  );
}

function Summary({ ready }: { ready: Ready }) {
  const { tb } = ready;
  const facts: [string, string][] = [["Rows", tb.rows.length.toLocaleString("en-IN")], ["Debit total", formatDrCr(tb.debit).replace(" Dr", "")], ["Credit total", formatDrCr(-tb.credit).replace(" Cr", "")], ["Difference", formatDrCr(tb.difference)]];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 sm:grid-cols-4">
      {facts.map(([k, v]) => <div key={k} className="bg-white px-3 py-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="num mt-0.5 text-[13px] font-semibold text-slate-900">{v}</dd></div>)}
    </dl>
  );
}

export function TallyUploadDialog({ clientId, clientName, open, onOpenChange, onImported }: {
  clientId: string; clientName: string; open: boolean; onOpenChange: (o: boolean) => void; onImported: (id: string) => void;
}) {
  const { role } = usePrefs();
  const existing = useTallyImports(clientId);
  const add = useAddTallyImport();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [asAt, setAsAt] = useState("");
  const [ack, setAck] = useState(false);
  const [tried, setTried] = useState(false);
  const [dragging, setDragging] = useState(false);

  const reset = () => { setReading(false); setReadError(null); setReady(null); setAsAt(""); setAck(false); setTried(false); add.reset(); if (input.current) input.current.value = ""; };
  const close = (o: boolean) => { if (!o) reset(); onOpenChange(o); };

  async function read(fileName: string, load: () => Promise<Uint8Array>, size: number) {
    setReadError(null);
    if (!/\.xml$/i.test(fileName)) { setReadError("Choose the .xml file exported from TallyPrime. Excel and PDF exports are not read yet."); return; }
    if (size > MAX_EXPORT_BYTES) { setReadError(importErrorText["TOO-LARGE"]); return; }
    setReading(true);
    try {
      const bytes = await load();
      const tb = readTrialBalance(bytes);
      setReady({ fileName, sha256: await sha256Hex(bytes), tb });
    } catch (e) {
      setReadError(e instanceof TallyImportError ? importErrorText[e.code] + (e.detail ? ` Tally said: “${e.detail}”` : "") : "The file could not be read. Try exporting it again.");
    } finally {
      setReading(false);
    }
  }
  const pick = (f: File | undefined) => { if (f) void read(f.name, async () => new Uint8Array(await f.arrayBuffer()), f.size); };
  const useSample = () => { const b = sampleExportBytes(); void read(SAMPLE_EXPORT_NAME, async () => b, b.length); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); };

  const duplicate = ready ? existing.data?.find((t) => t.sha256 === ready.sha256) : undefined;
  const needsAck = !!ready && (ready.tb.difference !== 0 || ready.tb.unreadable.length > 0);
  const dateError = !asAt ? "Enter the date the closing balances are for." : asAt > TODAY ? "The date cannot be in the future." : null;
  const ackError = needsAck && !ack ? "Confirm that you have noted the issues above." : null;

  function submit() {
    setTried(true);
    if (!ready || duplicate || dateError || ackError) return;
    const { tb } = ready;
    const acknowledged = needsAck ? [tb.difference ? `debits and credits differ by ${formatDrCr(tb.difference)}` : "", tb.unreadable.length ? `${tb.unreadable.length} unreadable row(s) left out` : ""].filter(Boolean).join("; ") : undefined;
    add.mutate({ clientId, asAt, fileName: ready.fileName, sha256: ready.sha256, importedBy: roleUser[role], rows: tb.rows, unreadable: tb.unreadable, debit: tb.debit, credit: tb.credit, difference: tb.difference, acknowledged }, {
      onSuccess: (t) => { toast.success(`Trial balance as at ${formatDate(asAt)} imported, ${tb.rows.length} rows`); onImported(t.id); close(false); },
    });
  }
  const saveError = add.error ? (add.error.message === "DUPLICATE-FILE" ? "This file has already been imported for this client." : `Not imported. Nothing was saved. Reference ${add.error.message}`) : null;

  return (
    <Dialog open={open} onOpenChange={close} size="lg" title="Upload a Tally trial balance" description={`For ${clientName}. The file is read in this browser; nothing is installed or connected to Tally.`}
      footer={ready ? <>
        <Button onClick={reset} disabled={add.isPending}>Choose another file</Button>
        <Button variant="primary" onClick={submit} disabled={!!duplicate || add.isPending} icon={add.isPending ? <Loader2 className="size-4 animate-spin" /> : undefined}>{add.isPending ? "Importing…" : `Import ${ready.tb.rows.length} rows`}</Button>
      </> : <Button onClick={() => close(false)}>Cancel</Button>}>
      {!ready ? (
        <div className="space-y-3">
          <ExportSteps />
          <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
            className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center ${dragging ? "border-brand-500 bg-brand-50" : "border-slate-300"}`}>
            {reading ? <><Loader2 className="size-6 animate-spin text-slate-400" aria-hidden /><p className="text-[13px] text-slate-600" role="status">Reading the file…</p></> : <>
              <FileUp className="size-6 text-slate-400" aria-hidden />
              <p className="text-[13px] text-slate-700">Drop the exported .xml file here, or</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => input.current?.click()}>Choose file</Button>
                <Button onClick={useSample}>Use the sample export</Button>
              </div>
              <p className="text-xs text-slate-500">XML up to 20 MB. The sample is a fictitious company, for trying this out.</p>
            </>}
            <input ref={input} type="file" accept=".xml,text/xml,application/xml" className="sr-only" tabIndex={-1} aria-label="Tally export file" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          {readError && <p role="alert" className="flex gap-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-800"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{readError}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-slate-600">File <Code>{ready.fileName}</Code></p>
          <Summary ready={ready} />
          {duplicate ? (
            <p role="alert" className="flex gap-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-800"><TriangleAlert className="mt-0.5 size-4 shrink-0" />This exact file was already imported on {formatDate(duplicate.importedAt.slice(0, 10))} by {duplicate.importedBy}, as at {formatDate(duplicate.asAt)}. It is not imported twice.</p>
          ) : ready.tb.difference === 0 && !ready.tb.unreadable.length ? (
            <p className="flex gap-2 rounded-md bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800"><CircleCheck className="mt-0.5 size-4 shrink-0" />Debits equal credits and every balance was read.</p>
          ) : (
            <div role="alert" className="space-y-1 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
              {ready.tb.difference !== 0 && <p className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />Debits and credits differ by {formatDrCr(ready.tb.difference)}. This is usually a difference in opening balances in Tally; check it before relying on these figures.</p>}
              {ready.tb.unreadable.length > 0 && <p className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" /><span>{ready.tb.unreadable.length} row(s) could not be read and are left out of every total: {ready.tb.unreadable.slice(0, 8).join("; ")}{ready.tb.unreadable.length > 8 ? "; …" : ""}.</span></p>}
            </div>
          )}
          <Field label="Balances as at" required error={tried ? dateError : null} hint="The export does not record its period, so enter the date of the closing balances.">
            {(p) => <Input {...p} type="date" max={TODAY} value={asAt} onChange={(e) => setAsAt(e.target.value)} className="w-48" />}
          </Field>
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">First rows</p>
            <table className="w-full text-[13px]">
              <tbody>
                {ready.tb.rows.slice(0, 6).map((r, i) => <tr key={i} className="border-b border-slate-100"><td className="py-1 text-slate-700">{r.name}</td><td className="num py-1 text-right text-slate-900">{formatDrCr(r.closing)}</td></tr>)}
              </tbody>
            </table>
            {ready.tb.rows.length > 6 && <p className="mt-1 text-xs text-slate-500">and {ready.tb.rows.length - 6} more, shown in full after import.</p>}
          </div>
          {needsAck && !duplicate && (
            <div>
              <label className="flex items-start gap-2 text-[13px] text-slate-700">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 size-4 rounded border-slate-300 accent-brand-700" />
                I have noted the issues above and want to import anyway. This note is kept with the import.
              </label>
              {tried && ackError && <p className="mt-1 text-xs text-red-600">{ackError}</p>}
            </div>
          )}
          {saveError && <p role="alert" className="flex gap-2 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-800"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{saveError}</p>}
        </div>
      )}
    </Dialog>
  );
}
