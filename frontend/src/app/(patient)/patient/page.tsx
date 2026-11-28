import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, ShieldAlert } from 'lucide-react';

export default function PatientViewPage() {
  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-900">P9 · Patient & Attendant Insurance Tracker</h2>
        <p className="text-sm text-slate-500">Live transparent cashless admission progress & patient responsibility breakdown</p>
      </div>

      <Card className="border-blue-200 bg-blue-50/30">
        <CardHeader>
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-blue-600">Case INS-2026-000183</span>
            <Badge variant="success">Pre-Auth Approved</Badge>
          </div>
          <CardTitle className="text-lg text-slate-900">Apollo Greams Road, Chennai</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-white rounded-lg border border-slate-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-900">Approved by Insurer: ₹1,20,000</div>
              <div className="text-xs text-slate-500">Star Health Policy #STAR-99210-A</div>
            </div>
          </div>

          <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Estimated Out-of-Pocket Liability:</span>
              <span className="font-mono font-semibold text-slate-900">₹18,500.00</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Co-pay (10% per policy term):</span>
              <span className="font-mono">₹12,000.00</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Non-payable consumables:</span>
              <span className="font-mono">₹6,500.00</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
