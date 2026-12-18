import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, MarkLineComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";
import {
  flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type RowSelectionState, type SortingState, type Row,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, ArrowDownRight, Inbox } from "lucide-react";
import { Button, Card, cn, EmptyState, ErrorState, Segmented, Skeleton, SkeletonRows, Sparkline } from "./primitives";
import { Checkbox } from "./forms";

echarts.use([BarChart, LineChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, MarkLineComponent, SVGRenderer]);

export const seriesColours = ["#2f5bc4", "#f47230", "#00b894", "#f2a600", "#ee7fac"];
/** One-hue sequential ramp (blue) for magnitude, e.g. heatmaps. */
export const sequentialBlue = ["#eaf2fd", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];

/* ---------- KPI card ---------- */
export function KpiCard({ label, value, delta, deltaLabel, goodWhen = "up", trend, footnote, loading, onClick }: {
  label: string; value: ReactNode; delta?: number; deltaLabel?: string; goodWhen?: "up" | "down"; trend?: number[]; footnote?: ReactNode; loading?: boolean; onClick?: () => void;
}) {
  const good = delta === undefined ? null : goodWhen === "up" ? delta >= 0 : delta <= 0;
  const Tag = onClick ? "button" : "div";
  return (
    <Card className={cn("flex min-w-0 flex-col p-4 text-left", onClick && "transition-colors hover:border-slate-300 hover:bg-slate-50/50")}>
      <Tag onClick={onClick} className="flex min-w-0 flex-1 flex-col text-left">
        <span className="text-[13px] font-medium text-slate-500">{label}</span>
        {loading ? (
          <><Skeleton className="mt-2 h-7 w-24" /><Skeleton className="mt-3 h-3 w-32" /></>
        ) : (
          <>
            <div className="mt-1 flex items-end justify-between gap-2">
              <span className="num text-2xl font-semibold tracking-tight text-slate-900">{value}</span>
              {trend && <Sparkline data={trend} className={good === false ? "text-red-500" : "text-brand-600"} />}
            </div>
            {delta !== undefined && (
              <span className={cn("mt-2 inline-flex items-center gap-1 text-xs font-medium", good ? "text-emerald-700" : "text-red-700")}>
                {delta >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
                <span className="num">{delta >= 0 ? "+" : ""}{delta.toFixed(1)}%</span>
                <span className="font-normal text-slate-500">{deltaLabel}</span>
              </span>
            )}
            {footnote && <span className="mt-2 text-xs text-slate-500">{footnote}</span>}
          </>
        )}
      </Tag>
    </Card>
  );
}

/* ---------- ECharts wrapper ---------- */
const base = {
  textStyle: { fontFamily: "Inter Variable, Inter, system-ui, sans-serif", color: "#64748b", fontSize: 12 },
  animationDuration: 400,
  tooltip: { backgroundColor: "#0f172a", borderWidth: 0, textStyle: { color: "#fff", fontSize: 12 }, padding: [8, 10], extraCssText: "border-radius:8px;box-shadow:0 8px 24px rgb(15 23 42/.25)" },
};
export function Chart({ option, height = 260, label }: { option: EChartsCoreOption; height?: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    chart.current = echarts.init(ref.current, undefined, { renderer: "svg" });
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(ref.current);
    return () => { observer.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => {
    chart.current?.setOption({ ...base, ...option, tooltip: { ...base.tooltip, ...(option.tooltip as object) } }, true);
  }, [option]);
  return <div ref={ref} role="img" aria-label={label} style={{ height }} className="w-full" />;
}

/** Axis defaults: recessive grid, no axis line clutter. */
export const axis = {
  category: (data: string[]) => ({ type: "category", data, axisTick: { show: false }, axisLine: { lineStyle: { color: "#cbd5e1" } }, axisLabel: { color: "#64748b" } }),
  value: (formatter?: (v: number) => string) => ({ type: "value", splitLine: { lineStyle: { color: "#eef2f7" } }, axisLabel: { color: "#64748b", formatter } }),
};

/** A chart with a Chart / Table toggle so no reader depends on colour alone. */
export function ChartCard({ title, description, chart, table, actions, legend }: {
  title: string; description?: string; chart: ReactNode; table: { columns: string[]; rows: (string | number)[][] }; actions?: ReactNode; legend?: { label: string; colour: string }[];
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <Card className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {description && <p className="mt-0.5 text-[13px] text-slate-500">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <Segmented size="sm" label={`${title} view`} value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
        </div>
      </div>
      {legend && view === "chart" && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-2">
          {legend.map((l) => <li key={l.label} className="flex items-center gap-1.5 text-xs text-slate-600"><span className="size-2.5 rounded-sm" style={{ background: l.colour }} aria-hidden />{l.label}</li>)}
        </ul>
      )}
      <div className="flex-1 px-2 pb-2">
        {view === "chart" ? chart : (
          <div className="max-h-[260px] overflow-auto px-2 pt-2">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-white"><tr>{table.columns.map((c, i) => <th key={c} className={cn("border-b border-slate-200 py-1.5 font-medium text-slate-500", i ? "text-right" : "text-left")}>{c}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, ri) => <tr key={ri} className="border-b border-slate-100">{r.map((v, i) => <td key={i} className={cn("num py-1.5", i ? "text-right text-slate-900" : "text-slate-700")}>{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ---------- Data table ---------- */
export interface DataTableProps<T> {
  data: T[] | undefined;
  columns: ColumnDef<T, any>[];
  getRowId: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  globalFilter?: string;
  selectable?: boolean;
  bulkActions?: (rows: T[], clear: () => void) => ReactNode;
  empty?: ReactNode;
  density?: "comfortable" | "compact";
  maxHeight?: number | string;
  showFooter?: boolean;
  rowClassName?: (row: T) => string | undefined;
  label: string;
}
export function DataTable<T>({ data, columns, getRowId, loading, error, onRetry, onRowClick, globalFilter, selectable, bulkActions, empty, density = "comfortable", maxHeight = "none", showFooter, rowClassName, label }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const allColumns = useMemo<ColumnDef<T, any>[]>(() => selectable ? [{
    id: "_select",
    size: 36,
    enableSorting: false,
    header: ({ table }) => <Checkbox label="Select all rows" checked={table.getIsAllRowsSelected()} indeterminate={table.getIsSomeRowsSelected()} onChange={(v) => table.toggleAllRowsSelected(v)} />,
    cell: ({ row }) => <Checkbox label="Select row" checked={row.getIsSelected()} onChange={(v) => row.toggleSelected(v)} />,
  }, ...columns] : columns, [columns, selectable]);
  const table = useReactTable({
    data: data ?? [],
    columns: allColumns,
    state: { sorting, rowSelection: selection, globalFilter },
    getRowId,
    onSortingChange: setSorting,
    onRowSelectionChange: setSelection,
    enableRowSelection: !!selectable,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: "includesString",
  });
  const selected = table.getSelectedRowModel().rows.map((r: Row<T>) => r.original);
  const cellPad = density === "compact" ? "px-3 py-1.5" : "px-3 py-2.5";

  if (error) return <ErrorState reference={error} onRetry={onRetry} />;
  if (loading) return <SkeletonRows cols={Math.min(6, columns.length)} />;
  const rows = table.getRowModel().rows;

  return (
    <div className="relative">
      {selectable && selected.length > 0 && bulkActions && (
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-brand-200 bg-brand-50 px-3 py-2 text-[13px] animate-fade-in">
          <span className="font-medium text-brand-900">{selected.length} selected</span>
          {bulkActions(selected, () => setSelection({}))}
          <Button variant="link" size="sm" className="ml-auto" onClick={() => setSelection({})}>Clear selection</Button>
        </div>
      )}
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="w-full border-separate border-spacing-0 text-[13px]" aria-label={label}>
          <thead className="sticky top-0 z-10">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const meta = h.column.columnDef.meta as { align?: "right" } | undefined;
                  const sort = h.column.getIsSorted();
                  return (
                    <th key={h.id} scope="col" style={{ width: h.column.columnDef.size && h.column.columnDef.size !== 150 ? h.column.columnDef.size : undefined }}
                      aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : undefined}
                      className={cn("border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-500", meta?.align === "right" ? "text-right" : "text-left")}>
                      {h.isPlaceholder ? null : h.column.getCanSort() ? (
                        <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn("group inline-flex items-center gap-1 hover:text-slate-900", meta?.align === "right" && "flex-row-reverse")}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === "asc" ? <ArrowUp className="size-3" /> : sort === "desc" ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-0 group-hover:opacity-60" />}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === "Enter") onRowClick(row.original); } : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={cn("group", onRowClick && "cursor-pointer", row.getIsSelected() ? "bg-brand-50/60" : "hover:bg-slate-50", rowClassName?.(row.original))}>
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta as { align?: "right" } | undefined;
                  return <td key={cell.id} className={cn("border-b border-slate-100 text-slate-700", cellPad, meta?.align === "right" && "num text-right")}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>;
                })}
              </tr>
            ))}
          </tbody>
          {showFooter && rows.length > 0 && (
            <tfoot className="sticky bottom-0">
              {table.getFooterGroups().map((fg) => (
                <tr key={fg.id}>
                  {fg.headers.map((h) => {
                    const meta = h.column.columnDef.meta as { align?: "right" } | undefined;
                    return <td key={h.id} className={cn("border-t border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-900", meta?.align === "right" && "num text-right")}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.footer, h.getContext())}</td>;
                  })}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {rows.length === 0 && (empty ?? <EmptyState icon={<Inbox className="size-5" />} title="Nothing matches" body="Try a different search or clear the filters." />)}
    </div>
  );
}
export type { ColumnDef } from "@tanstack/react-table";
