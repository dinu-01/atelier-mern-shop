import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { PageLoader } from '../components/common/ui';

const AdminLayout = lazy(() => import('../layouts/AdminLayout'));
const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const AdminLogin = page(() => import('../pages/admin/Login'));
const Dashboard = page(() => import('../pages/admin/Dashboard'));
const Products = page(() => import('../pages/admin/Products'));
const ProductForm = page(() => import('../pages/admin/ProductForm'));
const Resource = page(() => import('../pages/admin/Resources'));
const Inventory = page(() => import('../pages/admin/Inventory'));
const orders = () => import('../pages/admin/Orders');
const Orders = page(orders);
const OrderDetail = page(orders, 'OrderDetail');
const AdminInvoice = page(orders, 'AdminInvoice');
const people = () => import('../pages/admin/People');
const Returns = page(people, 'Returns');
const Customers = page(people, 'Customers');
const CustomerDetail = page(people, 'CustomerDetail');
const Reviews = page(people, 'Reviews');
const Notifications = page(people, 'Notifications');
const AuditLog = page(people, 'AuditLog');
const Reports = page(() => import('../pages/admin/Reports'));
const Settings = page(() => import('../pages/admin/Settings'));
const NotFound = page(() => import('../pages/customer/NotFound'));
const Unauthorized = page(() => import('../pages/customer/NotFound'), 'Unauthorized');

/** UI guard only: every admin endpoint also checks the role on the server. */
function RequireAdmin({ children }) {
  const { user, ready } = useSelector((s) => s.auth);
  const { pathname } = useLocation();
  if (!ready) return <PageLoader />;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: pathname }} />;
  return user.role === 'admin' ? children : <Unauthorized />;
}

export default function AdminRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route path="orders/:id/invoice" element={<RequireAdmin><AdminInvoice /></RequireAdmin>} />
        <Route element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="products/new" element={<ProductForm />} />
          <Route path="products/:id/edit" element={<ProductForm />} />
          {['categories', 'subcategories', 'brands', 'colours', 'sizes', 'coupons', 'banners', 'delivery-rules', 'newsletter'].map((name) => <Route key={name} path={name} element={<Resource key={name} name={name} />} />)}
          <Route path="inventory" element={<Inventory />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="returns" element={<Returns />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<CustomerDetail />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="audit-log" element={<AuditLog />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
