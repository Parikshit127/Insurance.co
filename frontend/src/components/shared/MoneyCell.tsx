import React from 'react';
import { formatINR } from '@/lib/money';

interface MoneyCellProps {
  amount: string | number | null | undefined;
  className?: string;
}

export function MoneyCell({ amount, className = '' }: MoneyCellProps) {
  return (
    <span className={`font-mono text-sm font-medium ${className}`}>
      {formatINR(amount)}
    </span>
  );
}
