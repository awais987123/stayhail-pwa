'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useUsers } from '@/lib/api/hooks';
import type { AdminUser } from '@/lib/api/types';
import { day, phone, plural, roleLabel } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, Tag, useDebounced, useToast } from '@/components/ui';

type Filter = 'all' | 'traveller' | 'host' | 'idcheck';

function Verification({ u }: { u: AdminUser }) {
  if (!u.roles.includes('host')) return <Status>Email verified</Status>;
  switch (u.verificationStatus) {
    case 'verified': return <Status>Host verified</Status>;
    case 'pending': return <Status tone="warn">Check in progress</Status>;
    case 'rejected': return <Status tone="warn">Not accepted</Status>;
    default: return <Status tone="muted">No documents yet</Status>;
  }
}

/** A04 · Users: travellers and hosts, with their verification and account status. Newest 200 accounts. */
export default function UsersPage() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const list = useUsers(useDebounced(q.trim()), filter);
  const items = list.data?.items ?? [];
  const [open, setOpen] = useState<AdminUser | null>(null);
  const [suspending, setSuspending] = useState<AdminUser | null>(null);
  const update = useAdminAction(api.setUserStatus, ['users']);
  const toast = useToast();

  const travellers = items.filter((u) => u.roles.includes('traveller')).length;
  const hosts = items.filter((u) => u.roles.includes('host')).length;

  return (
    <>
      <PageHead title="Users" sub={list.data ? `${plural(travellers, 'traveller')} · ${plural(hosts, 'host')}${q || filter !== 'all' ? ' in this view' : ' (newest 200 accounts)'}` : ' '}>
        <SearchBox value={q} onChange={setQ} placeholder="Search name, email or phone" />
        <ChipGroup<Filter> label="Show" value={filter} onChange={setFilter} options={[
          { value: 'all', label: 'Everyone' }, { value: 'traveller', label: 'Travellers' }, { value: 'host', label: 'Hosts' }, { value: 'idcheck', label: 'Needs a check' },
        ]} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="users" title="No one matches" body="Try another name or email." /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Name</th><th>Role</th><th>Verification</th><th>Activity</th><th>Joined</th><th>Account</th><th /></tr></thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id}>
                    <td><span className="t-strong">{u.name ?? 'No name yet'}</span><span className="t-caption">{u.email ?? phone(u.phone)}</span></td>
                    <td><div className="row" style={{ gap: 6 }}>{u.roles.map((r) => <Tag key={r} tone="line">{roleLabel[r]}</Tag>)}</div></td>
                    <td><Verification u={u} /></td>
                    <td className="t-small">
                      {u.roles.includes('host') ? `${u.propertyName ?? 'No property yet'} · ${plural(u.hostBookingCount, 'booking')}` : `${plural(u.requestCount, 'request')} · ${plural(u.bookingCount, 'booking')}`}
                    </td>
                    <td>{day(u.createdAt)}</td>
                    <td>{u.status === 'active' ? <Status>Active</Status> : <Status tone="warn">Suspended</Status>}</td>
                    <td className="act">
                      {u.verificationStatus === 'pending'
                        ? <Link className="row-link" href="/verification" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Review</Link>
                        : <button type="button" className="row-link" onClick={() => setOpen(u)}>View</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!open} title={open?.name ?? 'User'} onClose={() => setOpen(null)}
        footer={open && !open.roles.includes('admin') ? (
          open.status === 'active'
            ? <Button kind="danger" small onClick={() => { setSuspending(open); setOpen(null); }}>Suspend account</Button>
            : <Button kind="secondary" small busy={update.isPending} onClick={() => update.mutate([open.id, 'active'], { onSuccess: () => { toast('Account restored.'); setOpen(null); } })}>Restore account</Button>
        ) : null}>
        {open ? (
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>Email</dt><dd>{open.email ?? '–'}</dd></div>
            <div><dt>Mobile number</dt><dd>{open.phone ? phone(open.phone) : 'Not added'}</dd></div>
            <div><dt>Role</dt><dd>{open.roles.map((r) => roleLabel[r]).join(' and ') || '–'}</dd></div>
            <div><dt>Verification</dt><dd><Verification u={open} /></dd></div>
            {open.roles.includes('host') ? <div><dt>Properties</dt><dd>{open.propertyName ?? 'No property yet'}{open.propertyCount > 1 ? ` and ${open.propertyCount - 1} more` : ''} · {plural(open.hostBookingCount, 'booking')}</dd></div> : null}
            {open.roles.includes('traveller') ? <div><dt>As a traveller</dt><dd>{plural(open.requestCount, 'request')} · {plural(open.bookingCount, 'booking')}</dd></div> : null}
            <div><dt>Joined</dt><dd>{day(open.createdAt)}</dd></div>
          </dl>
        ) : null}
      </Modal>

      <Modal open={!!suspending} title={`Suspend ${suspending?.name ?? 'this account'}?`} onClose={() => setSuspending(null)}
        footer={<>
          <Button kind="secondary" small onClick={() => setSuspending(null)}>Cancel</Button>
          <Button kind="danger" small busy={update.isPending}
            onClick={() => suspending && update.mutate([suspending.id, 'suspended'], { onSuccess: () => { setSuspending(null); toast('Account suspended.'); } })}>Suspend</Button>
        </>}>
        <div className="stack" style={{ gap: 12, marginTop: 8 }}>
          <p className="t-small">All their roles are suspended: they can&apos;t send requests or offers until you restore the account. The action is recorded in the audit log. You can restore the account at any time.</p>
          {update.error ? <Notice tone="error" icon="alert">{(update.error as Error).message}</Notice> : null}
        </div>
      </Modal>
    </>
  );
}
