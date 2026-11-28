import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { UserRoleManager } from '@/features/identity/components/UserRoleManager';

export default function AdminConsolePage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Masters &amp; access</h2>
        <p className="text-sm text-slate-500">Payer contract tariffs, versioned rules engine, facility setup & role scopes</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Users & role scopes</CardTitle>
        </CardHeader>
        <CardContent>
          <UserRoleManager />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payer Contracts & Tariffs</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-slate-500">Manage contracted schedule of charges (SOC), packages, and agreed deduction rules per insurer/TPA.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Declarative Rules Engine</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-slate-500">Versioned rules for document completeness checklists, bill validation, and auto-escalation thresholds.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
