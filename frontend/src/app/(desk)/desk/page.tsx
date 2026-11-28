'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCases, useWorkQueue } from '@/features/cases/api/use-cases';
import { CaseTable } from '@/features/cases/components/CaseTable';
import { Button } from '@/components/ui/button';
import { RefreshCw, ChevronRight } from 'lucide-react';
import { formatINR } from '@/lib/money';
import type { WorkQueueBucket } from '@insurance-os/contracts';

const BUCKET_META: Record<WorkQueueBucket, { label: string; dot: string }> = {
  BREACHING_NOW: { label: 'BREACHING NOW', dot: 'bg-red-500' },
  TODAY: { label: 'TODAY', dot: 'bg-amber-500' },
  FOLLOW_UP: { label: 'FOLLOW UP', dot: 'bg-blue-500' },
};

export default function DeskConsolePage() {
  const workQueue = useWorkQueue();
  const { data: cases = [], isLoading, error, refetch } = useCases();
  const router = useRouter();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">My Work Queue</h2>
          <p className="text-sm text-slate-500">Ranked by deadline proximity and rupee value at stake</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { refetch(); workQueue.refetch(); }}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
        </Button>
      </div>

      {workQueue.isLoading && <div className="text-center py-8 text-slate-400">Loading work queue…</div>}

      {workQueue.data && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
          {workQueue.data.groups.map((group) => {
            const meta = BUCKET_META[group.bucket];
            if (group.items.length === 0) return null;
            return (
              <div key={group.bucket} className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                    <span className="text-xs font-semibold tracking-wide text-slate-600">{meta.label}</span>
                  </div>
                  <span className="text-sm font-semibold text-slate-800 font-mono">{formatINR(group.totalValue)}</span>
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <button
                      key={item.label}
                      onClick={() => item.caseIds[0] && router.push(`/desk/cases/${item.caseIds[0]}`)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 text-left transition-colors"
                    >
                      <span className="text-sm text-slate-700">{item.label}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-slate-500">{item.count} case{item.count === 1 ? '' : 's'}</span>
                        <span className="text-xs font-mono text-slate-500">{formatINR(item.totalValue)}</span>
                        <ChevronRight className="w-4 h-4 text-slate-300" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {workQueue.data.groups.every((g) => g.items.length === 0) && (
            <div className="p-8 text-center text-sm text-slate-500">
              Nothing needs attention right now — every case is on track.
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <h3 className="text-sm font-semibold text-slate-700">All cases</h3>
        <Link href="/desk" className="text-xs text-blue-600 hover:underline">View all</Link>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          Could not load cases from the backend.
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-12 text-slate-400">Loading cases...</div>
      ) : (
        <CaseTable cases={cases} onSelectCase={(c) => router.push(`/desk/cases/${c.id}`)} />
      )}
    </div>
  );
}
