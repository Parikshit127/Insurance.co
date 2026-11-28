'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Users, FolderOpen, BarChart3 } from 'lucide-react';

const ITEMS = [
  { href: '/hospital', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/hospital/patients', label: 'Patients', icon: Users },
  { href: '/hospital/cases', label: 'Cases', icon: FolderOpen },
  { href: '/hospital/reports', label: 'Reports', icon: BarChart3 },
];

export function HospitalNav() {
  const pathname = usePathname();
  return (
    <nav className="-mx-6 -mt-6 mb-6 border-b border-slate-200 bg-white px-6" aria-label="Hospital portal">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto">
        {ITEMS.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
                  active ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <item.icon className="h-4 w-4" /> {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
