import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';

export default function FinanceConsolePage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Reconciliation</h2>
        <p className="text-sm text-slate-500">3-Way Match (Approved vs Claimed vs Received), UTR settlement & short-payment recovery</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">Unmatched UTR Bank Credits</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">₹4,28,500</div>
            <p className="text-xs text-slate-500 mt-1">6 unlinked bank entries</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">Short Payments Under Recovery</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">₹1,82,900</div>
            <p className="text-xs text-amber-700 font-medium mt-1">14 open recovery tasks</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">Settled This Month</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">₹48,92,000</div>
            <p className="text-xs text-emerald-700 font-medium mt-1">98.2% realization rate</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
