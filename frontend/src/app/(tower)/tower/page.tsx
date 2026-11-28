import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';

export default function ControlTowerPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Group-wide performance</h2>
        <p className="text-sm text-slate-500">Group-wide DSO, payer performance benchmarks & leakage analytics</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Days Sales Outstanding (DSO)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">31.4 Days</div>
            <p className="text-xs text-emerald-600 font-medium mt-1">↓ 4.2 days vs last quarter</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Cashless Denial Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">2.1%</div>
            <p className="text-xs text-emerald-600 font-medium mt-1">Industry avg: 6.8%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Average Pre-Auth TAT</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">41 Mins</div>
            <p className="text-xs text-slate-500 mt-1">IRDAI 1-Hour Compliance: 99.1%</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Total Outstanding Claims</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">₹3.42 Cr</div>
            <p className="text-xs text-slate-500 mt-1">Across 14 Facilities</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
