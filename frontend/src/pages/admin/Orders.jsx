import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import { download, errorMessage, patch } from '../../services/api';
import { useFetch } from '../../hooks';
import { Badge, Button, ErrorState, Field, Img, PageLoader, useConfirm, useMoney } from '../../components/common/ui';
import { AddressText } from '../../components/common/AddressFields';
import { Invoice } from '../../components/common/OrderBits';
import { DataTable, PageHeader, Pager, Panel, SearchBox, Select, Toolbar, run, useList, useListParams } from '../../components/admin/kit';
import { DELIVERY_LABELS, PAYMENT_LABELS, date, dateTime, toCents } from '../../utils';

const STATUSES = ['Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Return Requested', 'Returned', 'Refunded'];
const PAYMENTS = ['Pending', 'Pending Verification', 'Paid', 'Failed', 'Rejected', 'Refunded'];

export default function Orders() {
  const money = useMoney();
  const [params, set] = useListParams();
  const q = useList('/admin/orders', params, 'Orders');
  const columns = [
    { key: 'orderNumber', label: 'Order', render: (o) => <Link className="font-semibold underline" to={`/admin/orders/${o._id}`}>{o.orderNumber}</Link> },
    { key: 'date', label: 'Date', render: (o) => date(o.placedAt) },
    { key: 'customer', label: 'Customer', render: (o) => <>{o.customer.firstName} {o.customer.lastName}<span className="block text-xs text-muted">{o.customer.phone}</span></> },
    { key: 'total', label: 'Total', render: (o) => money(o.grandTotal) },
    { key: 'payment', label: 'Payment', render: (o) => <><Badge>{o.paymentStatus}</Badge><span className="block text-xs text-muted">{PAYMENT_LABELS[o.paymentMethod]}</span></> },
    { key: 'status', label: 'Status', render: (o) => <Badge>{o.status}</Badge> },
    { key: 'actions', label: 'Actions', render: (o) => <Link className="btn-ghost btn-sm" to={`/admin/orders/${o._id}`}>Manage</Link> },
  ];
  const { page, ...filters } = params;
  return (
    <div>
      <PageHeader title="Orders">
        <Button variant="ghost" onClick={() => download('/admin/orders/export', filters, 'orders.csv').catch((e) => toast.error(errorMessage(e)))}><Download size={14} /> Export CSV</Button>
      </PageHeader>
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} placeholder="Order number or customer" />
        <Select value={params.status} onChange={(v) => set('status', v)} all="Any order status" options={STATUSES} />
        <Select value={params.paymentStatus} onChange={(v) => set('paymentStatus', v)} all="Any payment status" options={PAYMENTS} />
        <label className="text-xs">From <input type="date" className="input w-auto" value={params.from || ''} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="text-xs">To <input type="date" className="input w-auto" value={params.to || ''} onChange={(e) => set('to', e.target.value)} /></label>
      </Toolbar>
      {q.view((d) => <><p className="mb-2 text-xs text-muted">{d.total} order(s)</p><DataTable columns={columns} rows={d.items} /><Pager data={d} set={set} /></>)}
    </div>
  );
}

