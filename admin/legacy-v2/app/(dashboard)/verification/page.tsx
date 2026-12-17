'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateTime, verificationStatusTone } from '@/lib/format';
import { api } from '@/lib/api';
import type { VerificationCase, VerificationStatus } from '@/types/database';

const FILTERS: VerificationStatus[] = ['pending', 'verified', 'rejected'];

export default function VerificationPage() {
  const [cases, setCases] = useState<VerificationCase[]>([]);
  const [filter, setFilter] = useState<VerificationStatus>('pending');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (status: VerificationStatus) => {
    setLoading(true);
    setCases(await api<VerificationCase[]>('GET', `/admin/verification?status=${status}`).catch(() => []));
    setLoading(false);
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  // verification-docs is a private bucket: ask the API for a short-lived signed URL.
  const openDocument = async (path: string) => {
    const tab = window.open('', '_blank');
    try {
      const { signedUrl } = await api<{ signedUrl: string }>('POST', '/files/sign', { bucket: 'verification-docs', path });
      if (tab) tab.location.href = signedUrl;
    } catch (err) {
      tab?.close();
      window.alert(err instanceof Error ? err.message : 'Could not open the document');
    }
  };

  const decide = async (caseId: string, approve: boolean) => {
    setBusy(caseId);
    const ok = await api('POST', `/admin/verification/${caseId}/decide`, { approve, reason: reasons[caseId] ?? null }).then(
      () => true,
      () => false
    );
    if (ok) await load(filter);
    setBusy(null);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Verification</h1>
      <p className="mt-1 text-sm text-secondary-text">Approve or reject host and property identity documents.</p>

      <div className="mt-4 flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-sm font-medium capitalize ${
              filter === f ? 'bg-primary text-white' : 'bg-soft-section text-secondary-text'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {!loading && cases.length === 0 ? <p className="text-sm text-secondary-text">No {filter} verification cases.</p> : null}
        {cases.map((c) => (
          <div key={c.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium text-ink capitalize">
                  {c.subject_type} verification · {c.document_type}
                </p>
                <p className="mt-0.5 text-xs text-secondary-text">Submitted {formatDateTime(c.created_at)}</p>
                {c.document_path ? (
                  <p className="mt-1 text-xs text-secondary-text">
                    Document: <code className="rounded bg-soft-section px-1 py-0.5">{c.document_path}</code>{' '}
                    <button className="font-medium text-primary underline" onClick={() => openDocument(c.document_path!)}>
                      View document
                    </button>{' '}
                    (private file — opens a link that expires in 5 minutes)
                  </p>
                ) : null}
              </div>
              <StatusBadge label={c.status} tone={verificationStatusTone(c.status)} />
            </div>

            {c.status === 'pending' ? (
              <div className="mt-3 flex items-end gap-2">
                <div className="flex-1">
                  <Textarea
                    placeholder="Reason (shown in the audit log)"
                    value={reasons[c.id] ?? ''}
                    onChange={(e) => setReasons((r) => ({ ...r, [c.id]: e.target.value }))}
                    rows={1}
                  />
                </div>
                <Button variant="secondary" loading={busy === c.id} onClick={() => decide(c.id, true)}>
                  Approve
                </Button>
                <Button variant="danger" loading={busy === c.id} onClick={() => decide(c.id, false)}>
                  Reject
                </Button>
              </div>
            ) : c.decision_reason ? (
              <p className="mt-2 text-sm text-secondary-text">Reason: {c.decision_reason}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
