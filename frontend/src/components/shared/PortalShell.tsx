'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, LogOut } from 'lucide-react';
import { useCurrentUser, useLogout } from '@/features/auth/api/use-auth';

/** Every portal's shell — its own name/badge and the signed-in user, never a
 * nav to other portals. A person works inside their console, not a menu of
 * everyone's. */
export function PortalShell({
  code,
  title,
  children,
}: {
  code: string;
  title: string;
  children: React.ReactNode;
}) {
  const { data: user } = useCurrentUser();
  const logout = useLogout();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href={`/`} className="flex items-center gap-3">
            <div className="bg-blue-600 text-white p-2 rounded-lg flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-mono font-semibold text-blue-600 leading-tight">{code}</div>
              <h1 className="font-bold text-slate-900 leading-tight text-sm">{title}</h1>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {user && (
              <div className="text-right leading-tight hidden sm:block">
                <div className="text-xs font-medium text-slate-800">{user.displayName}</div>
                <div className="text-[11px] text-slate-500">{user.primaryRole.replace(/_/g, ' ')}</div>
              </div>
            )}
            <button
              onClick={() => logout.mutate()}
              className="p-2 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto p-6">{children}</main>
    </div>
  );
}
