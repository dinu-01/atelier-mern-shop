import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { Check } from 'lucide-react';
import { loadCart } from '../../../store';
import { download, errorMessage, post } from '../../../services/api';
import { useFetch, useMeta } from '../../../hooks';
import { Badge, Button, ErrorState, Field, Img, Modal, PageLoader, useConfirm, useMoney } from '../../../components/common/ui';
import { AddressText } from '../../../components/common/AddressFields';
import { BankDetails, Invoice, PayHereButton, ReceiptUpload } from '../../../components/common/OrderBits';
import { DELIVERY_LABELS, PAYMENT_LABELS, cx, date, dateTime } from '../../../utils';

const FLOW = ['Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered'];

function Tracker({ order }) {
  const at = FLOW.indexOf(order.status);
  if (at < 0) return null;
  return (
    <ol className="grid grid-cols-1 gap-2 sm:grid-cols-7" aria-label="Order progress">
      {FLOW.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined} className={cx('flex items-center gap-2 text-xs sm:flex-col sm:items-start sm:border-t-2 sm:pt-2', i <= at ? 'sm:border-ink' : 'text-muted sm:border-gray-200')}>
          <span className={cx('flex h-5 w-5 items-center justify-center rounded-full border sm:hidden', i <= at && 'border-ink bg-ink text-white')}>{i <= at && <Check size={11} />}</span>
          <span className={cx(i === at && 'font-bold')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const money = useMoney();
  const confirm = useConfirm();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const q = useFetch(`/orders/${id}`);
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState('');
  useMeta(q.data ? `Order ${q.data.orderNumber}` : 'Order');
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading) return <PageLoader />;
  const o = q.data;
  const run = async (name, fn) => {
    setBusy(name);
    try { const res = await fn(); if (res?.message) toast.success(res.message); await q.reload(); return res; }
    catch (e) { toast.error(errorMessage(e)); return null; }
    finally { setBusy(''); }
  };
  const cancel = async () => { if (await confirm({ title: 'Cancel order', message: `Cancel ${o.orderNumber}? This cannot be undone.`, action: 'Cancel order' })) run('cancel', () => post(`/orders/${id}/cancel`, {})); };
  const reorder = async () => {
    const res = await run('reorder', () => post(`/orders/${id}/reorder`));
    if (!res) return;
    res.data.skipped.forEach((s) => toast(`Not available: ${s}`));
    await dispatch(loadCart());
    if (res.data.added) navigate('/cart');
  };
  const sendReturn = async (e) => {
    e.preventDefault();
    if (await run('return', () => post(`/orders/${id}/return`, { reason, details }))) setReturning(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="h-section">{o.orderNumber}</h1><p className="text-sm text-muted">Placed {dateTime(o.createdAt)}</p></div>
        <div className="flex gap-2"><span className="flex items-center gap-1.5 text-xs text-muted">Order <Badge>{o.status}</Badge></span><span className="flex items-center gap-1.5 text-xs text-muted">Payment <Badge>{o.paymentStatus}</Badge></span></div>
      </div>

      <div className="my-6"><Tracker order={o} /></div>

      {o.tracking?.number && (
        <p className="mb-4 bg-ivory p-4 text-sm">Courier: <b>{o.tracking.courier || '—'}</b> · Tracking number: <b>{o.tracking.number}</b>
          {/^https?:\/\//.test(o.tracking.url || '') && <> · <a className="link" href={o.tracking.url} target="_blank" rel="noreferrer noopener">Track parcel</a></>}</p>
      )}

      {o.paymentMethod === 'bank_transfer' && o.paymentStatus !== 'Paid' && o.status !== 'Cancelled' && (
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          <BankDetails bank={o.bank} orderNumber={o.orderNumber} />
          {o.paymentStatus === 'Pending Verification' ? <p className="border p-4 text-sm">Your receipt is being checked. You can upload a new one if needed.</p> : o.paymentStatus === 'Rejected' ? <p role="alert" className="border border-red-300 p-4 text-sm text-red-800">Your receipt was rejected{o.paymentNote ? `: ${o.paymentNote}` : ''}. Please upload a valid one.</p> : null}
          <ReceiptUpload orderId={o._id} onDone={q.reload} />
        </div>
      )}
      {o.paymentMethod === 'payhere' && o.paymentStatus !== 'Paid' && o.status !== 'Cancelled' && <div className="mb-6"><PayHereButton orderId={o._id} /></div>}

      <ul className="divide-y border-y">
        {o.items.map((i, n) => (
          <li key={n} className="flex gap-3 py-3">
            <Img src={i.image} alt={`${i.name} in ${i.colourName}`} className="h-24 w-20 bg-ivory object-cover" />
            <div className="min-w-0 flex-1 text-sm">
              <Link to={`/product/${i.slug}`} className="font-medium hover:underline">{i.name}</Link>
              <p className="text-xs text-muted">{i.colourName} · {i.size} · Qty {i.quantity} · {money(i.unitPrice)}</p>
              {o.status === 'Delivered' && <Link to={`/product/${i.slug}#reviews`} className="text-xs underline">Write a review</Link>}
            </div>
            <p className="text-sm font-semibold">{money(i.lineTotal)}</p>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="card"><p className="label">Delivery address</p><AddressText a={o.address} /></div>
        <div className="card text-sm"><p className="label">Delivery & payment</p><p>{DELIVERY_LABELS[o.deliveryMethod]}</p><p className="text-muted">{o.deliveryEstimate}</p><p className="mt-2">{PAYMENT_LABELS[o.paymentMethod]}</p><p>Status: {o.paymentStatus}</p></div>
        <dl className="card space-y-1 text-sm">
          {[['Subtotal', money(o.subtotal)], o.couponDiscount > 0 && ['Coupon', `-${money(o.couponDiscount)}`], ['Delivery', money(o.deliveryFee)], ['Total', money(o.grandTotal)]].filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between last:border-t last:pt-2 last:font-semibold"><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>

      <h2 className="mb-2 mt-8 font-semibold">History</h2>
      <ol className="space-y-2 border-l-2 border-beige pl-4 text-sm">
        {[...o.history].reverse().map((h, n) => <li key={n}><b>{h.status}</b> <span className="text-muted">· {dateTime(h.at)}</span>{h.note && <p className="text-muted">{h.note}</p>}</li>)}
      </ol>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link to={`/account/orders/${o._id}/invoice`} className="btn-outline">Invoice</Link>
        <Button variant="ghost" loading={busy === 'reorder'} onClick={reorder}>Reorder</Button>
        {o.hasReceipt && <Button variant="ghost" onClick={() => download(`/orders/${o._id}/receipt`, undefined, 'receipt').catch((e) => toast.error(errorMessage(e)))}>My receipt</Button>}
        {o.canCancel && <Button variant="ghost" loading={busy === 'cancel'} onClick={cancel}>Cancel order</Button>}
        {o.canReturn && <Button variant="ghost" onClick={() => setReturning(true)}>Request a return</Button>}
      </div>
      {o.canReturn && <p className="mt-2 text-xs text-muted">Returns accepted until {date(o.returnDeadline)}.</p>}
      {o.returnRequest && <p className="mt-4 bg-ivory p-3 text-sm">Return {o.returnRequest.status}: {o.returnRequest.reason}{o.returnRequest.adminNote && ` — ${o.returnRequest.adminNote}`}</p>}

      <Modal open={returning} onClose={() => setReturning(false)} title="Request a return">
        <form onSubmit={sendReturn} className="space-y-4">
          <p className="text-sm text-muted">This requests a return of the whole order.</p>
          <Field label="Reason" as="select" required value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {['Wrong size', 'Damaged or faulty', 'Not as described', 'Wrong item received', 'Changed my mind'].map((r) => <option key={r}>{r}</option>)}
          </Field>
          <Field label="Details (optional)" as="textarea" rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
          <Button type="submit" loading={busy === 'return'}>Send request</Button>
        </form>
      </Modal>
    </div>
  );
}

export function InvoicePage() {
  const { id } = useParams();
  const q = useFetch(`/orders/${id}`);
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading) return <PageLoader />;
  return <Invoice order={q.data} />;
}
