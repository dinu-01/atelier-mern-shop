import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Eye, Heart } from 'lucide-react';
import { quickView, toggleWish } from '../../store';
import { Img, Skeleton, Stars, useMoney } from '../common/ui';
import { cx } from '../../utils';

export default function ProductCard({ product: p }) {
  const dispatch = useDispatch();
  const money = useMoney();
  const saved = useSelector((s) => s.wishlist.items.some((i) => i._id === p._id));
  const [preview, setPreview] = useState(null);
  return (
    <article className="group flex min-w-0 flex-col">
      <div className="relative aspect-[4/5] overflow-hidden bg-ivory">
        <Link to={`/product/${p.slug}`} aria-label={p.name}>
          <Img src={preview || p.image} alt={p.imageAlt} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
          {!preview && p.hoverImage && <Img src={p.hoverImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
        </Link>
        <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1 text-[10px] font-bold uppercase tracking-wider">
          {p.isNewArrival && <span className="bg-white px-2 py-1">New</span>}
          {p.discountPercent > 0 && <span className="bg-ink px-2 py-1 text-white">-{p.discountPercent}%</span>}
          {!p.inStock && <span className="bg-red-800 px-2 py-1 text-white">Out of stock</span>}
        </div>
        <button type="button" onClick={() => dispatch(toggleWish(p._id))} aria-pressed={saved} aria-label={saved ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`}
          className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 hover:bg-white">
          <Heart size={17} className={cx(saved && 'fill-ink')} />
        </button>
        <button type="button" onClick={() => dispatch(quickView(p.slug))}
          className="absolute inset-x-2 bottom-2 hidden min-h-[40px] items-center justify-center gap-2 bg-white/95 text-[11px] font-semibold uppercase tracking-widest opacity-0 transition focus-visible:opacity-100 group-hover:opacity-100 md:flex">
          <Eye size={15} /> Quick view
        </button>
        <button type="button" onClick={() => dispatch(quickView(p.slug))} aria-label={`Quick view ${p.name}`} className="absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 md:hidden"><Eye size={17} /></button>
      </div>
      <div className="pt-3">
        {p.brand && <p className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{p.brand}</p>}
        <h3 className="truncate text-sm font-medium"><Link to={`/product/${p.slug}`} className="hover:underline">{p.name}</Link></h3>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className={cx('font-semibold', p.discountPercent > 0 && 'text-red-800')}>{money(p.price)}</span>
          {p.discountPercent > 0 && <s className="text-xs text-muted">{money(p.regularPrice)}</s>}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {p.swatches.slice(0, 5).map((c) => (
            <button key={c._id} type="button" title={c.name} aria-label={`Preview ${c.name}`} onMouseEnter={() => setPreview(c.image)} onFocus={() => setPreview(c.image)} onClick={() => setPreview(c.image)} onMouseLeave={() => setPreview(null)} onBlur={() => setPreview(null)}
              className="h-4 w-4 rounded-full border border-gray-300" style={{ background: c.hex }} />
          ))}
        </div>
        <p className="mt-1.5 truncate text-[11px] text-muted">{p.sizes.join(' · ')}</p>
        <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
          <Stars value={p.ratingAverage} size={11} /> {p.ratingCount ? `(${p.ratingCount})` : 'No reviews yet'}
        </p>
      </div>
    </article>
  );
}

export const GRID = 'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4';
export const ProductGrid = ({ products, className = GRID }) => <div className={className}>{products.map((p) => <ProductCard key={p._id} product={p} />)}</div>;
export const GridSkeleton = ({ count = 8, className = GRID }) => (
  <div className={className} role="status" aria-label="Loading products">
    {Array.from({ length: count }, (_, i) => <div key={i}><Skeleton className="aspect-[4/5]" /><Skeleton className="mt-3 h-4 w-3/4" /><Skeleton className="mt-2 h-4 w-1/3" /></div>)}
  </div>
);
