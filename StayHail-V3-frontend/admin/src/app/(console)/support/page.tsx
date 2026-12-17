'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useSupport, useSupportMessages } from '@/lib/api/hooks';
import type { SupportConversation, SupportStatus } from '@/lib/api/types';
import { ago, roleLabel, when } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, Tag, useDebounced, useToast } from '@/components/ui';

const STATUS: Record<SupportStatus, { label: string; tone?: 'muted' | 'warn' }> = {
  open: { label: 'Open' }, waiting: { label: 'Waiting for user', tone: 'muted' }, solved: { label: 'Solved', tone: 'muted' },
};

/** A07 · Support: conversations from travellers and hosts. */
export default function SupportPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<SupportStatus | ''>('open');
  const list = useSupport(useDebounced(q.trim()), status);
  const items = list.data?.items ?? [];
  const [picked, setPicked] = useState<SupportConversation | null>(null);
  // Keep the thread open even when a reply moves it out of the current filter.
  const open = picked ? items.find((c) => c.id === picked.id) ?? picked : null;

  return (
    <>
      <PageHead title="Support" sub="Messages from travellers and hosts. Newest first.">
        <SearchBox value={q} onChange={setQ} placeholder="Search conversations" />
        <ChipGroup<SupportStatus | ''> label="Status" value={status} onChange={setStatus} options={[
          { value: 'open', label: 'Open' }, { value: 'waiting', label: 'Waiting for user' }, { value: 'solved', label: 'Solved' }, { value: '', label: 'All' },
        ]} />
      </PageHead>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={4} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="help" title="Nothing here" body="No conversations with this status." /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Conversation</th><th>Topic</th><th>Status</th><th>Assigned to</th><th>Last message</th><th /></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td><span className="t-strong">{c.subject}</span><span className="t-caption">{c.user.name ?? 'User'} · {roleLabel[c.user.role].toLowerCase()}</span></td>
                    <td>{c.topic ? <Tag tone="line">{c.topic}</Tag> : '–'}</td>
                    <td><Status tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Status></td>
                    <td>{c.assignee?.name ?? <span className="t-muted">Unassigned</span>}</td>
                    <td>{ago(c.lastMessageAt)}</td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setPicked(c)}>{c.unreplied ? 'Reply' : 'Open'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="adm-card adm-section">
        <h2 className="t-section">Where support messages come from</h2>
        <p className="t-small t-muted" style={{ marginTop: 6 }}>
          This inbox reads the API's support routes. Replies are stored as messages on the conversation. There is no phone line or paid helpdesk tool.
        </p>
      </div>
      <Conversation key={open?.id ?? 'none'} c={open} onClose={() => setPicked(null)} />
    </>
  );
}

function Conversation({ c, onClose }: { c: SupportConversation | null; onClose: () => void }) {
  const msgs = useSupportMessages(c?.id ?? null);
  const reply = useAdminAction(api.replySupport, ['support', 'support-messages']);
  const update = useAdminAction(api.updateSupport, ['support']);
  const toast = useToast();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.data]);

  return (
    <Modal open={!!c} title={c?.subject ?? ''} onClose={onClose}
      footer={c ? <>
        {c.status !== 'solved'
          ? <Button kind="secondary" small busy={update.isPending} onClick={() => update.mutate([c.id, { status: 'solved' }], { onSuccess: () => { toast('Marked as solved.'); onClose(); } })}>Mark solved</Button>
          : <Button kind="secondary" small onClick={() => update.mutate([c.id, { status: 'open' }])}>Reopen</Button>}
        <Button kind="primary" small icon="send" busy={reply.isPending} disabled={text.trim().length < 2}
          onClick={() => reply.mutate([c.id, text.trim()], { onSuccess: () => { setText(''); toast('Reply sent.'); } })}>Send reply</Button>
      </> : null}>
      {c ? (
        <>
          <p className="t-caption">{c.user.name ?? 'User'} · {roleLabel[c.user.role].toLowerCase()}{c.topic ? ` · ${c.topic}` : ''}</p>
          <div className="thread" style={{ marginTop: 14 }}>
            {msgs.isLoading ? <Skeleton rows={2} /> : msgs.isError ? <ErrorState error={msgs.error} /> : (msgs.data ?? []).map((m) => (
              <div key={m.id} className={`msg${m.from === 'admin' ? ' me' : ''}`}>
                {m.body}
                <div className="t-caption">{m.authorName ?? (m.from === 'admin' ? 'Admin' : 'User')} · {when(m.createdAt)}</div>
              </div>
            ))}
            <div ref={end} />
          </div>
          <label className="field" style={{ marginTop: 14 }}>
            <span className="label">Reply</span>
            <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a short, plain reply." />
          </label>
          {reply.error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{(reply.error as Error).message}</Notice></div> : null}
        </>
      ) : null}
    </Modal>
  );
}
