import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ShoppingBag } from 'lucide-react';
import { clearCart } from '../../store';
import { useMeta } from '../../hooks';
import { Button, Empty, PageLoader, useConfirm } from '../../components/common/ui';
import { CartLines, CouponForm, Totals } from '../../components/cart/CartParts';

export default function Cart() {
  useMeta('Shopping cart');
  const { view, loading } = useSelector((s) => s.cart);
  const dispatch = useDispatch();
  const confirm = useConfirm();
  if (!view.lines.length) {
    return loading ? <PageLoader /> : <Empty icon={ShoppingBag} title="Your bag is empty" text="Pieces you add will appear here."><Link to="/shop" className="btn-primary">Continue shopping</Link></Empty>;
  }
  return (
    <div className="page py-8">
      <h1 className="h-section">Shopping cart</h1>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <CartLines />
          <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
            <Link to="/shop" className="link text-sm">Continue shopping</Link>
            <button type="button" className="text-sm underline" onClick={async () => { if (await confirm({ message: 'Remove every item from your bag?', action: 'Clear cart' })) dispatch(clearCart()); }}>Clear cart</button>
          </div>
        </div>
        <aside className="h-fit space-y-4 bg-ivory p-6 lg:sticky lg:top-24">
          <h2 className="font-semibold">Order summary</h2>
          <CouponForm />
          <Totals quote={view} />
          {view.hasProblems ? <><p role="alert" className="text-sm text-red-800">Fix the items marked above before checking out.</p><Button className="w-full" disabled>Proceed to checkout</Button></>
            : <Link to="/checkout" className="btn-primary w-full">Proceed to checkout</Link>}
        </aside>
      </div>
    </div>
  );
}
