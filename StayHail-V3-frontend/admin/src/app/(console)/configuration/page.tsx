'use client';

import { useMemo, useState } from 'react';
import { useConfig, useSaveConfig } from '@/lib/api/hooks';
import type { AdminConfig } from '@/lib/api/types';
import { PageHead } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { Button, Chip, ErrorState, Modal, Notice, Skeleton, Switch, useToast } from '@/components/ui';

type Draft = {
  cities: AdminConfig['cities'];
  limitOn: boolean;
  limitMinutes: number;
  maxOffersOn: boolean;
  maxOffers: number;
  minSeconds: number;
  maxSeconds: number;
};

const toDraft = (c: AdminConfig): Draft => ({
  cities: c.cities.map((x) => ({ ...x })),
  limitOn: c.requestTimeLimitMinutes !== null,
  limitMinutes: c.requestTimeLimitMinutes ?? 120,
  maxOffersOn: c.maxOffersPerRequest !== null,
  maxOffers: c.maxOffersPerRequest ?? 10,
  minSeconds: c.video.minSeconds,
  maxSeconds: c.video.maxSeconds,
});

/** A08 · Configuration. Changes reach the apps straight away and are written to the audit log. Fees are not configurable: StayHail is free. */
export default function ConfigurationPage() {
  const cfg = useConfig();
  const save = useSaveConfig();
  const toast = useToast();
  const [edited, setEdited] = useState<Draft | null>(null);
  const [adding, setAdding] = useState(false);
  const [newCity, setNewCity] = useState({ name: '', region: '' });

  const saved = useMemo(() => (cfg.data ? toDraft(cfg.data) : null), [cfg.data]);
  const draft = edited ?? saved;
  const dirty = !!edited && JSON.stringify(edited) !== JSON.stringify(saved);
  const set = (p: Partial<Draft>) => setEdited((d) => {
    const cur = d ?? saved;
    return cur ? { ...cur, ...p } : d;
  });
  const videoError = draft && (draft.minSeconds < 1 || draft.maxSeconds <= draft.minSeconds) ? 'The longest length must be more than the shortest.' : null;

  const submit = () => {
    if (!draft || videoError) return;
    save.mutate({
      cities: draft.cities.map(({ id, name, region, open }) => ({ id: id || undefined, name, region, open })),
      requestTimeLimitMinutes: draft.limitOn ? draft.limitMinutes : null,
      maxOffersPerRequest: draft.maxOffersOn ? draft.maxOffers : null,
      video: { minSeconds: draft.minSeconds, maxSeconds: draft.maxSeconds },
    }, { onSuccess: () => { setEdited(null); toast('Saved. The apps use the new settings now.'); } });
  };

  return (
    <>
      <PageHead title="Configuration" sub="Changes apply to the apps straight away and are written to the audit log.">
        {dirty ? <Button kind="ghost" small onClick={() => setEdited(null)}>Undo changes</Button> : null}
        <Button small busy={save.isPending} disabled={!dirty || !!videoError} onClick={submit}>Save changes</Button>
      </PageHead>
      {save.error ? <div className="adm-section"><Notice tone="error" icon="alert">{(save.error as Error).message}</Notice></div> : null}
      {cfg.isError ? <div className="adm-card adm-section"><ErrorState error={cfg.error} onRetry={() => cfg.refetch()} /></div> : !draft ? <div className="adm-section"><Skeleton rows={6} /></div> : (
        <section className="adm-grid adm-section" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          <div className="adm-card">
            <h2 className="t-section">Cities open for requests</h2>
            <p className="t-caption" style={{ marginTop: 2 }}>Travellers can only send requests to open cities. Tap a city to open or close it.</p>
            <div className="adm-tools" style={{ marginTop: 14 }}>
              {draft.cities.map((c, i) => (
                <Chip key={c.id ?? c.name} on={c.open} onClick={() => set({ cities: draft.cities.map((x, j) => (j === i ? { ...x, open: !x.open } : x)) })}>{c.name}</Chip>
              ))}
              <button type="button" className="chip" onClick={() => setAdding(true)}><Icon name="plus" />Add city</button>
            </div>
          </div>

          <div className="adm-card">
            <h2 className="t-section">Requests and offers</h2>
            <div className="set-row" style={{ marginTop: 6 }}>
              <div><div className="t-small t-strong">Reply time limit for hosts</div><div className="t-caption">{draft.limitOn ? 'Requests close for new offers after this time. Travellers see a countdown.' : 'Off: requests stay open until the traveller chooses.'}</div></div>
              <Switch label="Reply time limit" checked={draft.limitOn} onChange={(v) => set({ limitOn: v })} />
            </div>
            {draft.limitOn ? (
              <div className="set-row">
                <label className="t-small" htmlFor="limit">Minutes</label>
                <input id="limit" className="inline-input num-input" type="number" min={15} max={10080} step={15} value={draft.limitMinutes} onChange={(e) => set({ limitMinutes: Math.max(15, Number(e.target.value) || 15) })} />
              </div>
            ) : null}
            <div className="set-row">
              <div><div className="t-small t-strong">Most offers per request</div><div className="t-caption">Stops a request filling up with offers</div></div>
              <div className="row" style={{ gap: 10 }}>
                {draft.maxOffersOn ? <input aria-label="Most offers per request" className="inline-input num-input" type="number" min={1} max={50} value={draft.maxOffers} onChange={(e) => set({ maxOffers: Math.max(1, Number(e.target.value) || 1) })} /> : <span className="t-small t-muted">No limit</span>}
                <Switch label="Limit offers per request" checked={draft.maxOffersOn} onChange={(v) => set({ maxOffersOn: v })} />
              </div>
            </div>
          </div>

          <div className="adm-card">
            <h2 className="t-section">Videos</h2>
            <div className="set-row" style={{ marginTop: 6 }}>
              <div><div className="t-small t-strong">Length allowed</div><div className="t-caption">Hosts see this limit when they upload</div></div>
              <div className="row" style={{ gap: 6 }}>
                <input aria-label="Shortest video in seconds" className="inline-input num-input" style={{ width: 64 }} type="number" min={1} max={60} value={draft.minSeconds} onChange={(e) => set({ minSeconds: Number(e.target.value) || 0 })} />
                <span className="t-muted">–</span>
                <input aria-label="Longest video in seconds" className="inline-input num-input" style={{ width: 64 }} type="number" min={2} max={60} value={draft.maxSeconds} onChange={(e) => set({ maxSeconds: Number(e.target.value) || 0 })} />
                <span className="t-small">sec</span>
              </div>
            </div>
            {videoError ? <p className="error-text" style={{ marginTop: 6 }}>{videoError}</p> : null}
            <div className="set-row">
              <div><div className="t-small t-strong">Checked by a person before going live</div><div className="t-caption">Required. Can't be turned off.</div></div>
              <Switch label="Checked by a person before going live" checked disabled onChange={() => undefined} />
            </div>
          </div>

          <div className="adm-card">
            <h2 className="t-section">Sign-in</h2>
            <div className="set-row" style={{ marginTop: 6 }}><div><div className="t-small t-strong">Code length</div><div className="t-caption">Sent by SMS to the mobile number</div></div><b>{cfg.data!.signIn.codeLength} digits</b></div>
            <div className="set-row"><div><div className="t-small t-strong">Wait before a new code</div><div className="t-caption">Stops repeated requests</div></div><b>{cfg.data!.signIn.resendSeconds} sec</b></div>
            <p className="t-caption" style={{ marginTop: 8 }}>Set on the server.</p>
          </div>

          <div className="adm-card">
            <h2 className="t-section">Fees</h2>
            <div className="set-row" style={{ marginTop: 6 }}><div><div className="t-small t-strong">Traveller fee</div><div className="t-caption">Nothing is added to any price</div></div><b>None</b></div>
            <div className="set-row"><div><div className="t-small t-strong">Host fee</div><div className="t-caption">On offers or bookings</div></div><b>None</b></div>
            <p className="t-caption" style={{ marginTop: 8 }}>StayHail is free for travellers and hosts, so there are no fee settings here.</p>
          </div>
        </section>
      )}

      <Modal open={adding} title="Add a city" onClose={() => setAdding(false)}
        footer={<>
          <Button kind="secondary" small onClick={() => setAdding(false)}>Cancel</Button>
          <Button small disabled={newCity.name.trim().length < 2 || newCity.region.trim().length < 2} onClick={() => {
            if (!draft) return;
            set({ cities: [...draft.cities, { id: '', name: newCity.name.trim(), region: newCity.region.trim(), open: true }] });
            setNewCity({ name: '', region: '' }); setAdding(false);
          }}>Add</Button>
        </>}>
        <p className="t-small t-muted">The city opens for requests when you save.</p>
        <div className="stack" style={{ gap: 12, marginTop: 14 }}>
          <label className="field"><span className="label">City</span><input className="input" value={newCity.name} onChange={(e) => setNewCity({ ...newCity, name: e.target.value })} placeholder="e.g. Swat" /></label>
          <label className="field"><span className="label">Province or region</span><input className="input" value={newCity.region} onChange={(e) => setNewCity({ ...newCity, region: e.target.value })} placeholder="e.g. Khyber Pakhtunkhwa" /></label>
        </div>
      </Modal>
    </>
  );
}
