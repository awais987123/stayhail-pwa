'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDate } from '@/lib/format';
import { api } from '@/lib/api';
import type { Profile, UserRole } from '@/types/database';

type Row = Profile & { roles: UserRole[] };

export default function UsersPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setRows(await api<Row[]>('GET', '/admin/users').catch(() => []));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  // set_user_role_status flips every role row for the account together (see
  // backend/db/migrations/0006_admin_ops.sql) — there's no per-role suspend, so
  // the toggle below acts on the whole account, not a single role.
  const toggleAccountStatus = async (userId: string, currentlySuspended: boolean) => {
    setBusy(userId);
    const next = currentlySuspended ? 'active' : 'suspended';
    const ok = await api('POST', `/admin/users/${userId}/status`, { status: next }).then(() => true, () => false);
    if (ok) await load();
    setBusy(null);
  };

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.name, r.phone, r.email].some((v) => v?.toLowerCase().includes(q));
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Users</h1>
      <p className="mt-1 text-sm text-secondary-text">Search travellers and hosts; suspend or restore a role.</p>

      <div className="mt-4 max-w-sm">
        <Input placeholder="Search by name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-secondary-text">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Contact</th>
              <th className="px-4 py-3 font-medium">Roles</th>
              <th className="px-4 py-3 font-medium">Joined</th>
              <th className="px-4 py-3 font-medium">Account</th>
            </tr>
          </thead>
          <tbody>
            {!loading && filtered.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-secondary-text" colSpan={5}>
                  No users match.
                </td>
              </tr>
            ) : null}
            {filtered.map((r) => {
              const suspended = r.roles.some((role) => role.status === 'suspended');
              const hasAdmin = r.roles.some((role) => role.role === 'admin');
              return (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3 font-medium text-ink">{r.name || '—'}</td>
                  <td className="px-4 py-3 text-secondary-text">{r.phone || r.email || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {r.roles.map((role) => (
                        <StatusBadge key={role.role} label={role.role} tone="neutral" />
                      ))}
                      {r.roles.length === 0 ? <span className="text-secondary-text">—</span> : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-secondary-text">{formatDate(r.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge label={suspended ? 'Suspended' : 'Active'} tone={suspended ? 'error' : 'success'} />
                      {!hasAdmin && r.roles.length > 0 ? (
                        <Button
                          variant="ghost"
                          className="px-1.5 py-0.5 text-xs"
                          loading={busy === r.id}
                          onClick={() => toggleAccountStatus(r.id, suspended)}
                        >
                          {suspended ? 'Restore' : 'Suspend'}
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
