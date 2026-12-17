'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useConfig, useDocumentUrl, useVerifications } from '@/lib/api/hooks';
import type { Verification } from '@/lib/api/types';
import { ago, day, kindLabel } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { Avatar, Button, ChipGroup, revealDetail, Empty, ErrorState, Notice, ReasonModal, Seg, Skeleton, Status, useToast } from '@/components/ui';

const DOC_LABEL: Record<string, string> = {
  cnic_front: 'CNIC, front', cnic_back: 'CNIC, back', ownership_proof: 'Proof of ownership', business_registration: 'Business registration',
};
const docLabel = (t: string) => DOC_LABEL[t] ?? t.replace(/_/g, ' ');
const CHECKS: Record<Verification['subject'], string[]> = {
  host: ["The name on the document matches the host's name", 'The document is clear and readable', "The document hasn't expired"],
  property: ['The document names this property or its address', 'The document is clear and readable', "The host's name matches the owner or manager on the document"],
};
const REASONS = ['Photo is blurry', 'Name does not match', 'Document has expired', 'Wrong document type', 'Only one side was sent'];
const who = (v: Verification) => v.host?.name ?? v.host?.email ?? v.property?.name ?? 'Host';

/** A03 · Verification: a person checks each host or property document before the "verified" badge appears. */
export default function VerificationPage() {
  const config = useConfig();
  const [city, setCity] = useState('');
  const [status, setStatus] = useState<'pending' | 'verified' | 'rejected'>('pending');
  const list = useVerifications(status, city || undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const selected = items.find((v) => v.id === selectedId) ?? items[0] ?? null;
  const cities = config.data?.cities ?? [];

  return (
    <>
      <PageHead title="Verification" sub={status === 'pending' ? `${items.length} waiting · oldest first · hosts see the result in the app` : 'Decisions already made, newest first.'}>
        <Seg label="Status" value={status} onChange={(v) => { setStatus(v); setSelectedId(null); }} options={[
          { value: 'pending', label: 'Waiting' }, { value: 'verified', label: 'Verified' }, { value: 'rejected', label: 'Rejected' },
        ]} />
        <ChipGroup label="City" value={city} onChange={setCity} options={[{ value: '', label: 'All cities' }, ...cities.map((c) => ({ value: c, label: c }))]} />
      </PageHead>
      <div className="pane pane-left adm-section">
        <div className="pane-list" role="listbox" aria-label="Verification documents">
          {list.isLoading ? <Skeleton rows={4} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
            <div className="adm-card"><Empty icon="shield" title={status === 'pending' ? 'No documents waiting' : 'Nothing here yet'} body={status === 'pending' ? 'When a host sends an ID or property document it appears here.' : undefined} /></div>
          ) : items.map((v) => (
            <button key={v.id} type="button" role="option" aria-selected={selected?.id === v.id} className={`adm-row${selected?.id === v.id ? ' on' : ''}`} onClick={() => { setSelectedId(v.id); revealDetail(); }}>
              <Avatar name={who(v)} />
              <div className="grow">
                <div className="t-small t-strong">{who(v)}</div>
                <div className="t-caption">{v.subject === 'host' ? 'Host ID' : 'Property'} · {docLabel(v.documentType)}{v.property ? ` · ${v.property.city}` : ''}</div>
              </div>
              <span className="t-caption">{ago(v.submittedAt).replace(' ago', '')}</span>
            </button>
          ))}
        </div>
        <div id="detail">{selected ? <Review key={selected.id} v={selected} onDone={() => setSelectedId(null)} /> : null}</div>
      </div>
    </>
  );
}

