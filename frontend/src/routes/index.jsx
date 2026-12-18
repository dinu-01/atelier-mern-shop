import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import StoreLayout from '../layouts/StoreLayout';
import { PageLoader } from '../components/common/ui';
import AdminRoutes from './admin';

const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const Home = page(() => import('../pages/customer/Home'));
const Shop = page(() => import('../pages/customer/Shop'));
const Product = page(() => import('../pages/customer/Product'));
const Cart = page(() => import('../pages/customer/Cart'));
const Wishlist = page(() => import('../pages/customer/Wishlist'));
const Checkout = page(() => import('../pages/customer/Checkout'));
const OrderSuccess = page(() => import('../pages/customer/OrderSuccess'));
const info = () => import('../pages/customer/Info');
const Policy = page(info, 'Policy');
const Contact = page(info, 'Contact');
const Collections = page(info, 'Collections');
const notFound = () => import('../pages/customer/NotFound');
const NotFound = page(notFound);
const Unauthorized = page(notFound, 'Unauthorized');
const auth = () => import('../pages/auth/AuthPages');
const Login = page(auth, 'Login');
const Register = page(auth, 'Register');
const ForgotPassword = page(auth, 'ForgotPassword');
const ResetPassword = page(auth, 'ResetPassword');
const AccountLayout = page(() => import('../pages/customer/account/AccountLayout'));
const acc = () => import('../pages/customer/account/Pages');
const [Overview, Profile, Password, Addresses, Orders, Returns, Reviews, RecentlyViewed, Notifications] = ['Overview', 'Profile', 'Password', 'Addresses', 'Orders', 'Returns', 'Reviews', 'RecentlyViewed', 'Notifications'].map((n) => page(acc, n));
const detail = () => import('../pages/customer/account/OrderDetail');
const OrderDetail = page(detail);
const InvoicePage = page(detail, 'InvoicePage');

function RequireUser({ children }) {
  const { user, ready } = useSelector((s) => s.auth);
  const { pathname } = useLocation();
  if (!ready) return <PageLoader />;
  return user ? children : <Navigate to="/login" replace state={{ from: pathname }} />;
}

export default function AppRoutes() {
  const guard = (el) => <RequireUser>{el}</RequireUser>;
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/admin/*" element={<AdminRoutes />} />
        <Route path="/account/orders/:id/invoice" element={guard(<InvoicePage />)} />
        <Route element={<StoreLayout />}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="shop/:category" element={<Shop />} />
          <Route path="shop/:category/:subcategory" element={<Shop />} />
          <Route path="product/:slug" element={<Product />} />
          <Route path="collections" element={<Collections />} />
          <Route path="cart" element={<Cart />} />
          <Route path="wishlist" element={<Wishlist />} />
          <Route path="checkout" element={guard(<Checkout />)} />
          <Route path="order-success/:id" element={guard(<OrderSuccess />)} />
          <Route path="account" element={guard(<AccountLayout />)}>
            <Route index element={<Overview />} />
            <Route path="profile" element={<Profile />} />
            <Route path="password" element={<Password />} />
            <Route path="addresses" element={<Addresses />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/:id" element={<OrderDetail />} />
            <Route path="returns" element={<Returns />} />
            <Route path="reviews" element={<Reviews />} />
            <Route path="recently-viewed" element={<RecentlyViewed />} />
            <Route path="notifications" element={<Notifications />} />
          </Route>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="about" element={<Policy page="about" />} />
          <Route path="privacy-policy" element={<Policy page="privacy" />} />
          <Route path="terms" element={<Policy page="terms" />} />
          <Route path="shipping-policy" element={<Policy page="shipping" />} />
          <Route path="return-policy" element={<Policy page="returns" />} />
          <Route path="contact" element={<Contact />} />
          <Route path="unauthorized" element={<Unauthorized />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
