import { Suspense } from 'react';
import { Link, useLocation, useOutlet } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { motion } from 'framer-motion';
import { ShoppingBag } from 'lucide-react';
import Header from '../components/layout/Header';
import Footer from '../components/layout/Footer';
import QuickView from '../components/products/QuickView';
import { CartLines, Totals } from '../components/cart/CartParts';
import { Drawer, Empty, PageLoader } from '../components/common/ui';
import ErrorBoundary from '../components/common/ErrorBoundary';
import { openCart } from '../store';

function CartDrawer() {
  const open = useSelector((s) => s.ui.cartOpen);
  const view = useSelector((s) => s.cart.view);
  const dispatch = useDispatch();
  const close = () => dispatch(openCart(false));
  return (
    <Drawer open={open} onClose={close} title="Your bag">
      {!view.lines.length ? (
        <Empty icon={ShoppingBag} title="Your bag is empty"><Link to="/shop" onClick={close} className="btn-primary">Continue shopping</Link></Empty>
      ) : (
        <>
          <CartLines compact onNavigate={close} />
          <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-3 border-t bg-white p-5">
            <Totals quote={view} />
            <Link to="/checkout" onClick={close} className="btn-primary w-full">Checkout</Link>
            <Link to="/cart" onClick={close} className="btn-outline w-full">View cart</Link>
          </div>
        </>
      )}
    </Drawer>
  );
}

export default function StoreLayout() {
  const { pathname } = useLocation();
  const outlet = useOutlet();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[90] focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      <Header />
      <main id="main" className="flex-1">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageLoader />}>
            <motion.div key={pathname.split('/')[1]} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>{outlet}</motion.div>
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <CartDrawer />
      <QuickView />
    </div>
  );
}
