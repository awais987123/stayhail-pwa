'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateTime, supportStatusTone } from '@/lib/format';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { api } from '@/lib/api';
import type { SupportCase, SupportCaseStatus } from '@/types/database';

const STATUSES: SupportCaseStatus[] = ['open', 'in_progress', 'resolved', 'closed'];

export default function SupportPage() {
  const { session } = useAdminAuth();
  const [cases, setCases] = useState<SupportCase[]>([]);
  const [filter, setFilter] = useState<SupportCaseStatus | 'all'>('open');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setCases(await api<SupportCase[]>('GET', `/admin/support?status=${filter}`).catch(() => []));
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const assignToSelf = async (c: SupportCase) => {
    if (!session) return;
    setBusy(c.id);
    await api('PATCH', `/admin/support/${c.id}`, { assign_to_me: true, status: 'in_progress' }).catch(() => undefined);
    await load();
    setBusy(null);
  };

  const updateStatus = async (c: SupportCase, status: SupportCaseStatus) => {
    setBusy(c.id);
    await api('PATCH', `/admin/support/${c.id}`, { status, resolution_notes: notes[c.id] ?? c.resolution_notes }).catch(() => undefined);
    await load();
    setBusy(null);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Disputes &amp; reports</h1>
      <p className="mt-1 text-sm text-secondary-text">Safety reports, payment issues and disputes raised from the app.</p>

      <div className="mt-4 flex gap-2">
        {(['all', ...STATUSES] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-sm font-medium capitalize ${
              filter === f ? 'bg-primary text-white' : 'bg-soft-section text-secondary-text'
            }`}
          >
            {f.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {!loading && cases.length === 0 ? <p className="text-sm text-secondary-text">No cases here.</p> : null}
        {cases.map((c) => (
          <div key={c.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium capitalize text-ink">{c.type.replace('_', ' ')}</p>
                <p className="mt-1 text-sm text-ink">{c.description}</p>
                <p className="mt-1 text-xs text-secondary-text">
                  Opened {formatDateTime(c.created_at)}
                  {c.booking_id ? ` · booking ${c.booking_id.slice(0, 8)}` : ''}
                </p>
              </div>
              <StatusBadge label={c.status.replace('_', ' ')} tone={supportStatusTone(c.status)} />
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              {!c.assigned_admin_id ? (
                <Button variant="secondary" loading={busy === c.id} onClick={() => assignToSelf(c)}>
                  Assign to me
                </Button>
              ) : null}
              <div className="min-w-[220px] flex-1">
                <Textarea
                  placeholder="Resolution notes"
                  rows={1}
                  defaultValue={c.resolution_notes ?? ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                />
              </div>
              {STATUSES.filter((s) => s !== c.status).map((s) => (
                <Button key={s} variant="ghost" loading={busy === c.id} onClick={() => updateStatus(c, s)}>
                  Mark {s.replace('_', ' ')}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
