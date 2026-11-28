import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function ManagerConsolePage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Supervision</h2>
        <p className="text-sm text-slate-500">Supervisory oversight, SLA escalation ladders, exception approvals</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">Active Exceptions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">3</div>
            <p className="text-xs text-amber-600 font-medium mt-1">2 require immediate attention</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">SLA At Risk (&lt; 15 mins)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">1</div>
            <p className="text-xs text-red-600 font-medium mt-1">1-hr IRDAI Cashless Clock</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">Average Turnaround (TAT)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">38 mins</div>
            <p className="text-xs text-emerald-600 font-medium mt-1">Within 60-min benchmark</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending Manager Action Items</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-slate-100">
            <div className="py-3 flex items-center justify-between">
              <div>
                <div className="font-medium text-sm text-slate-900">Denial Acceptance Review — INS-2026-000179</div>
                <div className="text-xs text-slate-500">Star Health · ₹45,000 non-payable dispute</div>
              </div>
              <Badge variant="warning">Awaiting Decision</Badge>
            </div>
            <div className="py-3 flex items-center justify-between">
              <div>
                <div className="font-medium text-sm text-slate-900">High-Value Write-Off Request — INS-2026-000142</div>
                <div className="text-xs text-slate-500">Care Health · ₹12,500 unrecovered shortfall</div>
              </div>
              <Badge variant="destructive">Approval Required</Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
