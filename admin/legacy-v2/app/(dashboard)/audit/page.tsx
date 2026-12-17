'use client';

import { useEffect, useState } from 'react';

import { formatDateTime } from '@/lib/format';
import { api } from '@/lib/api';
import type { AuditLog } from '@/types/database';

export default function AuditPage() {
  const [rows, setRows] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setRows(await api<AuditLog[]>('GET', '/admin/audit').catch(() => []));
      setLoading(false);
    })();
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Audit log</h1>
      <p className="mt-1 text-sm text-secondary-text">Every admin action, newest first. Read-only.</p>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-secondary-text">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Actor</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Target</th>
              <th className="px-4 py-3 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {!loading && rows.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-secondary-text" colSpan={5}>
                  No admin actions recorded yet.
                </td>
              </tr>
            ) : null}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 text-secondary-text">{formatDateTime(r.created_at)}</td>
                <td className="px-4 py-3 text-secondary-text">{r.actor_id ? r.actor_id.slice(0, 8) : '—'}</td>
                <td className="px-4 py-3 font-medium text-ink">{r.action}</td>
                <td className="px-4 py-3 text-secondary-text">
                  {r.target_table}
                  {r.target_id ? ` · ${r.target_id.slice(0, 8)}` : ''}
                </td>
                <td className="px-4 py-3 text-secondary-text">
                  {Object.keys(r.detail ?? {}).length > 0 ? (
                    <code className="rounded bg-soft-section px-1 py-0.5 text-xs">{JSON.stringify(r.detail)}</code>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
