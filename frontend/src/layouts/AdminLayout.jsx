import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { BarChart3, Bell, Boxes, ChevronRight, ExternalLink, FileClock, Image, LayoutDashboard, LogOut, Mail, Menu, MessageSquare, Palette, PanelLeftClose, PanelLeftOpen, Percent, RotateCcw, Ruler, Search, Settings, Shirt, ShoppingBag, Tag, Tags, Truck, Users, X } from 'lucide-react';
import { signOut } from '../store';
import { get, patch } from '../services/api';
import ErrorBoundary from '../components/common/ErrorBoundary';
import { PageLoader } from '../components/common/ui';
import { cx, dateTime, readStore, writeStore } from '../utils';

const NAV = [
  ['Overview', [['Dashboard', '/admin', LayoutDashboard], ['Reports', '/admin/reports', BarChart3]]],
  ['Sales', [['Orders', '/admin/orders', ShoppingBag], ['Returns', '/admin/returns', RotateCcw], ['Customers', '/admin/customers', Users], ['Coupons', '/admin/coupons', Percent], ['Delivery', '/admin/delivery-rules', Truck]]],
  ['Catalogue', [['Products', '/admin/products', Shirt], ['Inventory', '/admin/inventory', Boxes], ['Categories', '/admin/categories', Tags], ['Subcategories', '/admin/subcategories', Tag], ['Brands', '/admin/brands', Tag], ['Colours', '/admin/colours', Palette], ['Sizes', '/admin/sizes', Ruler], ['Reviews', '/admin/reviews', MessageSquare]]],
  ['Shop', [['Banners & homepage', '/admin/banners', Image], ['Newsletter', '/admin/newsletter', Mail], ['Settings', '/admin/settings', Settings], ['Audit log', '/admin/audit-log', FileClock]]],
];

