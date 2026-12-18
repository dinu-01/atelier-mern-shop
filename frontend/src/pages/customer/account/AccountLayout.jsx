import { Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { LogOut } from 'lucide-react';
import { signOut } from '../../../store';
import { Img, PageLoader } from '../../../components/common/ui';
import { cx } from '../../../utils';

const LINKS = [['Overview', '/account'], ['Profile', '/account/profile'], ['Password', '/account/password'], ['Addresses', '/account/addresses'], ['My orders', '/account/orders'], ['Returns', '/account/returns'], ['My reviews', '/account/reviews'], ['Wishlist', '/wishlist'], ['Recently viewed', '/account/recently-viewed'], ['Notifications', '/account/notifications']];

export default function AccountLayout() {
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  return (
    <div className="page grid gap-8 py-8 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="min-w-0">
        <div className="mb-4 flex items-center gap-3">
          {user.avatar ? <Img src={user.avatar} alt="" className="h-12 w-12 rounded-full object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-beige font-serif text-lg">{user.firstName[0]}</span>}
          <div className="min-w-0"><p className="truncate font-semibold">{user.firstName} {user.lastName}</p><p className="truncate text-xs text-muted">{user.email}</p></div>
        </div>
        <nav aria-label="Account" className="flex gap-1 overflow-x-auto pb-2 text-sm lg:flex-col lg:overflow-visible">
          {LINKS.map(([label, to]) => <NavLink key={to} to={to} end={to === '/account'} className={({ isActive }) => cx('whitespace-nowrap px-3 py-2', isActive ? 'bg-ink text-white' : 'hover:bg-ivory')}>{label}</NavLink>)}
          <button type="button" className="flex items-center gap-2 whitespace-nowrap px-3 py-2 text-left hover:bg-ivory" onClick={() => dispatch(signOut())}><LogOut size={15} /> Logout</button>
        </nav>
      </aside>
      <div className="min-w-0"><Suspense key={pathname} fallback={<PageLoader />}><Outlet /></Suspense></div>
    </div>
  );
}
