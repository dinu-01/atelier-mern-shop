import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Trash2 } from 'lucide-react';
import { applyCoupon, removeCoupon, removeItem, setQuantity } from '../../store';
import { Button, Img, useMoney } from '../common/ui';
import { Quantity } from '../products/BuyBox';

export function CartLines({ compact, onNavigate }) {
  const lines = useSelector((s) => s.cart.view.lines);
  const dispatch = useDispatch();
  const money = useMoney();
  return (
    <ul className="divide-y">
      {lines.map((l) => (
        <li key={l.variantId} className="flex gap-3 py-4">
          <Link to={l.slug ? `/product/${l.slug}` : '#'} onClick={onNavigate} className="w-20 shrink-0"><Img src={l.image} alt={`${l.name} in ${l.colourName}`} className="aspect-[4/5] w-full bg-ivory object-cover" /></Link>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-medium">{l.name}</p>
              <button type="button" onClick={() => dispatch(removeItem(l.variantId))} aria-label={`Remove ${l.name}`} className="shrink-0 text-muted hover:text-red-800"><Trash2 size={16} /></button>
            </div>
            <p className="mt-0.5 text-xs text-muted">{l.colourName} · Size {l.size}</p>
            <p className="text-xs text-muted">{money(l.unitPrice)} each{!compact && ` · ${l.stock} available`}</p>
            {l.problem && <p role="alert" className="text-xs font-semibold text-red-800">{l.problem}</p>}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Quantity value={l.quantity} max={Math.min(l.stock, 20)} onChange={(q) => dispatch(setQuantity(l.variantId, q))} />
              <span className="text-sm font-semibold">{money(l.lineTotal)}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CouponForm() {
  const { couponCode, couponError } = useSelector((s) => s.cart.view);
  const dispatch = useDispatch();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (couponCode) {
    return <p className="flex items-center justify-between border border-dashed border-gold bg-ivory px-3 py-2 text-sm"><span>Coupon <b>{couponCode}</b> applied</span><button type="button" className="text-xs underline" onClick={() => dispatch(removeCoupon())}>Remove</button></p>;
  }
  return (
    <div>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!code.trim()) return; setBusy(true); if (await dispatch(applyCoupon(code))) setCode(''); setBusy(false); }}>
        <input className="input min-w-0" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Coupon code" aria-label="Coupon code" maxLength={30} />
        <Button type="submit" variant="outline" loading={busy}>Apply</Button>
      </form>
      {couponError && <p role="alert" className="mt-1 text-xs text-red-800">{couponError}</p>}
    </div>
  );
}

export function Totals({ quote, showDelivery }) {
  const money = useMoney();
  const row = (label, value, tone) => <div className={`flex justify-between gap-4 ${tone || ''}`}><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <dl className="space-y-1.5 text-sm">
      {row('Subtotal', money(quote.subtotal))}
      {quote.savings > 0 && row('Discount (already included)', `-${money(quote.savings)}`, 'text-emerald-800')}
      {quote.couponDiscount > 0 && row('Coupon discount', `-${money(quote.couponDiscount)}`, 'text-emerald-800')}
      {row('Delivery fee', showDelivery ? (quote.deliveryFee ? money(quote.deliveryFee) : 'Free') : 'Calculated at checkout')}
      <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>{showDelivery ? 'Grand total' : 'Total before delivery'}</dt><dd>{money(showDelivery ? quote.grandTotal : quote.subtotal - quote.couponDiscount)}</dd></div>
    </dl>
  );
}
