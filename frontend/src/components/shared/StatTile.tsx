import React from 'react';

/** One headline figure. The number wears text colour; meaning is in the label and the note under it. */
export function StatTile({ label, value, note, href }: { label: string; value: React.ReactNode; note?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value}</div>
      {note && <div className="mt-1 text-xs text-slate-500">{note}</div>}
    </>
  );
  const cls = 'block rounded-xl border border-slate-200 bg-white p-4';
  return href ? <a href={href} className={`${cls} hover:border-blue-400 transition-colors`}>{body}</a> : <div className={cls}>{body}</div>;
}

/**
 * A labelled horizontal bar list — one series, one hue, every value printed
 * beside its bar so nothing depends on reading bar length or colour.
 */
export function BarList({
  rows,
  formatValue,
  emptyText = 'Nothing to show yet.',
}: {
  rows: { key: string; label: string; value: number; display?: string }[];
  formatValue?: (v: number) => string;
  emptyText?: string;
}) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (rows.length === 0 || max === 0) return <p className="text-sm text-slate-400">{emptyText}</p>;

  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const shown = r.display ?? (formatValue ? formatValue(r.value) : String(r.value));
        return (
          <li key={r.key} title={`${r.label}: ${shown}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-slate-700">{r.label}</span>
              <span className="shrink-0 font-mono text-slate-900">{shown}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-blue-600" style={{ width: `${r.value === 0 ? 0 : Math.max(2, (r.value / max) * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