function Doc({ path, label }: { path: string | null; label: string }) {
  const url = useDocumentUrl(path);
  return (
    <div className="doc" style={{ flex: 1, minHeight: 220 }}>
      {/* Short-lived signed URL from the API for this admin only; never cached or optimised by Next. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url.data ? <img src={url.data} alt={label} style={{ objectFit: 'contain', background: '#F6F5F0' }} /> : (
        <span>{!path ? 'No file was attached' : url.isError ? `Couldn't open the document: ${(url.error as Error).message}` : 'Loading document…'}</span>
      )}
      {url.data ? <a href={url.data} target="_blank" rel="noreferrer" className="tag tag-white" style={{ position: 'absolute', right: 10, bottom: 10 }}>Open full size</a> : null}
    </div>
  );
}

function Review({ v, onDone }: { v: Verification; onDone: () => void }) {
  const toast = useToast();
  const checks = CHECKS[v.subject];
  const [ticks, setTicks] = useState<boolean[]>(checks.map(() => false));
  const [rejecting, setRejecting] = useState(false);
  const decide = useAdminAction(api.decideVerification, ['verifications', 'users']);
  const all = ticks.every(Boolean);
  const pending = v.status === 'pending';

  return (
    <div className="adm-card" style={{ padding: 24 }}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div>
          <h2 className="t-head">{who(v)}</h2>
          <p className="t-caption">
            {v.host?.email ? `${v.host.email} · ` : ''}{v.subject === 'host' ? 'host identity' : 'property'} document · sent {day(v.submittedAt)}
            {v.host?.joinedAt ? ` · joined ${day(v.host.joinedAt)}` : ''}
          </p>
        </div>
        {pending ? <Status tone="warn">Waiting</Status> : v.status === 'verified' ? <Status>Verified</Status> : <Status tone="muted">Rejected</Status>}
      </div>

      <h3 className="t-small t-strong" style={{ marginTop: 18 }}>{docLabel(v.documentType)}</h3>
      <div className="row" style={{ gap: 12, marginTop: 10 }}>
        <Doc path={v.documentPath} label={docLabel(v.documentType)} />
      </div>

      {v.property ? (
        <>
          <h3 className="t-small t-strong" style={{ marginTop: 20 }}>Property</h3>
          <div style={{ marginTop: 8 }}>
            <div className="t-small t-strong">{v.property.name}</div>
            <div className="t-caption">{v.property.address && v.property.address.toLowerCase().includes(v.property.city.toLowerCase()) ? v.property.address : [v.property.address, v.property.city].filter(Boolean).join(', ')} · {kindLabel[v.property.kind]?.toLowerCase() ?? v.property.kind}{v.property.sleeps ? ` · sleeps ${v.property.sleeps}` : ''}</div>
          </div>
        </>
      ) : null}

      {!pending ? (
        <div style={{ marginTop: 18 }}>
          <Notice tone={v.status === 'verified' ? 'info' : 'warm'} icon="info">
            {v.status === 'verified' ? 'Verified' : 'Rejected'}{v.decidedAt ? ` on ${day(v.decidedAt)}` : ''}{v.decisionReason ? `: ${v.decisionReason}` : '.'}
          </Notice>
        </div>
      ) : (
        <>
          <h3 className="t-small t-strong" style={{ marginTop: 20 }}>Check before approving</h3>
          <div className="stack" style={{ gap: 8, marginTop: 10 }} role="group" aria-label="Checks">
            {checks.map((c, i) => (
              <button key={c} type="button" role="checkbox" aria-checked={ticks[i]} className={`check${ticks[i] ? ' on' : ''}`} onClick={() => setTicks(ticks.map((t, j) => (j === i ? !t : t)))}>
                <span className="tick"><Icon name="check" strokeWidth={2.4} /></span>{c}
              </button>
            ))}
          </div>
          {decide.error && !rejecting ? <div style={{ marginTop: 12 }}><Notice tone="error" icon="alert">{(decide.error as Error).message}</Notice></div> : null}
          <div className="row" style={{ gap: 10, marginTop: 18 }}>
            <Button grow disabled={!all} busy={decide.isPending && !rejecting} onClick={() => decide.mutate([v.id, true, null], { onSuccess: () => { toast('Document verified.'); onDone(); } })}>Approve</Button>
            <Button grow kind="danger" onClick={() => setRejecting(true)}>Reject</Button>
          </div>
          {!all ? <p className="t-caption" style={{ marginTop: 8 }}>Tick all three checks to approve.</p> : null}
        </>
      )}

      <ReasonModal open={rejecting} title="Reject this document?" intro="The host sees this reason and can send a new document."
        presets={REASONS} confirm="Reject" busy={decide.isPending} error={decide.error ? (decide.error as Error).message : null}
        onCancel={() => setRejecting(false)}
        onConfirm={(reason) => decide.mutate([v.id, false, reason], { onSuccess: () => { setRejecting(false); toast('Rejected. The host can see why.'); onDone(); } })} />
    </div>
  );
}
