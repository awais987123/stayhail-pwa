'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useConfig, useReels } from '@/lib/api/hooks';
import type { AdminReel } from '@/lib/api/types';
import { ago, duration } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { Button, ChipGroup, revealDetail, Empty, ErrorState, Notice, Photo, ReasonModal, Skeleton, useToast } from '@/components/ui';

const REASONS = ['Too dark to see the rooms', 'Shaky or blurry', 'Not this property', 'Phone number or price in the video', 'Outside the allowed length'];

/** A01 · Videos to review. Oldest first; the host sees the result in their Videos tab. */
export default function ReelsReviewPage() {
  const config = useConfig();
  const [city, setCity] = useState('');
  const list = useReels('pending', city || undefined);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const selected = items.find((r) => r.id === selectedId) ?? items[0] ?? null;

  const cities = (config.data?.cities ?? []).filter((c) => c.open);
  const total = list.data?.total ?? items.length;

  return (
    <>
      <PageHead title="Videos to review" sub={`${total} waiting · oldest first · hosts see the result in their Videos tab`}>
        <ChipGroup label="City" value={city} onChange={setCity} options={[{ value: '', label: 'All cities' }, ...cities.map((c) => ({ value: c.name, label: c.name }))]} />
      </PageHead>
      <div className="pane adm-section">
        <div className="pane-list" role="listbox" aria-label="Videos waiting for review">
          {list.isLoading ? <Skeleton rows={4} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
            <div className="adm-card"><Empty title="All caught up" body="No videos are waiting. New uploads appear here after they finish processing." /></div>
          ) : items.map((r) => (
            <button key={r.id} type="button" role="option" aria-selected={selected?.id === r.id} className={`adm-row${selected?.id === r.id ? ' on' : ''}`} onClick={() => { setSelectedId(r.id); revealDetail(); }}>
              <Photo url={r.posterUrl} seed={r.id} tall quiet className="thumb-v" label={r.caption} />
              <div className="grow">
                <div className="t-small t-strong">{r.property.name}</div>
                <div className="t-caption">{r.host.name} · {r.property.city}</div>
                <div className="t-small" style={{ marginTop: 2 }}>"{r.caption}"</div>
              </div>
              <div className="stack" style={{ alignItems: 'flex-end', gap: 6 }}>
                <span className="t-caption">{ago(r.createdAt)}</span>
                <span className="pill-time">{duration(r.durationSeconds)}</span>
              </div>
            </button>
          ))}
        </div>
        <div className="pane-detail" id="detail">
          {selected ? <ReelReview key={selected.id} reel={selected} limits={config.data?.video} onDone={() => setSelectedId(null)} /> : null}
        </div>
      </div>
    </>
  );
}

function ReelReview({ reel, limits, onDone }: { reel: AdminReel; limits?: { minSeconds: number; maxSeconds: number }; onDone: () => void }) {
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const approve = useAdminAction(api.approveReel, ['reels']);
  const reject = useAdminAction(api.rejectReel, ['reels']);
  const outside = limits && (reel.durationSeconds < limits.minSeconds || reel.durationSeconds > limits.maxSeconds);

  return (
    <div className="adm-card">
      <div className="video-frame">
        {reel.videoUrl ? (
          <video src={reel.videoUrl} poster={reel.posterUrl ?? undefined} controls playsInline preload="metadata" aria-label={`Video: ${reel.caption}`} />
        ) : (
          <>
            <Photo url={reel.posterUrl} seed={reel.id} tall label={reel.caption} />
            <span className="note">No video file in demo data. With the API connected the host's video plays here.</span>
          </>
        )}
      </div>
      <dl className="dl" style={{ marginTop: 18 }}>
        <div><dt>Property</dt><dd className="t-strong">{reel.property.name}</dd><dd className="t-caption">{reel.property.area}, {reel.property.city}</dd></div>
        <div><dt>Host</dt><dd>{reel.host.name}</dd>
          <dd>{reel.host.verificationStatus === 'verified' ? <span className="verified" style={{ fontSize: 13 }}><Icon name="shield" />ID verified</span> : <span className="t-caption">ID not verified yet</span>}</dd></div>
        <div><dt>Caption</dt><dd>{reel.caption}</dd></div>
        <div><dt>Length</dt><dd>{duration(reel.durationSeconds)} · sent {ago(reel.createdAt).toLowerCase()}</dd></div>
      </dl>
      {outside ? <div style={{ marginTop: 14 }}><Notice tone="warm" icon="alert">This video is {reel.durationSeconds} seconds. The allowed length is {limits!.minSeconds}–{limits!.maxSeconds} seconds.</Notice></div> : null}
      {approve.error ? <div style={{ marginTop: 14 }}><Notice tone="error" icon="alert">{(approve.error as Error).message}</Notice></div> : null}
      <div className="row" style={{ gap: 10, marginTop: 18 }}>
        <Button busy={approve.isPending} onClick={() => approve.mutate([reel.id], { onSuccess: () => { toast('Approved. It is now live on Explore.'); onDone(); } })}>Approve</Button>
        <Button kind="danger" onClick={() => setRejecting(true)}>Reject</Button>
      </div>
      <ReasonModal open={rejecting} title="Reject this video?" intro={`${reel.host.name} will see this reason in their Videos tab and can upload a new version.`}
        presets={REASONS} confirm="Reject video" busy={reject.isPending} error={reject.error ? (reject.error as Error).message : null}
        onCancel={() => setRejecting(false)}
        onConfirm={(reason) => reject.mutate([reel.id, reason], { onSuccess: () => { setRejecting(false); toast('Rejected. The host can see why.'); onDone(); } })} />
    </div>
  );
}
