'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useConfig, useSaveConfig } from '@/lib/api/hooks';
import type { AdminConfig, ConfigPatch } from '@/lib/api/types';
import { day } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { Button, Chip, ErrorState, Modal, Notice, Skeleton, useToast } from '@/components/ui';

/** A08 · Configuration: the platform_config settings the API reads. Each save is one key, checked by the server and written to the audit log. */
export default function ConfigurationPage() {
  const cfg = useConfig();
  const c = cfg.data;
  return (
    <>
      <PageHead title="Configuration" sub="Changes apply to the apps straight away and are written to the audit log." />
      {cfg.isError ? <div className="adm-card adm-section"><ErrorState error={cfg.error} onRetry={() => cfg.refetch()} /></div> : !c ? <div className="adm-section"><Skeleton rows={6} /></div> : (
        <>
          <Cities c={c} />
          <section className="adm-grid adm-section">
            <Requests c={c} />
            <Reels c={c} />
          </section>
          <Policy c={c} />
          <Fee c={c} />
          <p className="foot-note">Currencies: {c.currencies.join(', ') || '–'} (not editable here).</p>
        </>
      )}
    </>
  );
}

function Card({ title, sub, keyName, c, children }: { title: string; sub: string; keyName: string; c: AdminConfig; children: ReactNode }) {
  return (
    <div className="adm-card adm-section" style={{ marginTop: 0 }}>
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h2 className="t-section">{title}</h2>
        {c.updatedAt[keyName] ? <span className="t-caption">Last changed {day(c.updatedAt[keyName])}</span> : null}
      </div>
      <p className="t-small t-muted" style={{ marginTop: 4 }}>{sub}</p>
      <div style={{ marginTop: 14 }}>{children}</div>
    </div>
  );
}

function useSave() {
  const save = useSaveConfig();
  const toast = useToast();
  return {
    save: (patch: ConfigPatch, after?: () => void) => save.mutate(patch, { onSuccess: () => { toast('Saved. The apps use the new setting now.'); after?.(); } }),
    busy: save.isPending,
    error: save.error ? (save.error as Error).message : null,
  };
}

function Cities({ c }: { c: AdminConfig }) {
  const { save, busy, error } = useSave();
  const [cities, setCities] = useState(c.cities);
  const [name, setName] = useState('');
  useEffect(() => setCities(c.cities), [c.cities]);
  const dirty = JSON.stringify(cities) !== JSON.stringify(c.cities);
  const add = () => {
    const n = name.trim().replace(/\s+/g, ' ');
    if (n && !cities.some((x) => x.toLowerCase() === n.toLowerCase())) setCities([...cities, n]);
    setName('');
  };
  return (
    <div className="adm-section">
      <Card title="Cities" sub="The app offers these cities when a traveller sends a request. Removing a city doesn't touch existing requests or bookings." keyName="supported_cities" c={c}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {cities.map((x) => (
            <Chip key={x} on onClick={() => setCities(cities.filter((y) => y !== x))}>{x} <Icon name="close" /></Chip>
          ))}
          {cities.length === 0 ? <span className="t-small t-muted">No cities: travellers can&apos;t send requests.</span> : null}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 14 }}>
          <input className="input" style={{ maxWidth: 260 }} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} placeholder="Add a city, e.g. Swat" maxLength={60} />
          <Button kind="secondary" small onClick={add} disabled={!name.trim()}>Add</Button>
          <span className="grow" />
          {dirty ? <Button kind="quiet" small onClick={() => setCities(c.cities)}>Undo</Button> : null}
          <Button small disabled={!dirty || cities.length === 0} busy={busy} onClick={() => save({ key: 'supported_cities', value: { cities } })}>Save cities</Button>
        </div>
        {error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{error}</Notice></div> : null}
      </Card>
    </div>
  );
}

function NumberField({ label, value, onChange, min, max, suffix }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; suffix?: string }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <span className="input" style={{ maxWidth: 220 }}>
        <input type="number" min={min} max={max} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(Number(e.target.value))} style={{ border: 0, outline: 0, background: 'transparent', width: '100%', font: 'inherit' }} />
        {suffix ? <span className="t-muted">{suffix}</span> : null}
      </span>
    </label>
  );
}

