import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

export interface Crumb { label: string; to?: string; params?: Record<string, string> }

/** Breadcrumbs, title, key facts, and actions on the right: one primary action, at most two secondary. */
export function PageHeader({ crumbs, title, meta, actions, children }: { crumbs?: Crumb[]; title: ReactNode; meta?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-slate-200 bg-white px-4 pt-3 sm:px-6">
      {crumbs && crumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-1.5">
          <ol className="flex flex-wrap items-center gap-1 text-[13px] text-slate-500">
            {crumbs.map((c, i) => (
              <Fragment key={i}>
                {i > 0 && <ChevronRight className="size-3.5 text-slate-300" aria-hidden />}
                <li>{c.to ? <Link to={c.to} params={c.params} className="hover:text-slate-900 hover:underline">{c.label}</Link> : <span aria-current="page" className="text-slate-700">{c.label}</span>}</li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {meta && <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-slate-600">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 ${className}`}>{children}</div>;
}

/** A labelled fact for page headers: "Partner  A. Mehta". */
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5"><span className="text-slate-500">{label}</span><span className="font-medium text-slate-800">{children}</span></span>
);
