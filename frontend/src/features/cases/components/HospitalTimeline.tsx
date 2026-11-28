import React from 'react';
import { describeEvent, formatDateTime, TimelineEvent } from '@/features/intake/status';

const DOT = { neutral: 'bg-slate-400', good: 'bg-emerald-600', bad: 'bg-red-600', attention: 'bg-amber-500' } as const;

export function HospitalTimeline({ events }: { events: TimelineEvent[] }) {
  // Oldest first, folding a run of uploads into one line — six "Document uploaded" rows say nothing six times.
  const folded: { e: TimelineEvent; d: NonNullable<ReturnType<typeof describeEvent>>; count: number }[] = [];
  for (const e of events) {
    const d = describeEvent(e);
    if (!d) continue;
    const last = folded[folded.length - 1];
    if (e.type === 'DOCUMENT_UPLOADED' && last?.e.type === 'DOCUMENT_UPLOADED') {
      last.count += 1;
      last.e = e;
    } else {
      folded.push({ e, d, count: 1 });
    }
  }
  const rows = folded.reverse();
  if (rows.length === 0) return <p className="text-sm text-slate-400">Nothing yet.</p>;

  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {rows.map(({ e, d, count }) => (
        <li key={e.id} className="relative">
          <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${DOT[d.tone]}`} aria-hidden />
          <div className="text-sm font-medium text-slate-900">{count > 1 ? `${count} documents uploaded` : d.title}</div>
          {d.detail && <div className="text-sm text-slate-600">{d.detail}</div>}
          <div className="text-xs text-slate-400">{formatDateTime(e.occurredAt)}</div>
        </li>
      ))}
    </ol>
  );
}