function Requests({ c }: { c: AdminConfig }) {
  return (
    <Card title="Requests" sub="How long a new request stays open for hosts to send offers." keyName="request_expiry_hours" c={c}>
      <div className="row" style={{ gap: 12, alignItems: 'baseline' }}>
        <b style={{ fontSize: 22 }}>24 hours</b>
        <span className="t-caption">fixed in the API</span>
      </div>
      <p className="t-small t-muted" style={{ marginTop: 8 }}>
        The stored setting is {c.requestExpiryHours} hours, but the API currently gives every new request a fixed 24-hour window, so editing it here would have no effect.
      </p>
    </Card>
  );
}

function Reels({ c }: { c: AdminConfig }) {
  const { save, busy, error } = useSave();
  const [day, setDay] = useState(c.reels.maxUploadsPerDay);
  const [active, setActive] = useState(c.reels.maxActiveReelsPerProperty);
  useEffect(() => { setDay(c.reels.maxUploadsPerDay); setActive(c.reels.maxActiveReelsPerProperty); }, [c.reels]);
  const valid = Number.isInteger(day) && day >= 1 && day <= 500 && Number.isInteger(active) && active >= 1 && active <= 100;
  const dirty = day !== c.reels.maxUploadsPerDay || active !== c.reels.maxActiveReelsPerProperty;
  return (
    <Card title="Reels" sub="Upload limits for hosts. Length and file size limits are set on the server (see All reels)." keyName="reels" c={c}>
      <div className="stack" style={{ gap: 12 }}>
        <NumberField label="Uploads per host per day" value={day} onChange={setDay} min={1} max={500} />
        <NumberField label="Live videos per property" value={active} onChange={setActive} min={1} max={100} />
      </div>
      {!valid ? <p className="t-caption" style={{ marginTop: 6 }}>Use whole numbers (1–500 uploads, 1–100 videos).</p> : null}
      {error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{error}</Notice></div> : null}
      <div style={{ marginTop: 14 }}>
        <Button small disabled={!valid || !dirty} busy={busy} onClick={() => save({ key: 'reels', value: { max_uploads_per_day: day, max_active_reels_per_property: active } })}>Save</Button>
      </div>
    </Card>
  );
}

function Policy({ c }: { c: AdminConfig }) {
  const { save, busy, error } = useSave();
  const [text, setText] = useState(c.defaultCancellationPolicy);
  useEffect(() => setText(c.defaultCancellationPolicy), [c.defaultCancellationPolicy]);
  const t = text.trim();
  return (
    <div className="adm-section">
      <Card title="Default cancellation policy" sub="Used when a host sends an offer without choosing a policy." keyName="default_cancellation_policy" c={c}>
        <textarea className="input" aria-label="Default cancellation policy" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} />
        {error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{error}</Notice></div> : null}
        <div style={{ marginTop: 14 }}><Button small disabled={t.length < 10 || t === c.defaultCancellationPolicy} busy={busy} onClick={() => save({ key: 'default_cancellation_policy', value: { text: t } })}>Save</Button></div>
      </Card>
    </div>
  );
}

function Fee({ c }: { c: AdminConfig }) {
  const { save, busy, error } = useSave();
  const [editing, setEditing] = useState(false);
  const [percent, setPercent] = useState(c.platformFeePercent);
  const valid = Number.isFinite(percent) && percent >= 0 && percent <= 50;
  return (
    <div className="adm-section">
      <Card title="StayHail commission" sub="Deducted from the host's payout on each new booking. The traveller service fee is set separately on the server." keyName="platform_fee" c={c}>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <b style={{ fontSize: 22 }}>{c.platformFeePercent}%</b>
          <Button kind="secondary" small onClick={() => { setPercent(c.platformFeePercent); setEditing(true); }}>Change</Button>
        </div>
      </Card>
      <Modal open={editing} title="Change the commission?" onClose={() => setEditing(false)}
        footer={<>
          <Button kind="secondary" small onClick={() => setEditing(false)}>Cancel</Button>
          <Button small disabled={!valid || percent === c.platformFeePercent} busy={busy} onClick={() => save({ key: 'platform_fee', value: { percent } }, () => setEditing(false))}>Save commission</Button>
        </>}>
        <div className="stack" style={{ gap: 12, marginTop: 8 }}>
          <Notice tone="warm" icon="alert">This changes what StayHail deducts from host payouts on bookings created from now on. Existing bookings keep their amounts.</Notice>
          <NumberField label="Commission" value={percent} onChange={setPercent} min={0} max={50} suffix="%" />
          {error ? <Notice tone="error" icon="alert">{error}</Notice> : null}
        </div>
      </Modal>
    </div>
  );
}
