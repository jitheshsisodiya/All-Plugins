import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { CircleCheck, FileUp, Info, Loader2, TriangleAlert } from "lucide-react";
import { Button, Code, Dialog, Field, formatDate, Input, toast } from "@firmos/ui";
import { useAddTallyImport, useTallyImports } from "../../data/api";
import { TODAY } from "../../data/sample";
import { SAMPLE_EXCEL_NAME, SAMPLE_EXPORT_NAME, sampleExcelBytes, sampleExportBytes } from "../../data/tallySample";
import { formatDrCr, hasIssues, importErrorText, MAX_EXPORT_BYTES, readTrialBalance, sameCompany, sha256Hex, TallyImportError, type ParsedTrialBalance } from "../../lib/tallyImport";
import { readTrialBalanceXlsx } from "../../lib/tallyExcel";
import { roleUser, usePrefs } from "../../app/prefs";

type Ready = { fileName: string; sha256: string; tb: ParsedTrialBalance };

const Notice = ({ tone, children }: { tone: "ok" | "warn" | "error" | "info"; children: ReactNode }) => {
  const style = { ok: "bg-emerald-50 text-emerald-800", warn: "bg-amber-50 text-amber-900", error: "bg-red-50 text-red-800", info: "bg-slate-50 text-slate-700" }[tone];
  const Icon = tone === "ok" ? CircleCheck : tone === "info" ? Info : TriangleAlert;
  return <p role={tone === "error" || tone === "warn" ? "alert" : undefined} className={`flex gap-2 rounded-md px-3 py-2 text-[13px] ${style}`}><Icon className="mt-0.5 size-4 shrink-0" /><span>{children}</span></p>;
};

function ExportSteps() {
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-700">
      <summary className="cursor-pointer font-medium text-slate-800">How to export the trial balance from TallyPrime</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>Open the company, then Display More Reports, then Trial Balance.</li>
        <li>Set the period you need. Show ledgers if you want ledger-level rows rather than groups.</li>
        <li>Press Alt+E (Export), choose Current, and set the file format to <b>XML (Data Interchange)</b> or <b>Excel (Spreadsheet)</b>. Export.</li>
        <li>Upload the .xml or .xlsx file here without editing it.</li>
      </ol>
      <p className="mt-2 text-xs text-slate-500">Menu names can differ between TallyPrime releases. XML is the more exact of the two; Excel is fine when that is what you have.</p>
    </details>
  );
}

