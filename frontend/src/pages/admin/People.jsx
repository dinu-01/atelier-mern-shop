import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { del, patch } from '../../services/api';
import { useFetch } from '../../hooks';
import { Badge, Button, ErrorState, Field, Img, Modal, PageLoader, Stars, useConfirm, useMoney } from '../../components/common/ui';
import { AddressText } from '../../components/common/AddressFields';
import { DataTable, PageHeader, Pager, Panel, SearchBox, Select, Toolbar, run, useList, useListParams } from '../../components/admin/kit';
import { date, dateTime } from '../../utils';

export function Returns() {
  const [params, set] = useListParams();
  const q = useList('/admin/returns', params, 'Returns');
  const money = useMoney();
  const [acting, setActing] = useState(null);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(true);
  const submit = async () => {
    if (await run(() => patch(`/admin/returns/${acting.row._id}`, { action: acting.action, note, restock }))) { setActing(null); setNote(''); q.reload(); }
  };
  const button = (row, action, label) => <button type="button" className="btn-ghost btn-sm" onClick={() => { setActing({ row, action }); setNote(''); setRestock(true); }}>{label}</button>;
  const columns = [
    { key: 'order', label: 'Order', render: (r) => <Link className="underline" to={`/admin/orders/${r.order?._id}`}>{r.order?.orderNumber}</Link> },
    { key: 'user', label: 'Customer', render: (r) => <>{r.user?.firstName} {r.user?.lastName}<span className="block text-xs text-muted">{r.user?.email}</span></> },
    { key: 'reason', label: 'Reason', render: (r) => <span className="block max-w-xs whitespace-normal">{r.reason}<span className="block text-xs text-muted">{r.details}</span></span> },
    { key: 'total', label: 'Value', render: (r) => money(r.order?.grandTotal) },
    { key: 'createdAt', label: 'Requested', render: (r) => date(r.createdAt) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'actions', label: 'Actions', render: (r) => <div className="flex gap-1">{r.status === 'requested' && button(r, 'approve', 'Approve')}{['requested', 'approved'].includes(r.status) && button(r, 'reject', 'Reject')}{r.status === 'approved' && button(r, 'complete', 'Items received')}</div> },
  ];
  return (
    <div>
      <PageHeader title="Return requests" subtitle="Approve, receive the items, then record the refund on the order." />
      <Toolbar><Select value={params.status} onChange={(v) => set('status', v)} all="Any status" options={['requested', 'approved', 'rejected', 'completed']} /></Toolbar>
      {q.view((d) => <><DataTable columns={columns} rows={d.items} /><Pager data={d} set={set} /></>)}
      <Modal open={Boolean(acting)} onClose={() => setActing(null)} title={acting ? { approve: 'Approve return', reject: 'Reject return', complete: 'Complete return' }[acting.action] : ''}>
        <div className="space-y-4">
          <Field label="Note to customer" as="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          {acting?.action === 'complete' && <Field type="checkbox" label="Put the items back into stock (untick if damaged)" checked={restock} onChange={(e) => setRestock(e.target.checked)} />}
          <Button onClick={submit}>Confirm</Button>
        </div>
      </Modal>
    </div>
  );
}

function useStatusChange(reload) {
  const confirm = useConfirm();
  return async (c, status) => {
    if (status !== 'active' && !(await confirm({ message: `Set ${c.firstName} ${c.lastName} to ${status}? They will be signed out and unable to sign in.`, action: 'Confirm' }))) return;
    if (await run(() => patch(`/admin/customers/${c.id || c._id}`, { status }))) reload();
  };
}
const StatusButtons = ({ c, change }) => (
  <>
    {c.status !== 'active' && <button type="button" className="btn-ghost btn-sm" onClick={() => change(c, 'active')}>{c.status === 'blocked' ? 'Unblock' : 'Activate'}</button>}
    {c.status !== 'blocked' && <button type="button" className="btn-ghost btn-sm text-red-800" onClick={() => change(c, 'blocked')}>Block</button>}
    {c.status === 'active' && <button type="button" className="btn-ghost btn-sm" onClick={() => change(c, 'inactive')}>Deactivate</button>}
  </>
);

export function Customers() {
  const [params, set] = useListParams();
  const q = useList('/admin/customers', params, 'Customers');
  const money = useMoney();
  const change = useStatusChange(q.reload);
  const columns = [
    { key: 'name', label: 'Customer', render: (c) => <Link className="font-semibold underline" to={`/admin/customers/${c.id}`}>{c.firstName} {c.lastName}</Link> },
    { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' }, { key: 'orders', label: 'Orders' },
    { key: 'spent', label: 'Paid spend', render: (c) => money(c.spent) },
    { key: 'createdAt', label: 'Joined', render: (c) => date(c.createdAt) },
    { key: 'status', label: 'Status', render: (c) => <Badge>{c.status}</Badge> },
    { key: 'actions', label: 'Actions', render: (c) => <div className="flex gap-1"><StatusButtons c={c} change={change} /></div> },
  ];
  return (
    <div>
      <PageHeader title="Customers" />
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} placeholder="Name, email or phone" />
        <Select value={params.status} onChange={(v) => set('status', v)} all="Any status" options={['active', 'inactive', 'blocked']} />
      </Toolbar>
      {q.view((d) => <><DataTable columns={columns} rows={d.items} rowKey={(c) => c.id} /><Pager data={d} set={set} /></>)}
    </div>
  );
}

