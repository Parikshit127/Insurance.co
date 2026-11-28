import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function MedicalOfficerConsolePage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Clinical action queue</h2>
          <p className="text-sm text-slate-500">Clinical documentation review, ICD-10/PMJAY coding, clinical query response & appeals signoff</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pending Clinical Queries</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-blue-600">Q-2026-019281</span>
                  <Badge variant="warning">Due in 45m</Badge>
                </div>
                <p className="text-xs text-slate-700 font-medium">Provide clinical justification for ICU stay extension beyond 3 days</p>
                <div className="text-xs text-slate-400">Case INS-2026-000183 · Dr. Ramesh Verma</div>
                <div className="pt-2 flex gap-2">
                  <Button size="sm" variant="default" className="text-xs h-7">AI Draft Response</Button>
                  <Button size="sm" variant="outline" className="text-xs h-7">Review EHR</Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Clinical Sign-Off Required</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-slate-700">APP-2026-00041</span>
                  <Badge variant="secondary">Appeal Draft</Badge>
                </div>
                <p className="text-xs text-slate-700 font-medium">Medical necessity appeal for implant reimbursement denial</p>
                <div className="text-xs text-slate-400">Assessed Recoverable: ₹78,000</div>
                <div className="pt-2 flex gap-2">
                  <Button size="sm" variant="default" className="text-xs h-7">Sign & Approve</Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