function Manage({ order: o, couriers, onChange }) {
  const confirm = useConfirm();
  const money = useMoney();
  const [note, setNote] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [refund, setRefund] = useState({ amount: o.grandTotal / 100, reference: '' });
  const [tracking, setTracking] = useState({ courier: o.tracking?.courier || '', number: o.tracking?.number || '', url: o.tracking?.url || '' });
  const [busy, setBusy] = useState(false);
  const act = async (path, body, question) => {
    if (question && !(await confirm({ message: question, action: 'Confirm' }))) return;
    setBusy(true);
    const res = await run(() => patch(`/admin/orders/${o._id}/${path}`, body));
    setBusy(false);
    if (res) { setNote(''); onChange(res.data); }
  };
  const open = !['Paid', 'Refunded'].includes(o.paymentStatus) && o.status !== 'Cancelled' && o.paymentMethod !== 'payhere';
  const pickCourier = (name) => {
    const found = couriers.find((c) => c.name === name);
    setTracking((t) => ({ ...t, courier: name, url: found?.trackingUrl ? found.trackingUrl.replace('{number}', encodeURIComponent(t.number)) : t.url }));
  };
  return (
    <div className="space-y-4">
      <Panel title="Order status">
        {o.allowedNext.length && o.status !== 'Return Requested' ? (
          <div className="space-y-3">
            <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            <div className="flex flex-wrap gap-2">
              {o.allowedNext.map((s) => <Button key={s} variant={s === 'Cancelled' ? 'ghost' : 'primary'} className="btn-sm" disabled={busy} onClick={() => act('status', { status: s, note }, s === 'Cancelled' ? 'Cancel this order and return its stock?' : undefined)}>{s === 'Confirmed' ? 'Confirm order' : s === 'Cancelled' ? 'Cancel order' : `Mark ${s}`}</Button>)}
            </div>
          </div>
        ) : <p className="text-sm text-muted">{o.status === 'Return Requested' ? <>Handle this on the <Link className="underline" to="/admin/returns">Returns page</Link>.</> : 'No further status changes are available.'}</p>}
      </Panel>

      <Panel title="Payment">
        <p className="mb-2 text-sm">{PAYMENT_LABELS[o.paymentMethod]} · <Badge>{o.paymentStatus}</Badge></p>
        {o.payment?.reference && <p className="text-sm">Reference: {o.payment.reference}</p>}
        {o.payment?.refund?.amount && <p className="text-sm">Refunded {money(o.payment.refund.amount)} ({o.payment.refund.reference})</p>}
        {o.payment?.receipt?.file && <Button variant="ghost" className="btn-sm my-2" onClick={() => download(`/admin/orders/${o._id}/receipt`, undefined, `${o.orderNumber}-receipt`).catch((e) => toast.error(errorMessage(e)))}><Download size={13} /> Download receipt</Button>}
        {o.paymentMethod === 'payhere' && o.paymentStatus !== 'Paid' && <p className="text-xs text-muted">Online payments are confirmed only by PayHere's signed callback.</p>}
        {open && (
          <div className="mt-2 space-y-2">
            <Field label="Payment note (shown to customer on rejection)" value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {o.paymentStatus === 'Pending Verification' && <>
                <Button className="btn-sm" disabled={busy} onClick={() => act('payment', { action: 'verify', note: paymentNote }, 'Confirm the money has arrived in your account?')}>Verify payment</Button>
                <Button variant="ghost" className="btn-sm" disabled={busy} onClick={() => act('payment', { action: 'reject', note: paymentNote }, 'Reject this receipt?')}>Reject</Button>
              </>}
              {o.paymentStatus !== 'Pending Verification' && <Button variant="ghost" className="btn-sm" disabled={busy} onClick={() => act('payment', { action: 'mark-paid', note: paymentNote }, 'Record this order as paid?')}>Mark as paid</Button>}
            </div>
          </div>
        )}
        {o.paymentStatus === 'Paid' && ['Cancelled', 'Returned'].includes(o.status) && (
          <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); act('payment', { action: 'refund', amount: toCents(refund.amount), reference: refund.reference }, 'Record this refund? Make sure the money has actually been returned.'); }}>
            <Field label="Refund amount (Rs.)" type="number" step="0.01" min="0.01" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} required />
            <Field label="Refund reference" value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} required />
            <Button type="submit" className="btn-sm" disabled={busy}>Record refund</Button>
          </form>
        )}
      </Panel>

      <Panel title="Tracking">
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); act('tracking', tracking); }}>
          {couriers.length > 0 && <Field label="Courier service" as="select" value={couriers.some((c) => c.name === tracking.courier) ? tracking.courier : ''} onChange={(e) => pickCourier(e.target.value)}><option value="">Other</option>{couriers.map((c) => <option key={c.name}>{c.name}</option>)}</Field>}
          <Field label="Courier name" value={tracking.courier} onChange={(e) => setTracking({ ...tracking, courier: e.target.value })} />
          <Field label="Tracking number" value={tracking.number} onChange={(e) => setTracking({ ...tracking, number: e.target.value })} />
          <Field label="Tracking link" type="url" value={tracking.url} onChange={(e) => setTracking({ ...tracking, url: e.target.value })} />
          <Button type="submit" variant="outline" className="btn-sm" disabled={busy}>Save tracking</Button>
        </form>
      </Panel>
    </div>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const money = useMoney();
  const q = useFetch(`/admin/orders/${id}`);
  const settings = useFetch('/settings');
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading) return <PageLoader />;
  const o = q.data;
  return (
    <div>
      <PageHeader title={o.orderNumber} subtitle={`Placed ${dateTime(o.placedAt)}`}>
        <Badge>{o.status}</Badge>
        <Link to={`/admin/orders/${o._id}/invoice`} className="btn-ghost btn-sm">Print invoice</Link>
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Panel title="Items">
            <ul className="divide-y">
              {o.items.map((i, n) => (
                <li key={n} className="flex gap-3 py-2 text-sm">
                  <Img src={i.image} alt="" className="h-16 w-12 object-cover" />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{i.name}</p><p className="text-xs text-muted">{i.colourName} · {i.size} · {i.sku} · {i.quantity} × {money(i.unitPrice)}</p></div>
                  <p>{money(i.lineTotal)}</p>
                </li>
              ))}
            </ul>
            <dl className="ml-auto mt-3 max-w-xs text-sm">
              {[['Subtotal', money(o.subtotal)], o.couponDiscount > 0 && [`Coupon ${o.couponCode}`, `-${money(o.couponDiscount)}`], ['Delivery', money(o.deliveryFee)], ['Total', money(o.grandTotal)]].filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between py-0.5"><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </Panel>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Customer"><p className="text-sm">{o.customer.firstName} {o.customer.lastName}<br />{o.customer.email}<br />{o.customer.phone} {o.customer.altPhone}</p><Link className="text-xs underline" to={`/admin/customers/${o.user}`}>View profile</Link></Panel>
            <Panel title="Delivery"><p className="mb-1 text-sm font-semibold">{DELIVERY_LABELS[o.deliveryMethod]} · {o.deliveryEstimate}</p><AddressText a={o.address} /></Panel>
          </div>
          {o.returnRequest && <Panel title="Return request"><p className="text-sm">{o.returnRequest.reason} — <Badge>{o.returnRequest.status}</Badge></p><p className="text-sm text-muted">{o.returnRequest.details}</p></Panel>}
          <Panel title="Status history">
            <ol className="space-y-2 text-sm">{[...o.history].reverse().map((h, n) => <li key={n} className="border-l-2 border-steel pl-3"><b>{h.status}</b> <span className="text-muted">· {dateTime(h.at)} · {h.byName || 'System'}</span>{h.note && <p>{h.note}</p>}</li>)}</ol>
          </Panel>
        </div>
        <Manage key={`${o.status}-${o.paymentStatus}`} order={o} couriers={settings.data?.couriers || []} onChange={q.setData} />
      </div>
    </div>
  );
}

export function AdminInvoice() {
  const { id } = useParams();
  const q = useFetch(`/admin/orders/${id}`);
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading) return <PageLoader />;
  return <Invoice order={q.data} />;
}
