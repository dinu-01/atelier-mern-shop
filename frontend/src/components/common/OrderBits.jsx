import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Printer } from 'lucide-react';
import { api, errorMessage, post } from '../../services/api';
import { Button, Field, useMoney } from './ui';
import { AddressText } from './AddressFields';
import { DELIVERY_LABELS, PAYMENT_LABELS, date } from '../../utils';

export function BankDetails({ bank, orderNumber }) {
  if (!bank?.accountNumber) return null;
  const rows = [['Bank', bank.bankName], ['Account name', bank.accountName], ['Account number', bank.accountNumber], ['Branch', bank.branch], ['Reference', orderNumber]];
  return (
    <div className="border border-gold bg-ivory p-4 text-sm">
      <p className="mb-2 font-semibold">Bank transfer details</p>
      <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-0.5"><dt className="text-muted">{k}</dt><dd className="break-all text-right font-medium">{v}</dd></div>)}</dl>
      {bank.instructions && <p className="mt-2 text-xs text-muted">{bank.instructions}</p>}
    </div>
  );
}

export function ReceiptUpload({ orderId, onDone }) {
  const [file, setFile] = useState(null);
  const [reference, setReference] = useState('');
  const [progress, setProgress] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (!file) { toast.error('Choose your receipt file'); return; }
    const form = new FormData();
    form.append('receipt', file);
    form.append('reference', reference);
    setProgress(0);
    try {
      const res = await api.post(`/orders/${orderId}/receipt`, form, { onUploadProgress: (p) => setProgress(Math.round((p.loaded / (p.total || p.loaded)) * 100)) });
      toast.success(res.data.message);
      setFile(null);
      onDone?.();
    } catch (err) { toast.error(errorMessage(err)); }
    setProgress(null);
  };
  return (
    <form onSubmit={submit} className="space-y-3 border p-4">
      <p className="text-sm font-semibold">Upload your payment receipt</p>
      <Field label="Receipt (JPG, PNG, WebP or PDF)" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files[0])} />
      <Field label="Bank reference (optional)" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
      {progress !== null && <progress className="w-full" max="100" value={progress}>{progress}%</progress>}
      <Button type="submit" loading={progress !== null}>Upload receipt</Button>
    </form>
  );
}

/** Sends the browser to PayHere with server-signed fields. */
export function PayHereButton({ orderId }) {
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    setBusy(true);
    try {
      const { data } = await post(`/orders/${orderId}/payhere`);
      const form = Object.assign(document.createElement('form'), { method: 'post', action: data.action });
      for (const [name, value] of Object.entries(data.fields)) form.appendChild(Object.assign(document.createElement('input'), { type: 'hidden', name, value: value ?? '' }));
      document.body.appendChild(form);
      form.submit();
    } catch (e) { toast.error(errorMessage(e)); setBusy(false); }
  };
  return <Button loading={busy} onClick={pay}>Pay now with PayHere</Button>;
}

export function Invoice({ order }) {
  const money = useMoney();
  const s = useSelector((st) => st.settings);
  useEffect(() => { const t = document.title; document.title = `Invoice ${order.orderNumber}`; return () => { document.title = t; }; }, [order.orderNumber]);
  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8">
      <div className="no-print mb-6 flex flex-wrap justify-between gap-3">
        <button type="button" className="btn-ghost btn-sm" onClick={() => window.history.back()}>Back</button>
        <Button className="btn-sm" onClick={() => window.print()}><Printer size={14} /> Print / save as PDF</Button>
      </div>
      <div className="flex flex-wrap justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <p className="font-serif text-2xl tracking-widest">{s.shopName}</p>
          <p className="text-xs text-muted">{s.address}<br />{[s.phone, s.email].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="text-right text-sm"><p className="text-lg font-semibold uppercase">Invoice</p><p>{order.orderNumber}</p><p className="text-muted">{date(order.placedAt || order.createdAt)}</p></div>
      </div>
      <div className="grid gap-4 py-5 sm:grid-cols-2">
        <div><p className="label">Billed to</p><p className="text-sm">{order.customer.firstName} {order.customer.lastName}<br />{order.customer.email}<br />{order.customer.phone}</p></div>
        <div><p className="label">Deliver to</p><AddressText a={order.address} /></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left"><th className="py-2">Item</th><th>Qty</th><th className="text-right">Unit price</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {order.items.map((i, n) => <tr key={n} className="border-b align-top"><td className="py-2 pr-2">{i.name}<br /><span className="text-xs text-muted">{i.colourName} · {i.size} · {i.sku}</span></td><td>{i.quantity}</td><td className="whitespace-nowrap text-right">{money(i.unitPrice)}</td><td className="whitespace-nowrap text-right">{money(i.lineTotal)}</td></tr>)}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
        {[['Subtotal', money(order.subtotal)], order.couponDiscount > 0 && [`Coupon ${order.couponCode}`, `-${money(order.couponDiscount)}`], ['Delivery', money(order.deliveryFee)]].filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{v}</dd></div>)}
        <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(order.grandTotal)}</dd></div>
      </dl>
      <p className="mt-6 text-xs text-muted">{PAYMENT_LABELS[order.paymentMethod]} · Payment {order.paymentStatus} · {DELIVERY_LABELS[order.deliveryMethod]}</p>
      <p className="mt-2 text-xs text-muted">Thank you for shopping with {s.shopName}.</p>
    </div>
  );
}
