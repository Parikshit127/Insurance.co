'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Clock } from 'lucide-react';

interface SLAClockProps {
  state?: 'RUNNING' | 'WARNING' | 'ESCALATED' | 'BREACHED' | 'MET' | 'CANCELLED' | null;
  deadlineAt?: string | null;
}

export function SLAClock({ state = 'RUNNING', deadlineAt }: SLAClockProps) {
  if (!state) return <span className="text-slate-400 text-xs">—</span>;

  const variantMap = {
    RUNNING: 'default',
    WARNING: 'warning',
    ESCALATED: 'destructive',
    BREACHED: 'destructive',
    MET: 'success',
    CANCELLED: 'secondary',
  } as const;

  return (
    <div className="flex items-center gap-1.5 font-mono text-xs">
      <Clock className="w-3.5 h-3.5 text-slate-500" />
      <Badge variant={variantMap[state] || 'secondary'}>{state}</Badge>
    </div>
  );
}
