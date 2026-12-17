'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useReels } from '@/lib/api/hooks';
import type { AdminReel } from '@/lib/api/types';
import { day, duration } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, Empty, ErrorState, Modal, Photo, Seg, Skeleton, Switch, useToast } from '@/components/ui';

/** A02 · Published reels: show or hide each video on Explore. Also lists videos that were not approved. */
export default function PublishedReelsPage() {
  const [tab, setTab] = useState<'published' | 'rejected'>('published');
  const published = useReels('published');
  const rejected = useReels('rejected');
  const list = tab === 'published' ? published : rejected;
  const items = list.data?.items ?? [];
  const toggle = useAdminAction(api.setReelHidden, ['reels']);
  const toast = useToast();
  const [preview, setPreview] = useState<AdminReel | null>(null);

  return (
    <>
      <PageHead title="Published reels" sub={tab === 'published' ? 'Live on Explore now. Newest first.' : 'Videos sent back to hosts, with the reason they saw.'}>
        <Seg label="Show" value={tab} onChange={setTab} options={[
          { value: 'published', label: `Published${published.data ? ` · ${published.data.total ?? published.data.items.length}` : ''}` },
          { value: 'rejected', label: `Not approved${rejected.data ? ` · ${rejected.data.total ?? rejected.data.items.length}` : ''}` },
        ]} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={5} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="videos" title={tab === 'published' ? 'No published videos yet' : 'No rejected videos'} /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead>
                {tab === 'published'
                  ? <tr><th>Video</th><th>Property</th><th>Published</th><th className="num">Likes</th><th className="num">Saves</th><th>Shown on Explore</th><th /></tr>
                  : <tr><th>Video</th><th>Property</th><th>Sent</th><th>Reason the host saw</th><th /></tr>}
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="row" style={{ gap: 12 }}>
                        <Photo url={r.posterUrl} seed={r.id} tall quiet className="thumb-v" label={r.caption} />
                        <div><span className="t-strong">{r.caption}</span><span className="t-caption">{duration(r.durationSeconds)}</span></div>
                      </div>
                    </td>
                    <td>{r.property.name}<span className="t-caption">{r.property.city}</span></td>
                    {tab === 'published' ? (
                      <>
                        <td>{r.publishedAt ? day(r.publishedAt) : '–'}</td>
                        <td className="num">{r.likeCount.toLocaleString('en-US')}</td>
                        <td className="num">{r.saveCount.toLocaleString('en-US')}</td>
                        <td>
                          <label className="row" style={{ gap: 10 }}>
                            <Switch label={`Show "${r.caption}" on Explore`} checked={r.status === 'approved'} disabled={toggle.isPending}
                              onChange={(show) => toggle.mutate([r.id, !show], { onSuccess: () => toast(show ? 'Shown on Explore again.' : 'Hidden from Explore.') })} />
                            <span className="t-small">{r.status === 'approved' ? 'Shown' : 'Hidden'}</span>
                          </label>
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{day(r.createdAt)}</td>
                        <td style={{ maxWidth: 360 }}>{r.rejectionReason ?? '–'}</td>
                      </>
                    )}
                    <td className="act"><button type="button" className="row-link" onClick={() => setPreview(r)}>Preview</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="foot-note">Hiding a video takes it off Explore straight away. The host can see it's hidden, and you can show it again any time.</p>
      </div>
      <Modal open={!!preview} title={preview?.property.name ?? ''} onClose={() => setPreview(null)} footer={<Button kind="secondary" small onClick={() => setPreview(null)}>Close</Button>}>
        {preview ? (
          <div className="video-frame" style={{ margin: '12px auto 0' }}>
            {preview.videoUrl ? <video src={preview.videoUrl} poster={preview.posterUrl ?? undefined} controls autoPlay playsInline /> : (
              <><Photo url={preview.posterUrl} seed={preview.id} tall label={preview.caption} /><span className="note">No video file in demo data.</span></>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
