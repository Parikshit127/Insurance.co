'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Plus, Trash2 } from 'lucide-react';
import { formatINR } from '@/lib/money';
import { useSubmitPreAuth } from '../api/use-preauth';

interface ItemRow {
  description: string;
  amount: string;
}

export function PreAuthComposer({ caseId }: { caseId: string }) {
  const [items, setItems] = useState<ItemRow[]>([{ description: '', amount: '' }]);
  const submit = useSubmitPreAuth(caseId);

  const total = items.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);

  function updateItem(index: number, patch: Partial<ItemRow>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validItems = items.filter((it) => it.description && it.amount);
    if (validItems.length === 0) return;

    submit.mutate({
      caseId,
      requestedAmount: total.toFixed(2),
      items: validItems.map((it) => ({ description: it.description, amount: it.amount, quantity: 1 })),
      documentIds: [],
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-500">
        Payer-specific form pre-fill isn't wired up yet — enter the billed items directly.
      </p>

      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex gap-2">
            <input
              value={item.description}
              onChange={(e) => updateItem(i, { description: e.target.value })}
              placeholder="Item description"
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="number"
              step="0.01"
              value={item.amount}
              onChange={(e) => updateItem(i, { amount: e.target.value })}
              placeholder="Amount"
              className="w-32 rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}
              disabled={items.length === 1}
              className="text-slate-400 hover:text-red-600 disabled:opacity-30 px-1"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setItems((prev) => [...prev, { description: '', amount: '' }])}
          className="text-sm text-blue-600 hover:underline flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Add item
        </button>
      </div>

      <div className="flex items-center justify-between text-sm font-semibold border-t border-slate-100 pt-3">
        <span className="text-slate-600">Requested amount</span>
        <span className="font-mono">{formatINR(total.toFixed(2))}</span>
      </div>

      {submit.isError && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {submit.error instanceof Error ? submit.error.message : 'Could not submit pre-authorization'}
        </div>
      )}

      <Button type="submit" disabled={total <= 0 || submit.isPending} className="w-full">
        {submit.isPending ? 'Submitting…' : 'Submit pre-authorization'}
      </Button>
    </form>
  );
}
