'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useReelStorage, useReels, type ReelTab } from '@/lib/api/hooks';
import type { AdminReel } from '@/lib/api/types';
import { bytes, day, duration } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, Empty, ErrorState, Modal, Notice, Photo, Seg, Skeleton, useToast } from '@/components/ui';

const TABS: { value: ReelTab; label: string; sub: string }[] = [
  { value: 'approved', label: 'Live', sub: 'Approved and shown in the Reels feed. Newest first.' },
  { value: 'rejected', label: 'Rejected', sub: 'Sent back to hosts, with the reason they saw.' },
  { value: 'processing', label: 'Processing', sub: 'Uploaded videos still being converted on the server.' },
  { value: 'failed', label: 'Failed', sub: 'Videos the server could not process. You can queue them again.' },
  { value: 'archived', label: 'Archived', sub: 'Removed from the feed by an admin or the host.' },
];

/** A02 · All reels: live, rejected, processing, failed and archived videos, with the actions the API supports. */
export default function PublishedReelsPage() {
  const [tab, setTab] = useState<ReelTab>('approved');
  const list = useReels(tab);
  const storage = useReelStorage();
  const items = list.data?.items ?? [];
  const archive = useAdminAction(api.archiveReel, ['reels']);
  const reprocess = useAdminAction(api.reprocessReel, ['reels']);
  const toast = useToast();
  const [preview, setPreview] = useState<AdminReel | null>(null);
  const [archiving, setArchiving] = useState<AdminReel | null>(null);
  const t = TABS.find((x) => x.value === tab)!;

  return (
    <>
      <PageHead title="All reels" sub={t.sub}>
        <Seg label="Show" value={tab} onChange={setTab} options={TABS.map((x) => ({ value: x.value, label: x.label }))} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={5} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="videos" title={`No ${t.label.toLowerCase()} videos`} /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead>
                <tr>
                  <th>Video</th><th>Property</th>
                  {tab === 'approved' ? <><th>Published</th><th className="num">Views</th><th className="num">Likes</th><th className="num">Saves</th></> : null}
                  {tab === 'rejected' ? <th>Reason the host saw</th> : null}
                  {tab === 'failed' ? <th>Error</th> : null}
                  {tab === 'processing' || tab === 'archived' ? <th>Sent</th> : null}
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="row" style={{ gap: 12 }}>
                        <Photo url={r.posterUrl} tall quiet className="thumb-v" label={r.caption || 'Video'} />
                        <div><span className="t-strong">{r.caption || 'No caption'}</span><span className="t-caption">{r.durationSeconds ? duration(r.durationSeconds) : '–'} · {r.host.name}</span></div>
                      </div>
                    </td>
                    <td>{r.property.name}<span className="t-caption">{r.property.city}</span></td>
                    {tab === 'approved' ? (
                      <>
                        <td>{r.publishedAt ? day(r.publishedAt) : '–'}</td>
                        <td className="num">{r.viewCount.toLocaleString('en-US')}</td>
                        <td className="num">{r.likeCount.toLocaleString('en-US')}</td>
                        <td className="num">{r.saveCount.toLocaleString('en-US')}</td>
                      </>
                    ) : null}
                    {tab === 'rejected' ? <td style={{ maxWidth: 360 }}>{r.rejectionReason ?? '–'}</td> : null}
                    {tab === 'failed' ? <td style={{ maxWidth: 360 }} className="t-small">{r.processingError ?? '–'}</td> : null}
                    {tab === 'processing' || tab === 'archived' ? <td>{day(r.createdAt)}</td> : null}
                    <td className="act">
                      {r.videoUrl ? <button type="button" className="row-link" onClick={() => setPreview(r)}>Preview</button> : null}
                      {tab === 'failed' ? (
                        <button type="button" className="row-link" disabled={reprocess.isPending}
                          onClick={() => reprocess.mutate([r.id], { onSuccess: () => toast('Queued for processing again.'), onError: (e) => toast((e as Error).message) })}>Process again</button>
                      ) : null}
                      {tab === 'approved' || tab === 'rejected' || tab === 'failed' ? (
                        <button type="button" className="row-link warn" onClick={() => setArchiving(r)}>Archive</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {storage.data ? (
          <p className="foot-note">
            Video storage on this server: {bytes(storage.data.totalBytes)} of {bytes(storage.data.quotaBytes)}
            {storage.data.freeDiskBytes !== null ? ` · ${bytes(storage.data.freeDiskBytes)} free on disk` : ''}
            {' '}· uploads up to {storage.data.limits.maxFileSizeMb} MB, {storage.data.limits.minDurationSeconds}–{storage.data.limits.maxDurationSeconds} seconds.
          </p>
        ) : null}
      </div>

      <Modal open={!!preview} title={preview?.property.name ?? ''} onClose={() => setPreview(null)} footer={<Button kind="secondary" small onClick={() => setPreview(null)}>Close</Button>}>
        {preview?.videoUrl ? (
          <div className="video-frame" style={{ margin: '12px auto 0' }}>
            <video src={preview.videoUrl} poster={preview.posterUrl ?? undefined} controls autoPlay playsInline />
          </div>
        ) : null}
      </Modal>

      <Modal open={!!archiving} title="Archive this video?" onClose={() => setArchiving(null)}
        footer={<>
          <Button kind="secondary" small onClick={() => setArchiving(null)}>Keep it</Button>
          <Button kind="danger" small busy={archive.isPending}
            onClick={() => archiving && archive.mutate([archiving.id], { onSuccess: () => { setArchiving(null); toast('Archived. It is no longer in the feed.'); } })}>Archive video</Button>
        </>}>
        {archiving ? (
          <div className="stack" style={{ gap: 12, marginTop: 8 }}>
            <p className="t-small">&ldquo;{archiving.caption || 'No caption'}&rdquo; · {archiving.property.name}</p>
            <Notice tone="warm" icon="alert">Archiving removes the video from the Reels feed straight away. There is no undo here; the host would need to upload it again.</Notice>
            {archive.error ? <Notice tone="error" icon="alert">{(archive.error as Error).message}</Notice> : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
