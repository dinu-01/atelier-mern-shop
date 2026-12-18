/** Colour, size, stock and quantity selection. Shared by the product page and quick view. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Heart, Minus, Plus, Ruler } from 'lucide-react';
import { addToCart, toggleWish } from '../../store';
import { Button, Modal, useMoney } from '../common/ui';
import { useFetch } from '../../hooks';
import { cx } from '../../utils';

export function useVariant(product) {
  const [colourId, setColourId] = useState(() => (product.colours.find((c) => c.variants.some((v) => v.stock > 0)) || product.colours[0])?._id);
  const [sizeLabel, setSize] = useState(null);
  const colour = product.colours.find((c) => c._id === colourId) || product.colours[0];
  // Keep the chosen size across colours only when that colour actually has it in stock.
  const variant = colour?.variants.find((v) => v.sizeLabel === sizeLabel && v.stock > 0);
  return { colour, variant, setColourId, setSize };
}

export function Quantity({ value, max, onChange, label = 'Quantity' }) {
  return (
    <div className="inline-flex items-center border border-gray-300" role="group" aria-label={label}>
      <button type="button" className="h-11 w-10 disabled:opacity-30" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Decrease quantity"><Minus size={14} className="mx-auto" /></button>
      <span className="w-9 text-center text-sm" aria-live="polite">{value}</span>
      <button type="button" className="h-11 w-10 disabled:opacity-30" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Increase quantity"><Plus size={14} className="mx-auto" /></button>
    </div>
  );
}

function SizeGuide({ open, onClose, sizes }) {
  const { data } = useFetch('/meta', undefined, { skip: !open });
  const rows = (data?.sizes || []).filter((s) => sizes.includes(s.label));
  return (
    <Modal open={open} onClose={onClose} title="Size guide">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b">{['Size', 'Chest', 'Waist', 'Hip', 'Length / height'].map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
          <tbody>{rows.map((s) => <tr key={s._id} className="border-b"><th className="py-2 pr-3">{s.label}</th>{[s.chest, s.waist, s.hip, s.length].map((v, i) => <td key={i} className="pr-3">{v || '—'}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {data && !rows.length && <p className="text-sm text-muted">No measurements have been added for these sizes.</p>}
      <p className="mt-3 text-xs text-muted">Measurements are body measurements and are a guide only.</p>
    </Modal>
  );
}

export default function BuyBox({ product, selection, onDone }) {
  const { colour, variant, setColourId, setSize } = selection;
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [needSize, setNeedSize] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const money = useMoney();
  const saved = useSelector((s) => s.wishlist.items.some((i) => i._id === product._id));
  const quantity = variant ? Math.min(qty, variant.stock, 20) : 1;
  const soldOut = !colour?.variants.some((v) => v.stock > 0);
  const price = variant?.price ?? product.price;

  const buy = async (then) => {
    if (!variant) { setNeedSize(true); return; }
    setBusy(true);
    const ok = await dispatch(addToCart(product._id, variant._id, quantity, { open: !then }));
    setBusy(false);
    if (ok) { onDone?.(); if (then) navigate(then); }
  };

  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-3">
        <span className={cx('text-2xl font-semibold', product.discountPercent > 0 && 'text-red-800')}>{money(price)}</span>
        {product.discountPercent > 0 && price === product.price && <><s className="text-muted">{money(product.regularPrice)}</s><span className="bg-ink px-2 py-0.5 text-xs font-bold text-white">-{product.discountPercent}%</span></>}
      </p>
      <fieldset className="mt-6">
        <legend className="label">Colour: <span className="text-ink">{colour?.name}</span></legend>
        <div className="flex flex-wrap gap-2">
          {product.colours.map((c) => (
            <button key={c._id} type="button" title={c.name} aria-label={c.name} aria-pressed={c._id === colour?._id} onClick={() => { setColourId(c._id); setQty(1); }}
              className={cx('h-10 w-10 rounded-full border-2 p-0.5', c._id === colour?._id ? 'border-ink' : 'border-transparent')}>
              <span className="block h-full w-full rounded-full border border-gray-300" style={{ background: c.hex }} />
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="label">Size</legend>
        <div className="flex flex-wrap gap-2">
          {colour?.variants.map((v) => (
            <button key={v._id} type="button" disabled={v.stock < 1} aria-pressed={variant?._id === v._id} onClick={() => { setSize(v.sizeLabel); setQty(1); setNeedSize(false); }}
              className={cx('min-h-[44px] min-w-[48px] border px-3 text-sm', variant?._id === v._id ? 'border-ink bg-ink text-white' : 'border-gray-300 hover:border-ink', v.stock < 1 && 'cursor-not-allowed text-gray-400 line-through hover:border-gray-300')}>
              {v.sizeLabel}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setGuide(true)} className="mt-3 inline-flex items-center gap-1.5 text-xs underline underline-offset-4"><Ruler size={14} /> Size guide</button>
      </fieldset>
      <p className="mt-4 min-h-[20px] text-sm" aria-live="polite">
        {soldOut ? <span className="text-red-800">Sold out in {colour?.name}</span>
          : variant ? <span className={variant.stock <= 3 ? 'text-amber-800' : 'text-emerald-800'}>{variant.stock <= 3 ? `Only ${variant.stock} left` : `${variant.stock} in stock`} <span className="text-muted">· SKU {variant.sku}</span></span>
            : needSize ? <span role="alert" className="text-red-800">Please choose a size</span> : <span className="text-muted">Choose a size to see availability</span>}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Quantity value={quantity} max={Math.min(variant?.stock || 1, 20)} onChange={setQty} />
        <Button className="flex-1" loading={busy} disabled={soldOut} onClick={() => buy()}>Add to cart</Button>
        <button type="button" className="btn-ghost w-12 px-0" aria-pressed={saved} aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'} onClick={() => dispatch(toggleWish(product._id))}><Heart size={18} className={cx(saved && 'fill-ink')} /></button>
      </div>
      <Button variant="outline" className="mt-3 w-full" disabled={soldOut || busy} onClick={() => buy('/checkout')}>Buy now</Button>
      <SizeGuide open={guide} onClose={() => setGuide(false)} sizes={product.sizes} />
    </div>
  );
}