export function CustomerDetail() {
  const { id } = useParams();
  const money = useMoney();
  const q = useFetch(`/admin/customers/${id}`);
  const change = useStatusChange(q.reload);
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading) return <PageLoader />;
  const c = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title={`${c.firstName} ${c.lastName}`} subtitle={`${c.email} · ${c.phone || 'no phone'} · joined ${date(c.createdAt)}`}><Badge>{c.status}</Badge><StatusButtons c={c} change={change} /></PageHeader>
      <div className="grid grid-cols-2 gap-3">
        <Panel title="Orders"><p className="text-2xl font-bold">{c.orderCount}</p></Panel>
        <Panel title="Paid spend"><p className="text-2xl font-bold">{money(c.spent)}</p></Panel>
      </div>
      <Panel title="Order history">
        <DataTable rows={c.orders} empty="No orders" columns={[
          { key: 'orderNumber', label: 'Order', render: (o) => <Link className="underline" to={`/admin/orders/${o._id}`}>{o.orderNumber}</Link> },
          { key: 'date', label: 'Date', render: (o) => date(o.createdAt) }, { key: 'total', label: 'Total', render: (o) => money(o.grandTotal) },
          { key: 'status', label: 'Status', render: (o) => <Badge>{o.status}</Badge> }, { key: 'payment', label: 'Payment', render: (o) => <Badge>{o.paymentStatus}</Badge> },
        ]} />
      </Panel>
      <Panel title="Saved addresses">
        {c.addresses.length ? <div className="grid gap-3 md:grid-cols-3">{c.addresses.map((a) => <div key={a._id} className="border p-3"><p className="text-xs font-semibold uppercase">{a.label}</p><AddressText a={a} /></div>)}</div> : <p className="text-sm text-muted">None saved</p>}
      </Panel>
    </div>
  );
}

export function Reviews() {
  const [params, set] = useListParams();
  const q = useList('/admin/reviews', params, 'Reviews');
  const confirm = useConfirm();
  const moderate = async (r, body) => { if (await run(() => patch(`/admin/reviews/${r._id}`, body))) q.reload(); };
  const remove = async (r) => { if (await confirm({ message: 'Permanently delete this review?', action: 'Delete' })) { if (await run(() => del(`/admin/reviews/${r._id}`))) q.reload(); } };
  const columns = [
    { key: 'product', label: 'Product', render: (r) => <span className="block max-w-[160px] whitespace-normal">{r.product?.name}</span> },
    { key: 'user', label: 'Customer', render: (r) => `${r.user?.firstName || ''} ${r.user?.lastName || ''}` },
    { key: 'rating', label: 'Rating', render: (r) => <Stars value={r.rating} /> },
    { key: 'body', label: 'Review', render: (r) => <div className="max-w-sm whitespace-normal"><b>{r.title}</b><p>{r.body}</p><div className="mt-1 flex gap-1">{r.images.map((i) => <Img key={i.url} src={i.url} alt="Review photo" className="h-12 w-12 object-cover" />)}</div></div> },
    { key: 'status', label: 'Status', render: (r) => <><Badge>{r.status}</Badge>{r.featured && <span className="block text-xs">On homepage</span>}</> },
    {
      key: 'actions', label: 'Actions', render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.status !== 'approved' && <button type="button" className="btn-ghost btn-sm" onClick={() => moderate(r, { status: 'approved' })}>Approve</button>}
          {r.status !== 'hidden' && <button type="button" className="btn-ghost btn-sm" onClick={() => moderate(r, { status: 'hidden' })}>Hide</button>}
          {r.status === 'approved' && <button type="button" className="btn-ghost btn-sm" onClick={() => moderate(r, { featured: !r.featured })}>{r.featured ? 'Unfeature' : 'Feature'}</button>}
          <button type="button" className="btn-ghost btn-sm text-red-800" onClick={() => remove(r)}>Delete</button>
        </div>
      ),
    },
  ];
  return (
    <div>
      <PageHeader title="Reviews" subtitle="Featured reviews appear as testimonials on the homepage." />
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} />
        <Select value={params.status} onChange={(v) => set('status', v)} all="Any status" options={['pending', 'approved', 'hidden']} />
        <Select value={params.rating} onChange={(v) => set('rating', v)} all="Any rating" options={['5', '4', '3', '2', '1']} />
      </Toolbar>
      {q.view((d) => <><DataTable columns={columns} rows={d.items} /><Pager data={d} set={set} /></>)}
    </div>
  );
}

export function Notifications() {
  const q = useList('/admin/notifications', undefined, 'Notifications');
  return (
    <div>
      <PageHeader title="Notifications"><Button variant="ghost" onClick={async () => { if (await run(() => patch('/admin/notifications/read'))) q.reload(); }}>Mark all as read</Button></PageHeader>
      {q.view((d) => (
        <ul className="divide-y border bg-white">
          {d.items.map((n) => <li key={n._id} className={n.readAt ? '' : 'bg-sky-50'}><Link to={n.link || '#'} className="block p-3 text-sm"><b>{n.title}</b><p>{n.message}</p><p className="text-xs text-muted">{dateTime(n.createdAt)}</p></Link></li>)}
          {!d.items.length && <li className="p-6 text-center text-sm text-muted">No notifications</li>}
        </ul>
      ))}
    </div>
  );
}

export function AuditLog() {
  const [params, set] = useListParams();
  const q = useList('/admin/audit-logs', params, 'Audit log');
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every successful change made through the admin API." />
      {q.view((d) => <><DataTable rows={d.items} columns={[
        { key: 'createdAt', label: 'When', render: (a) => dateTime(a.createdAt) }, { key: 'adminName', label: 'Administrator' }, { key: 'action', label: 'Request' }, { key: 'entity', label: 'Area' }, { key: 'ip', label: 'IP address' },
      ]} /><Pager data={d} set={set} /></>)}
    </div>
  );
}
