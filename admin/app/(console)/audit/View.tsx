'use client';

import { useState } from 'react';
import { useAudit } from '@/lib/api/hooks';
import type { AuditEntry } from '@/lib/api/types';
import { when } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { ChipGroup, Empty, ErrorState, Modal, SearchBox, Skeleton, useDebounced } from '@/components/ui';

/** A10 · Audit logs: every admin action and important system event. Read-only. */
export default function AuditPage() {
  const [q, setQ] = useState('');
  const [actor, setActor] = useState<'admin' | 'system' | ''>('');
  const list = useAudit(useDebounced(q.trim()), actor);
  const items = list.data?.items ?? [];
  const [open, setOpen] = useState<AuditEntry | null>(null);

  return (
    <>
      <PageHead title="Audit logs" sub="Every admin action and important system event, newest first. Entries can't be edited or deleted." />
      <div className="adm-tools adm-section">
        <SearchBox value={q} onChange={setQ} placeholder="Search actions or names" />
        <ChipGroup<'admin' | 'system' | ''> label="Who" value={actor} onChange={setActor} options={[{ value: '', label: 'All' }, { value: 'admin', label: 'Admin actions' }, { value: 'system', label: 'System' }]} />
      </div>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="doc" title="No entries match" /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>When</th><th>By</th><th>Action</th><th>Details</th><th /></tr></thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id}>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>{when(a.at)}</td>
                    <td>{a.actor.kind === 'system' ? <span className="t-strong">System</span> : <><span className="t-strong">{a.actor.name}</span><span className="t-caption">Admin</span></>}</td>
                    <td>{a.action}</td>
                    <td style={{ maxWidth: 420 }}>{a.details}</td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setOpen(a)}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!open} title={open?.action ?? ''} onClose={() => setOpen(null)}>
        {open ? (
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>When</dt><dd>{new Date(open.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
            <div><dt>By</dt><dd>{open.actor.kind === 'system' ? 'System' : `${open.actor.name} (admin)`}</dd></div>
            <div><dt>Details</dt><dd>{open.details}</dd></div>
            {open.targetType ? <div><dt>Applies to</dt><dd>{open.targetType}{open.targetId ? ` · ${open.targetId}` : ''}</dd></div> : null}
          </dl>
        ) : null}
      </Modal>
    </>
  );
}
