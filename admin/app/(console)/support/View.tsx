'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useSupport } from '@/lib/api/hooks';
import type { SupportCase, SupportStatus, SupportType } from '@/lib/api/types';
import { ago, day, roleLabel } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, Tag, useDebounced, useToast } from '@/components/ui';

const STATUS: Record<SupportStatus, { label: string; tone?: 'muted' | 'warn' }> = {
  open: { label: 'Open', tone: 'warn' }, in_progress: { label: 'In progress' }, resolved: { label: 'Resolved', tone: 'muted' }, closed: { label: 'Closed', tone: 'muted' },
};
const TYPE: Record<SupportType, string> = { dispute: 'Dispute', safety_report: 'Safety report', payment_issue: 'Payment issue', other: 'Other' };

/** A07 · Support: cases opened by travellers and hosts. */
export default function SupportPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<SupportStatus | ''>('open');
  const list = useSupport(useDebounced(q.trim()), status);
  const items = list.data?.items ?? [];
  const [picked, setPicked] = useState<SupportCase | null>(null);
  // Keep the case open even when an update moves it out of the current filter.
  const open = picked ? items.find((c) => c.id === picked.id) ?? picked : null;

  return (
    <>
      <PageHead title="Support" sub="Cases from travellers and hosts. Newest first.">
        <SearchBox value={q} onChange={setQ} placeholder="Search cases" />
        <ChipGroup<SupportStatus | ''> label="Status" value={status} onChange={setStatus} options={[
          { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' }, { value: '', label: 'All' },
        ]} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={4} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="help" title="Nothing here" body="No support cases with this status." /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Case</th><th>Type</th><th>Status</th><th>Assigned to</th><th>Opened</th><th /></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td style={{ maxWidth: 420 }}>
                      <span className="t-strong">{c.description.length > 90 ? `${c.description.slice(0, 90)}…` : c.description || 'No description'}</span>
                      <span className="t-caption">{c.openedBy.name ?? 'User'}{c.openedBy.role ? ` · ${roleLabel[c.openedBy.role].toLowerCase()}` : ''}</span>
                    </td>
                    <td><Tag tone="line">{TYPE[c.type] ?? c.type}</Tag></td>
                    <td><Status tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Status></td>
                    <td>{c.assignee ? c.assignee.name ?? 'Admin' : <span className="t-muted">Unassigned</span>}</td>
                    <td>{ago(c.createdAt)}</td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setPicked(c)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="adm-card adm-section">
        <h2 className="t-section">How support works today</h2>
        <p className="t-small t-muted" style={{ marginTop: 6 }}>
          Travellers and hosts open a case with a description. There are no message threads yet: contact the person outside the app if needed,
          then record what you did in the resolution notes. There is no phone line or paid helpdesk tool.
        </p>
      </div>
      <CaseModal key={open?.id ?? 'none'} c={open} onClose={() => setPicked(null)} />
    </>
  );
}

function CaseModal({ c, onClose }: { c: SupportCase | null; onClose: () => void }) {
  const update = useAdminAction(api.updateSupport, ['support']);
  const toast = useToast();
  const [notes, setNotes] = useState(c?.resolutionNotes ?? '');
  useEffect(() => { setNotes(c?.resolutionNotes ?? ''); }, [c?.resolutionNotes]);
  const save = (patch: Parameters<typeof api.updateSupport>[1], msg: string) =>
    c && update.mutate([c.id, patch], { onSuccess: () => toast(msg) });

  return (
    <Modal open={!!c} title={c ? `${TYPE[c.type] ?? c.type} · ${STATUS[c.status].label}` : ''} onClose={onClose}
      footer={c ? <>
        {c.status === 'open' ? <Button kind="secondary" small busy={update.isPending} onClick={() => save({ assign_to_me: true, status: 'in_progress' }, 'Assigned to you.')}>Assign to me</Button> : null}
        {c.status === 'open' || c.status === 'in_progress'
          ? <Button small busy={update.isPending} disabled={notes.trim().length < 3} onClick={() => save({ status: 'resolved', resolution_notes: notes.trim() }, 'Marked as resolved.')}>Resolve</Button>
          : <>
              {c.status === 'resolved' ? <Button kind="secondary" small busy={update.isPending} onClick={() => save({ status: 'closed' }, 'Case closed.')}>Close case</Button> : null}
              <Button kind="secondary" small busy={update.isPending} onClick={() => save({ status: 'open' }, 'Case reopened.')}>Reopen</Button>
            </>}
      </> : null}>
      {c ? (
        <>
          <p className="t-caption">
            Opened by {c.openedBy.name ?? 'user'}{c.openedBy.role ? ` (${roleLabel[c.openedBy.role].toLowerCase()})` : ''} on {day(c.createdAt)}
            {c.bookingId ? ` · booking ${c.bookingId.slice(0, 8).toUpperCase()}` : ''}{c.assignee ? ` · assigned to ${c.assignee.name ?? 'an admin'}` : ''}
          </p>
          <div className="adm-card" style={{ marginTop: 12, background: '#FCFCFA', whiteSpace: 'pre-wrap' }}>{c.description || 'No description.'}</div>
          <label className="field" style={{ marginTop: 14 }}>
            <span className="label">Resolution notes (internal)</span>
            <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} placeholder="What was done, and what the person was told." />
          </label>
          {c.status === 'open' || c.status === 'in_progress' ? (
            <div style={{ marginTop: 8 }}>
              <Button kind="quiet" small busy={update.isPending} onClick={() => save({ resolution_notes: notes.trim() || null }, 'Notes saved.')}>Save notes only</Button>
            </div>
          ) : null}
          {update.error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{(update.error as Error).message}</Notice></div> : null}
        </>
      ) : null}
    </Modal>
  );
}
