import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function PayerPortalPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Shared cases</h2>
        <p className="text-sm text-slate-500">External interface for payer medical adjudicators, query management & direct decision exchange</p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Incoming Pre-Authorization Requests</CardTitle>
          <Badge variant="default">FHIR R4 / NHCX Ready</Badge>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-slate-500">Payer adjudicators review structured clinical packages, extracted summaries with bbox provenance, and submit instant authorizations.</p>
        </CardContent>
      </Card>
    </div>
  );
}
