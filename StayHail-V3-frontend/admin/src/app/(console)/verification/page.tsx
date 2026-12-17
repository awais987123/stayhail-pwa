'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useConfig, useVerifications } from '@/lib/api/hooks';
import type { Verification } from '@/lib/api/types';
import { ago, day, kindLabel, phone } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { Avatar, Button, ChipGroup, revealDetail, Empty, ErrorState, Notice, Photo, ReasonModal, Skeleton, Status, useToast } from '@/components/ui';

const CHECKS = ["Name on the CNIC matches the host's name", 'Both sides are clear and readable', "The CNIC hasn't expired"];
const REASONS = ['Photo is blurry', 'Name does not match', 'CNIC has expired', 'Only one side was sent'];

/** A03 · Property verification: a person checks each host's CNIC before the "ID verified" badge appears. */
export default function VerificationPage() {
  const config = useConfig();
  const [city, setCity] = useState('');
  const list = useVerifications('pending', city || undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const selected = items.find((v) => v.id === selectedId) ?? items[0] ?? null;
  const cities = (config.data?.cities ?? []).filter((c) => c.open);

  return (
    <>
      <PageHead title="Property verification" sub={`${list.data?.total ?? items.length} waiting · oldest first · hosts see the result in the app`}>
        <ChipGroup label="City" value={city} onChange={setCity} options={[{ value: '', label: 'All cities' }, ...cities.map((c) => ({ value: c.name, label: c.name }))]} />
      </PageHead>
      <div className="pane pane-left adm-section">
        <div className="pane-list" role="listbox" aria-label="Hosts waiting for an ID check">
          {list.isLoading ? <Skeleton rows={4} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
            <div className="adm-card"><Empty icon="shield" title="No ID checks waiting" body="When a host sends their CNIC it appears here." /></div>
          ) : items.map((v) => (
            <button key={v.id} type="button" role="option" aria-selected={selected?.id === v.id} className={`adm-row${selected?.id === v.id ? ' on' : ''}`} onClick={() => { setSelectedId(v.id); revealDetail(); }}>
              <Avatar name={v.host.name} />
              <div className="grow">
                <div className="t-small t-strong">{v.host.name}</div>
                <div className="t-caption">{v.property ? `${v.property.name} · ${v.property.city}` : 'No property yet'}</div>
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

function Doc({ url, label }: { url: string | null; label: string }) {
  return (
    <div className="doc" style={{ flex: 1, minHeight: 150 }}>
      {/* Signed, admin-only URLs from the API: shown as-is, never optimised or cached by Next. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={label} /> : <span>{label}<br />shown to admins only</span>}
    </div>
  );
}

function Review({ v, onDone }: { v: Verification; onDone: () => void }) {
  const toast = useToast();
  const [ticks, setTicks] = useState<boolean[]>(CHECKS.map(() => false));
  const [rejecting, setRejecting] = useState(false);
  const approve = useAdminAction(api.approveVerification, ['verifications', 'users']);
  const reject = useAdminAction(api.rejectVerification, ['verifications', 'users']);
  const all = ticks.every(Boolean);

  return (
    <div className="adm-card" style={{ padding: 24 }}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div>
          <h2 className="t-head">{v.host.name}</h2>
          <p className="t-caption">{phone(v.host.phone)} · phone verified by sign-in code · joined {day(v.host.joinedAt)}</p>
        </div>
        <Status tone="warn">ID check in progress</Status>
      </div>

      <h3 className="t-small t-strong" style={{ marginTop: 18 }}>CNIC photos sent by the host</h3>
      {!v.cnicFrontUrl && !v.cnicBackUrl ? <p className="t-caption" style={{ marginTop: 4 }}>Demo data has no CNIC images. With the API connected, the photos the host uploaded appear here.</p> : null}
      <div className="row" style={{ gap: 12, marginTop: 10 }}>
        <Doc url={v.cnicFrontUrl} label="Front of CNIC" />
        <Doc url={v.cnicBackUrl} label="Back of CNIC" />
      </div>

      {v.property ? (
        <>
          <h3 className="t-small t-strong" style={{ marginTop: 20 }}>Property</h3>
          <div className="row" style={{ gap: 14, marginTop: 10 }}>
            <Photo url={v.property.photoUrl} seed={v.property.id} quiet className="thumb-sq" label={v.property.name} />
            <div className="grow">
              <div className="t-small t-strong">{v.property.name}</div>
              <div className="t-caption">{v.property.area}, {v.property.city} · {kindLabel[v.property.kind].toLowerCase()}{v.property.sleeps ? ` · sleeps ${v.property.sleeps}` : ''}</div>
            </div>
          </div>
        </>
      ) : null}

      <h3 className="t-small t-strong" style={{ marginTop: 20 }}>Check before approving</h3>
      <div className="stack" style={{ gap: 8, marginTop: 10 }} role="group" aria-label="Checks">
        {CHECKS.map((c, i) => (
          <button key={c} type="button" role="checkbox" aria-checked={ticks[i]} className={`check${ticks[i] ? ' on' : ''}`} onClick={() => setTicks(ticks.map((t, j) => (j === i ? !t : t)))}>
            <span className="tick"><Icon name="check" strokeWidth={2.4} /></span>{c}
          </button>
        ))}
      </div>
      {approve.error ? <div style={{ marginTop: 12 }}><Notice tone="error" icon="alert">{(approve.error as Error).message}</Notice></div> : null}
      <div className="row" style={{ gap: 10, marginTop: 18 }}>
        <Button grow disabled={!all} busy={approve.isPending} onClick={() => approve.mutate([v.id], { onSuccess: () => { toast(`${v.host.name} is now ID verified.`); onDone(); } })}>Verify host</Button>
        <Button grow kind="danger" onClick={() => setRejecting(true)}>Can't verify</Button>
      </div>
      {!all ? <p className="t-caption" style={{ marginTop: 8 }}>Tick all three checks to verify.</p> : null}

      <ReasonModal open={rejecting} title="Can't verify this host?" intro={`${v.host.name} will see this reason and can send new photos. Their place can still get requests.`}
        presets={REASONS} confirm="Send reason" busy={reject.isPending} error={reject.error ? (reject.error as Error).message : null}
        onCancel={() => setRejecting(false)}
        onConfirm={(reason) => reject.mutate([v.id, reason], { onSuccess: () => { setRejecting(false); toast('Sent. The host can see why.'); onDone(); } })} />
    </div>
  );
}