function SidebarLinks({ collapsed }) {
  return (
    <nav aria-label="Admin" className="flex-1 overflow-y-auto py-3">
      {NAV.map(([group, links]) => (
        <div key={group} className="mb-3">
          {!collapsed && <p className="px-5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">{group}</p>}
          {links.map(([label, to, Icon]) => (
            <NavLink key={to} to={to} end={to === '/admin'} title={label} aria-label={label}
              className={({ isActive }) => cx('flex items-center gap-3 px-5 py-2 text-sm', isActive ? 'bg-white/10 font-semibold text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white', collapsed && 'justify-center px-0')}>
              <Icon size={17} strokeWidth={1.7} />{!collapsed && label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Notifications() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const load = () => get('/admin/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 45000); return () => clearInterval(t); }, []);
  useEffect(() => { setOpen(false); }, [pathname]);
  return (
    <div className="relative">
      <button type="button" className="icon-btn" aria-label={`Notifications, ${data.unread} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell size={19} />
        {data.unread > 0 && <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-700 px-1 text-[9px] font-bold text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute -right-12 top-full z-30 w-[min(86vw,330px)] border bg-white shadow-soft">
          <div className="flex justify-between border-b px-3 py-2 text-sm font-semibold">Notifications
            {data.unread > 0 && <button type="button" className="text-xs font-normal underline" onClick={async () => { await patch('/admin/notifications/read'); load(); }}>Mark all read</button>}
          </div>
          <ul className="max-h-80 divide-y overflow-y-auto">
            {data.items.slice(0, 8).map((n) => <li key={n._id} className={n.readAt ? '' : 'bg-sky-50'}><Link to={n.link || '/admin/notifications'} className="block px-3 py-2 text-sm"><b className="block">{n.title}</b>{n.message}<span className="block text-xs text-muted">{dateTime(n.createdAt)}</span></Link></li>)}
            {!data.items.length && <li className="px-3 py-6 text-center text-sm text-muted">Nothing yet</li>}
          </ul>
          <Link to="/admin/notifications" className="block border-t py-2 text-center text-xs underline">See all</Link>
        </div>
      )}
    </div>
  );
}

const LABELS = { admin: 'Dashboard', 'delivery-rules': 'Delivery', 'audit-log': 'Audit log', new: 'New', edit: 'Edit' };
function Breadcrumbs() {
  const parts = useLocation().pathname.split('/').filter(Boolean);
  return (
    <nav aria-label="Breadcrumb" className="no-print mb-4 flex flex-wrap items-center gap-1 text-xs text-muted">
      {parts.map((p, i) => {
        const label = LABELS[p] || (/^[a-f\d]{24}$/i.test(p) ? 'Details' : p[0].toUpperCase() + p.slice(1));
        const to = `/${parts.slice(0, i + 1).join('/')}`;
        const last = i === parts.length - 1 || /^[a-f\d]{24}$/i.test(p);
        return <span key={to} className="flex items-center gap-1">{i > 0 && <ChevronRight size={12} />}{last ? <span aria-current={i === parts.length - 1 ? 'page' : undefined}>{label}</span> : <Link className="hover:underline" to={to}>{label}</Link>}</span>;
      })}
    </nav>
  );
}

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(() => readStore('atelier.admin.collapsed', false));
  const [mobile, setMobile] = useState(false);
  const [profile, setProfile] = useState(false);
  const [term, setTerm] = useState('');
  const [scope, setScope] = useState('products');
  const user = useSelector((s) => s.auth.user);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  useEffect(() => { setMobile(false); setProfile(false); }, [pathname]);
  const toggle = () => { writeStore('atelier.admin.collapsed', !collapsed); setCollapsed(!collapsed); };
  const search = (e) => { e.preventDefault(); navigate(`/admin/${scope}?q=${encodeURIComponent(term.trim())}`); };

  return (
    <div className="flex min-h-screen bg-soft text-ink">
      <aside className={cx('no-print sticky top-0 hidden h-screen shrink-0 flex-col bg-navy lg:flex', collapsed ? 'w-16' : 'w-60')}>
        <p className="border-b border-white/10 py-4 text-center font-serif tracking-[0.2em] text-white">{collapsed ? 'A' : 'ATELIER'}</p>
        <SidebarLinks collapsed={collapsed} />
      </aside>
      {mobile && (
        <div className="fixed inset-0 z-50 bg-black/50 lg:hidden" onClick={(e) => e.target === e.currentTarget && setMobile(false)}>
          <aside className="flex h-full w-64 flex-col bg-navy">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-white"><span className="font-serif tracking-[0.2em]">ATELIER</span><button type="button" onClick={() => setMobile(false)} aria-label="Close menu"><X size={20} /></button></div>
            <SidebarLinks />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-white px-3 sm:px-5">
          <button type="button" className="icon-btn lg:hidden" aria-label="Open menu" onClick={() => setMobile(true)}><Menu size={20} /></button>
          <button type="button" className="icon-btn hidden lg:inline-flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggle}>{collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button>
          <form onSubmit={search} role="search" className="flex min-w-0 max-w-md flex-1 items-center border border-gray-200">
            <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Search in" className="hidden h-9 border-r bg-soft px-2 text-xs sm:block">
              <option value="products">Products</option><option value="orders">Orders</option><option value="customers">Customers</option>
            </select>
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search…" aria-label="Search" className="h-9 min-w-0 flex-1 px-3 text-sm outline-none" />
            <button type="submit" aria-label="Run search" className="px-2"><Search size={16} /></button>
          </form>
          <div className="ml-auto flex items-center gap-1">
            <Link to="/" className="icon-btn hidden sm:inline-flex" aria-label="View shop" title="View shop"><ExternalLink size={18} /></Link>
            <Notifications />
            <div className="relative">
              <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full bg-navy text-sm font-semibold text-white" aria-label="Profile menu" aria-expanded={profile} onClick={() => setProfile(!profile)}>{user.firstName[0]}</button>
              {profile && (
                <div className="absolute right-0 top-full z-30 mt-2 w-52 border bg-white py-1 text-sm shadow-soft">
                  <p className="truncate px-3 py-2 text-xs text-muted">{user.email}</p>
                  <Link className="block px-3 py-2 hover:bg-soft" to="/account/password">Change password</Link>
                  <Link className="block px-3 py-2 hover:bg-soft" to="/account/profile">My profile</Link>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-soft" onClick={() => dispatch(signOut())}><LogOut size={14} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-3 sm:p-6">
          <Breadcrumbs />
          <ErrorBoundary resetKey={pathname}><Suspense fallback={<PageLoader />}><Outlet /></Suspense></ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
