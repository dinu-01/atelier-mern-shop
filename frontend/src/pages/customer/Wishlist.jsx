import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Heart } from 'lucide-react';
import { quickView, toggleWish } from '../../store';
import { useMeta } from '../../hooks';
import { Button, Empty } from '../../components/common/ui';
import ProductCard, { GRID } from '../../components/products/ProductCard';

export default function Wishlist() {
  useMeta('Wishlist');
  const items = useSelector((s) => s.wishlist.items);
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  if (!items.length) return <Empty icon={Heart} title="Your wishlist is empty" text="Tap the heart on any piece to save it for later."><Link to="/shop" className="btn-primary">Discover pieces</Link></Empty>;
  return (
    <div className="page py-8">
      <h1 className="h-section">Wishlist <span className="text-lg text-muted">({items.length})</span></h1>
      {!user && <p className="mt-2 text-sm text-muted">Saved on this device. <Link className="link" to="/login">Sign in</Link> to keep it in your account.</p>}
      <div className={`mt-6 ${GRID}`}>
        {items.map((p) => (
          <div key={p._id} className="flex flex-col">
            <ProductCard product={p} />
            <Button className="btn-sm mt-3" disabled={!p.inStock} onClick={() => dispatch(quickView(p.slug))}>{p.inStock ? 'Choose & add to cart' : 'Out of stock'}</Button>
            <button type="button" className="mt-2 text-xs underline" onClick={() => dispatch(toggleWish(p._id))}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}
