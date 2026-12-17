'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useUsers } from '@/lib/api/hooks';
import type { AdminUser } from '@/lib/api/types';
import { day, phone, plural, roleLabel } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, ChipGroup, Empty, ErrorState, Modal, ReasonModal, SearchBox, Skeleton, Status, Tag, useDebounced, useToast } from '@/components/ui';

type Filter = 'all' | 'traveller' | 'host' | 'idcheck';

function Verification({ u }: { u: AdminUser }) {
  if (!u.roles.includes('host')) return <Status>Phone verified</Status>;
  switch (u.verificationStatus) {
    case 'verified': return <Status>ID verified</Status>;
    case 'pending': return <Status tone="warn">ID check in progress</Status>;
    case 'rejected': return <Status tone="warn">ID not accepted</Status>;
    default: return <Status tone="muted">No ID sent yet</Status>;
  }
}

/** A04 · Users: travellers and hosts, with their verification and account status. */
export default function UsersPage() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const list = useUsers(useDebounced(q.trim()), filter);
  const items = list.data?.items ?? [];
  const [open, setOpen] = useState<AdminUser | null>(null);
  const [suspending, setSuspending] = useState<AdminUser | null>(null);
  const update = useAdminAction(api.updateUser, ['users']);
  const toast = useToast();

  const travellers = items.filter((u) => u.roles.includes('traveller')).length;
  const hosts = items.filter((u) => u.roles.includes('host')).length;

  return (
    <>
      <PageHead title="Users" sub={list.data ? `${plural(travellers, 'traveller')} · ${plural(hosts, 'host')}${q || filter !== 'all' ? ' in this view' : ''}` : ' '}>
        <SearchBox value={q} onChange={setQ} placeholder="Search name or phone" />
        <ChipGroup<Filter> label="Show" value={filter} onChange={setFilter} options={[
          { value: 'all', label: 'Everyone' }, { value: 'traveller', label: 'Travellers' }, { value: 'host', label: 'Hosts' }, { value: 'idcheck', label: 'Needs ID check' },
        ]} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="users" title="No one matches" body="Try another name or number." /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Name</th><th>Role</th><th>Verification</th><th>Activity</th><th>Joined</th><th>Account</th><th /></tr></thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id}>
                    <td><span className="t-strong">{u.name ?? 'No name yet'}</span><span className="t-caption">{phone(u.phone)}</span></td>
                    <td><div className="row" style={{ gap: 6 }}>{u.roles.filter((r) => r !== 'admin').map((r) => <Tag key={r} tone="line">{roleLabel[r]}</Tag>)}</div></td>
                    <td><Verification u={u} /></td>
                    <td className="t-small">{u.roles.includes('host') ? (u.propertyName ?? 'No property yet') : `${plural(u.requestCount, 'request')} · ${plural(u.bookingCount, 'booking')}`}</td>
                    <td>{day(u.createdAt)}</td>
                    <td>{u.status === 'active' ? <Status>Active</Status> : <Status tone="warn">Suspended</Status>}</td>
                    <td className="act">
                      {u.verificationStatus === 'pending'
                        ? <Link className="row-link" href="/verification" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Review ID</Link>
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
        footer={open ? (
          open.status === 'active'
            ? <Button kind="danger" small onClick={() => { setSuspending(open); setOpen(null); }}>Suspend account</Button>
            : <Button kind="secondary" small busy={update.isPending} onClick={() => update.mutate([open.id, { status: 'active' }], { onSuccess: () => { toast('Account restored.'); setOpen(null); } })}>Restore account</Button>
        ) : null}>
        {open ? (
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>Phone</dt><dd>{phone(open.phone)}</dd></div>
            <div><dt>Role</dt><dd>{open.roles.filter((r) => r !== 'admin').map((r) => roleLabel[r]).join(' and ')}</dd></div>
            <div><dt>Verification</dt><dd><Verification u={open} /></dd></div>
            {open.roles.includes('host') ? <div><dt>Property</dt><dd>{open.propertyName ?? 'No property yet'}</dd></div> : null}
            {open.roles.includes('traveller') ? <div><dt>Activity</dt><dd>{plural(open.requestCount, 'request')} · {plural(open.bookingCount, 'booking')}</dd></div> : null}
            <div><dt>Joined</dt><dd>{day(open.createdAt)}</dd></div>
          </dl>
        ) : null}
      </Modal>

      <ReasonModal open={!!suspending} title={`Suspend ${suspending?.name ?? 'this account'}?`}
        intro="They won't be able to sign in or send requests and offers until you restore the account. The reason goes into the audit log."
        presets={['Repeated no-shows reported by hosts', 'Abusive messages', 'Fake listing']} confirm="Suspend"
        busy={update.isPending} error={update.error ? (update.error as Error).message : null}
        onCancel={() => setSuspending(null)}
        onConfirm={(reason) => suspending && update.mutate([suspending.id, { status: 'suspended', reason }], { onSuccess: () => { setSuspending(null); toast('Account suspended.'); } })} />
    </>
  );
}