function Summary({ tb }: { tb: ParsedTrialBalance }) {
  const facts: [string, string][] = [["Rows", tb.rows.length.toLocaleString("en-IN")], ["Debit total", formatDrCr(tb.debit).replace(" Dr", "")], ["Credit total", formatDrCr(-tb.credit).replace(" Cr", "")], ["Difference", formatDrCr(tb.difference)]];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-slate-200 bg-slate-200 sm:grid-cols-4">
      {facts.map(([k, v]) => <div key={k} className="bg-white px-3 py-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="num mt-0.5 text-[13px] font-semibold text-slate-900">{v}</dd></div>)}
    </dl>
  );
}

/** Where in the workbook the figures came from, so the person can confirm the layout was read as they expect. */
function ExcelSource({ tb, clientName }: { tb: ParsedTrialBalance; clientName: string }) {
  const x = tb.excel;
  if (!x) return null;
  const cols = x.columns.closing ? `name in ${x.columns.name}, closing balance in ${x.columns.closing}` : `name in ${x.columns.name}, debit in ${x.columns.debit}, credit in ${x.columns.credit}`;
  return (
    <div className="space-y-2">
      <Notice tone="info">Read from sheet <b>{x.sheet}</b>, rows {x.firstRow}–{x.lastRow} under the header on row {x.headerRow}: {cols}.{x.company && <> Company at the top of the sheet: <b>{x.company}</b>.</>}</Notice>
      {x.company && !sameCompany(x.company, clientName) && <Notice tone="warn">The company name in the file does not look like {clientName}. Check that this is the right client's export before importing.</Notice>}
      {!x.grandTotal ? <Notice tone="info">The sheet has no Grand Total row, so the totals could not be checked against the file's own.</Notice>
        : !x.grandTotal.agrees && <Notice tone="warn">The file's Grand Total ({formatDrCr(x.grandTotal.debit).replace(" Dr", "")} Dr, {formatDrCr(-x.grandTotal.credit).replace(" Cr", "")} Cr) is not what the rows add up to. The sheet may list groups and the ledgers under them, which counts amounts twice. Export with ledgers only, or in XML.</Notice>}
    </div>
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
    const kind = /\.xml$/i.test(fileName) ? "xml" : /\.xlsx$/i.test(fileName) ? "xlsx" : /\.xls$/i.test(fileName) ? "xls" : null;
    if (kind === "xls") { setReadError(importErrorText["OLD-EXCEL"]); return; }
    if (!kind) { setReadError("Choose the .xml or .xlsx file exported from TallyPrime. PDF, CSV and other files are not read."); return; }
    if (size > MAX_EXPORT_BYTES) { setReadError(importErrorText["TOO-LARGE"]); return; }
    setReading(true);
    try {
      const bytes = await load();
      const tb = kind === "xml" ? readTrialBalance(bytes) : await readTrialBalanceXlsx(bytes);
      setReady({ fileName, sha256: await sha256Hex(bytes), tb });
      if (tb.excel?.periodTo && tb.excel.periodTo <= TODAY) setAsAt(tb.excel.periodTo);
    } catch (e) {
      setReadError(e instanceof TallyImportError ? importErrorText[e.code] + (e.detail ? ` Tally said: “${e.detail}”` : "") : "The file could not be read. Try exporting it again.");
    } finally {
      setReading(false);
    }
  }
  const pick = (f: File | undefined) => { if (f) void read(f.name, async () => new Uint8Array(await f.arrayBuffer()), f.size); };
  const sample = (excel: boolean) => { const b = excel ? sampleExcelBytes(clientName) : sampleExportBytes(); void read(excel ? SAMPLE_EXCEL_NAME : SAMPLE_EXPORT_NAME, async () => b, b.length); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); };

  const duplicate = ready ? existing.data?.find((t) => t.sha256 === ready.sha256) : undefined;
  const needsAck = !!ready && hasIssues(ready.tb);
  const fromFile = !!ready?.tb.excel?.periodTo && asAt === ready.tb.excel.periodTo;
  const dateError = !asAt ? "Enter the date the closing balances are for." : asAt > TODAY ? "The date cannot be in the future." : null;
  const ackError = needsAck && !ack ? "Confirm that you have noted the issues above." : null;

  function submit() {
    setTried(true);
    if (!ready || duplicate || dateError || ackError) return;
    const { tb } = ready;
    const acknowledged = needsAck ? [
      tb.difference ? `debits and credits differ by ${formatDrCr(tb.difference)}` : "",
      tb.unreadable.length ? `${tb.unreadable.length} unreadable row(s) left out` : "",
      tb.excel?.grandTotal?.agrees === false ? "the file's Grand Total differs from the rows" : "",
    ].filter(Boolean).join("; ") : undefined;
    add.mutate({ clientId, asAt, fileName: ready.fileName, sha256: ready.sha256, importedBy: roleUser[role], format: tb.format, ...(tb.excel ? { excel: tb.excel } : {}), rows: tb.rows, unreadable: tb.unreadable, debit: tb.debit, credit: tb.credit, difference: tb.difference, acknowledged }, {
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
              <p className="text-[13px] text-slate-700">Drop the exported .xml or .xlsx file here, or</p>
              <Button variant="primary" onClick={() => input.current?.click()}>Choose file</Button>
              <p className="text-xs text-slate-500">XML or Excel, up to 20 MB.</p>
              <p className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">Try a sample of a fictitious company:
                <Button size="sm" onClick={() => sample(false)}>Sample XML</Button>
                <Button size="sm" onClick={() => sample(true)}>Sample Excel</Button>
              </p>
            </>}
            <input ref={input} type="file" accept=".xml,.xlsx,text/xml,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" tabIndex={-1} aria-label="Tally export file" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          {readError && <Notice tone="error">{readError}</Notice>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-slate-600">File <Code>{ready.fileName}</Code> · {ready.tb.format}</p>
          <Summary tb={ready.tb} />
          <ExcelSource tb={ready.tb} clientName={clientName} />
          {duplicate ? (
            <Notice tone="error">This exact file was already imported on {formatDate(duplicate.importedAt.slice(0, 10))} by {duplicate.importedBy}, as at {formatDate(duplicate.asAt)}. It is not imported twice.</Notice>
          ) : ready.tb.difference === 0 && !ready.tb.unreadable.length ? (
            <Notice tone="ok">Debits equal credits and every balance was read.</Notice>
          ) : (
            <div className="space-y-2">
              {ready.tb.difference !== 0 && <Notice tone="warn">Debits and credits differ by {formatDrCr(ready.tb.difference)}. This is usually a difference in opening balances in Tally; check it before relying on these figures.</Notice>}
              {ready.tb.unreadable.length > 0 && <Notice tone="warn">{ready.tb.unreadable.length} row(s) could not be read and are left out of every total: {ready.tb.unreadable.slice(0, 8).join("; ")}{ready.tb.unreadable.length > 8 ? "; …" : ""}.</Notice>}
            </div>
          )}
          <Field label="Balances as at" required error={tried ? dateError : null}
            hint={fromFile ? "Taken from the period at the top of the file. Change it if that is wrong." : ready.tb.format === "XML" ? "The XML export does not record its period, so enter the date of the closing balances." : "No period was found in the file, so enter the date of the closing balances."}>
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
          {saveError && <Notice tone="error">{saveError}</Notice>}
        </div>
      )}
    </Dialog>
  );
}
