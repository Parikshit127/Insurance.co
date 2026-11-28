'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UserPlus, XCircle } from 'lucide-react';
import { useUsers, useRoles, useCreateUser, useRevokeRoleScope } from '../api/use-users';

/** The literal "how much power does this person have" surface — grant/revoke
 * which role a user holds at this facility. Foundation Document §9.1 defines
 * what each role can and cannot do; this is where that gets assigned. */
export function UserRoleManager() {
  const { data: users = [], isLoading } = useUsers();
  const { data: roles = [] } = useRoles();
  const createUser = useCreateUser();
  const revokeScope = useRevokeRoleScope();

  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!roleId) return;
    createUser.mutate(
      { email, displayName, password, roleId },
      { onSuccess: () => { setShowForm(false); setEmail(''); setDisplayName(''); setPassword(''); setRoleId(''); } },
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Users with access to this facility, and the role that defines what they can do.</p>
        <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
          <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Add user
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
          <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Full name"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Temporary password"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <select required value={roleId} onChange={(e) => setRoleId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select role…</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="submit" size="sm" disabled={createUser.isPending}>
              {createUser.isPending ? 'Creating…' : 'Create & grant role'}
            </Button>
          </div>
          {createUser.isError && (
            <div className="sm:col-span-2 text-sm text-red-700">
              {createUser.error instanceof Error ? createUser.error.message : 'Could not create user'}
            </div>
          )}
        </form>
      )}

      {isLoading ? (
        <div className="text-center py-8 text-slate-400 text-sm">Loading users…</div>
      ) : users.length === 0 ? (
        <div className="text-center py-8 text-slate-400 text-sm">No users scoped to this facility yet.</div>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {users.map((u) => (
            <div key={u.scopeId} className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="text-sm font-medium text-slate-800">{u.displayName}</div>
                <div className="text-xs text-slate-500">{u.email}</div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={u.isActive ? 'secondary' : 'destructive'}>{u.role.name}</Badge>
                <button
                  onClick={() => revokeScope.mutate(u.scopeId)}
                  disabled={revokeScope.isPending}
                  title="Revoke this role"
                  className="text-slate-400 hover:text-red-600 disabled:opacity-30"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
