'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { api } from '@/lib/api';
import type { PlatformConfigRow } from '@/types/database';

export default function ConfigPage() {
  const [rows, setRows] = useState<Record<string, PlatformConfigRow>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const load = async () => {
    const data = await api<PlatformConfigRow[]>('GET', '/admin/config').catch(() => []);
    const byKey: Record<string, PlatformConfigRow> = {};
    for (const row of data) byKey[row.key] = row;
    setRows(byKey);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (key: string, value: Record<string, unknown>) => {
    setBusy(key);
    const ok = await api('PUT', `/admin/config/${key}`, { value }).then(() => true, () => false);
    if (ok) {
      await load();
      setSavedAt(key);
      setTimeout(() => setSavedAt(null), 1500);
    }
    setBusy(null);
  };

  const feePercent = (rows.platform_fee?.value.percent as number) ?? '';
  const expiryHours = (rows.request_expiry_hours?.value.hours as number) ?? '';
  const cities = ((rows.supported_cities?.value.cities as string[]) ?? []).join(', ');
  const currencies = ((rows.supported_currencies?.value.currencies as string[]) ?? []).join(', ');
  const policyText = (rows.default_cancellation_policy?.value.text as string) ?? '';

  const [feeDraft, setFeeDraft] = useState('');
  const [expiryDraft, setExpiryDraft] = useState('');
  const [citiesDraft, setCitiesDraft] = useState('');
  const [currenciesDraft, setCurrenciesDraft] = useState('');
  const [policyDraft, setPolicyDraft] = useState('');

  useEffect(() => setFeeDraft(String(feePercent)), [feePercent]);
  useEffect(() => setExpiryDraft(String(expiryHours)), [expiryHours]);
  useEffect(() => setCitiesDraft(cities), [cities]);
  useEffect(() => setCurrenciesDraft(currencies), [currencies]);
  useEffect(() => setPolicyDraft(policyText), [policyText]);

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Payments &amp; fees</h1>
      <p className="mt-1 text-sm text-secondary-text">
        Platform configuration. New requests/offers pick these up immediately; nothing here is retroactive.
      </p>

      <div className="mt-6 max-w-xl space-y-6">
        <ConfigRow title="Platform fee" saved={savedAt === 'platform_fee'}>
          <div className="flex items-center gap-2">
            <Input type="number" min={0} max={100} value={feeDraft} onChange={(e) => setFeeDraft(e.target.value)} className="w-28" />
            <span className="text-sm text-secondary-text">% deducted from the host&apos;s payout</span>
            <Button loading={busy === 'platform_fee'} onClick={() => save('platform_fee', { percent: Number(feeDraft) })}>
              Save
            </Button>
          </div>
        </ConfigRow>

        <ConfigRow title="Request response window" saved={savedAt === 'request_expiry_hours'}>
          <div className="flex items-center gap-2">
            <Input type="number" min={1} value={expiryDraft} onChange={(e) => setExpiryDraft(e.target.value)} className="w-28" />
            <span className="text-sm text-secondary-text">
              hours (informational only in this pass — the mobile app&apos;s request-creation code has its own 24h constant; wire this
              value through before relying on it)
            </span>
            <Button
              loading={busy === 'request_expiry_hours'}
              onClick={() => save('request_expiry_hours', { hours: Number(expiryDraft) })}
            >
              Save
            </Button>
          </div>
        </ConfigRow>

        <ConfigRow title="Supported cities" saved={savedAt === 'supported_cities'}>
          <div className="flex items-center gap-2">
            <Input value={citiesDraft} onChange={(e) => setCitiesDraft(e.target.value)} placeholder="Murree, Hunza, Skardu" />
            <Button
              loading={busy === 'supported_cities'}
              onClick={() => save('supported_cities', { cities: citiesDraft.split(',').map((c) => c.trim()).filter(Boolean) })}
            >
              Save
            </Button>
          </div>
        </ConfigRow>

        <ConfigRow title="Supported currencies" saved={savedAt === 'supported_currencies'}>
          <div className="flex items-center gap-2">
            <Input value={currenciesDraft} onChange={(e) => setCurrenciesDraft(e.target.value)} placeholder="PKR" />
            <Button
              loading={busy === 'supported_currencies'}
              onClick={() =>
                save('supported_currencies', { currencies: currenciesDraft.split(',').map((c) => c.trim()).filter(Boolean) })
              }
            >
              Save
            </Button>
          </div>
        </ConfigRow>

        <ConfigRow title="Default cancellation policy text" saved={savedAt === 'default_cancellation_policy'}>
          <div className="space-y-2">
            <Textarea rows={3} value={policyDraft} onChange={(e) => setPolicyDraft(e.target.value)} />
            <Button loading={busy === 'default_cancellation_policy'} onClick={() => save('default_cancellation_policy', { text: policyDraft })}>
              Save
            </Button>
          </div>
        </ConfigRow>
      </div>
    </div>
  );
}

function ConfigRow({ title, saved, children }: { title: string; saved: boolean; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold text-ink">{title}</h2>
        {saved ? <span className="text-xs font-medium text-success">Saved</span> : null}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}
