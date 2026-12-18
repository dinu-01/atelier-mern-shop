import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { openCart, signOut } from '../../store';
import { useDebounce, useFetch } from '../../hooks';
import { Drawer, Img, useMoney } from '../common/ui';
import { cx } from '../../utils';

export function Logo({ light }) {
  const { logo, shopName } = useSelector((s) => s.settings);
  return (
    <Link to="/" aria-label={`${shopName} home`} className="inline-flex shrink-0 items-center">
      {logo ? <Img src={logo} alt={shopName} eager className="h-8 max-w-[150px] object-contain" />
        : <span className={cx('font-serif text-xl tracking-[0.22em] sm:text-2xl', light && 'text-white')}>{shopName}</span>}
    </Link>
  );
}

function Announcement() {
  const messages = useSelector((s) => s.settings.announcements);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (messages.length < 2) return undefined;
    const t = setInterval(() => setI((n) => n + 1), 4500);
    return () => clearInterval(t);
  }, [messages.length]);
  if (!messages.length) return null;
  return <div className="no-print bg-ink px-4 py-2 text-center text-[11px] font-medium uppercase tracking-[0.18em] text-white">{messages[i % messages.length]}</div>;
}

function SearchPanel({ close }) {
  const [term, setTerm] = useState('');
  const q = useDebounce(term.trim());
  const navigate = useNavigate();
  const money = useMoney();
  const { data, loading } = useFetch('/products', { q, limit: 4 }, { skip: q.length < 2 });
  const submit = (e) => { e.preventDefault(); if (term.trim()) { navigate(`/shop?q=${encodeURIComponent(term.trim())}`); close(); } };
  return (
    <div className="border-t bg-white shadow-soft">
      <div className="page py-4">
        <form onSubmit={submit} role="search" className="flex items-center gap-3 border-b border-ink">
          <Search size={18} />
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && close()} placeholder="Search by product name or SKU" aria-label="Search products" className="h-12 min-w-0 flex-1 outline-none" />
          <button type="button" onClick={close} aria-label="Close search"><X size={18} /></button>
        </form>
        {q.length >= 2 && (
          <div aria-live="polite" className="mt-3">
            {loading ? <p className="text-sm text-muted">Searching…</p> : !data?.items.length ? <p className="text-sm text-muted">No matches for “{q}”.</p> : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.items.map((p) => (
                  <li key={p._id}><Link to={`/product/${p.slug}`} onClick={close} className="flex items-center gap-3 hover:bg-ivory">
                    <Img src={p.image} alt="" className="h-20 w-16 object-cover" />
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{p.name}</span><span className="text-xs text-muted">{money(p.price)}</span></span>
                  </Link></li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Header() {
  const { categories } = useSelector((s) => s.settings);
  const user = useSelector((s) => s.auth.user);
  const wishCount = useSelector((s) => s.wishlist.items.length);
  const bagCount = useSelector((s) => s.cart.view.lines.reduce((n, l) => n + l.quantity, 0));
  const [mega, setMega] = useState(null);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [open, setOpen] = useState(null);
  const location = useLocation();
  const dispatch = useDispatch();
  useEffect(() => { setMega(null); setMenu(false); setSearch(false); }, [location.pathname, location.search]);

  const extra = [['New Arrivals', '/shop?newArrival=true'], ['Collections', '/collections'], ['Sale', '/shop?sale=true']];
  const short = (c) => c.name.replace(/['’]s? Fashion$/i, '');
  const navClass = 'flex h-full items-center px-2 text-[11px] font-semibold uppercase tracking-[0.14em] hover:text-gold-deep xl:px-3';
  const badge = (n) => n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-deep px-1 text-[9px] font-bold text-white">{n}</span>;
  const current = categories.find((c) => c._id === mega);

  return (
    <>
      <Announcement />
      <header className="no-print sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur" onMouseLeave={() => setMega(null)} onKeyDown={(e) => e.key === 'Escape' && setMega(null)}>
        <div className="page flex h-16 items-center justify-between gap-2 lg:h-[72px]">
          <button type="button" className="icon-btn -ml-2 lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={22} /></button>
          <Logo />
          <nav aria-label="Main" className="hidden h-full items-stretch lg:flex">
            <NavLink to="/" className={navClass} onMouseEnter={() => setMega(null)}>Home</NavLink>
            {categories.map((c) => (
              <div key={c._id} className="flex items-stretch" onMouseEnter={() => setMega(c._id)}>
                <NavLink to={`/shop/${c.slug}`} className={navClass}>{short(c)}</NavLink>
                <button type="button" aria-label={`Show ${c.name} menu`} aria-expanded={mega === c._id} onClick={() => setMega(mega === c._id ? null : c._id)} className="-ml-2 px-1"><ChevronDown size={12} /></button>
              </div>
            ))}
            {extra.map(([label, to]) => <Link key={label} to={to} className={cx(navClass, label === 'Sale' && 'text-red-800')} onMouseEnter={() => setMega(null)}>{label}</Link>)}
          </nav>
          <div className="flex items-center">
            <button type="button" className="icon-btn" aria-label="Search" aria-expanded={search} onClick={() => setSearch(!search)}><Search size={20} /></button>
            <div className="group relative">
              <Link to={user ? (user.role === 'admin' ? '/admin' : '/account') : '/login'} className="icon-btn" aria-label={user ? 'My account' : 'Sign in'}><User size={20} /></Link>
              {user && (
                <div className="invisible absolute right-0 top-full w-44 border bg-white py-1 text-sm opacity-0 shadow-soft transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  <p className="truncate px-4 py-2 text-xs text-muted">{user.firstName} {user.lastName}</p>
                  {user.role === 'admin' ? <Link className="block px-4 py-2 hover:bg-ivory" to="/admin">Admin dashboard</Link>
                    : [['My account', '/account'], ['My orders', '/account/orders']].map(([l, t]) => <Link key={t} className="block px-4 py-2 hover:bg-ivory" to={t}>{l}</Link>)}
                  <button type="button" className="block w-full px-4 py-2 text-left hover:bg-ivory" onClick={() => dispatch(signOut())}>Sign out</button>
                </div>
              )}
            </div>
            <Link to="/wishlist" className="icon-btn hidden min-[360px]:inline-flex" aria-label={`Wishlist, ${wishCount} items`}><Heart size={20} />{badge(wishCount)}</Link>
            <button type="button" className="icon-btn" aria-label={`Shopping bag, ${bagCount} items`} onClick={() => dispatch(openCart(true))}><ShoppingBag size={20} />{badge(bagCount)}</button>
          </div>
        </div>
        <AnimatePresence>
          {current && (
            <motion.div key="mega" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute inset-x-0 top-full hidden border-t bg-white shadow-soft lg:block">
              <div className="page grid grid-cols-[1fr_1fr_260px] gap-10 py-8">
                <div>
                  <p className="eyebrow mb-3">{current.name}</p>
                  <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                    {current.subcategories.map((s) => <li key={s._id}><Link className="hover:text-gold-deep hover:underline" to={`/shop/${current.slug}/${s.slug}`}>{s.name}</Link></li>)}
                  </ul>
                </div>
                <div className="text-sm">
                  <p className="eyebrow mb-3">Discover</p>
                  <ul className="space-y-2">
                    <li><Link className="hover:underline" to={`/shop/${current.slug}`}>View all</Link></li>
                    <li><Link className="hover:underline" to={`/shop/${current.slug}?newArrival=true`}>New in</Link></li>
                    <li><Link className="hover:underline" to={`/shop/${current.slug}?sort=best-selling`}>Best sellers</Link></li>
                    <li><Link className="hover:underline" to={`/shop/${current.slug}?sale=true`}>On sale</Link></li>
                  </ul>
                </div>
                <Link to={`/shop/${current.slug}`} className="group relative block h-56 overflow-hidden"><Img src={current.image} alt={current.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /></Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {search && <div className="absolute inset-x-0 top-full"><SearchPanel close={() => setSearch(false)} /></div>}
      </header>

      <Drawer open={menu} onClose={() => setMenu(false)} side="left" title="Menu">
        <nav aria-label="Mobile" className="divide-y text-sm">
          <Link to="/" className="block py-3 font-semibold">Home</Link>
          {categories.map((c) => (
            <div key={c._id}>
              <button type="button" className="flex w-full items-center justify-between py-3 font-semibold" aria-expanded={open === c._id} onClick={() => setOpen(open === c._id ? null : c._id)}>
                {c.name}<ChevronDown size={16} className={cx('transition', open === c._id && 'rotate-180')} />
              </button>
              {open === c._id && (
                <ul className="grid grid-cols-2 gap-x-3 pb-3">
                  <li><Link className="block py-2 underline" to={`/shop/${c.slug}`}>View all</Link></li>
                  {c.subcategories.map((s) => <li key={s._id}><Link className="block py-2" to={`/shop/${c.slug}/${s.slug}`}>{s.name}</Link></li>)}
                </ul>
              )}
            </div>
          ))}
          {extra.map(([label, to]) => <Link key={label} to={to} className="block py-3 font-semibold">{label}</Link>)}
          <Link to="/wishlist" className="block py-3">Wishlist ({wishCount})</Link>
          <Link to={user ? (user.role === 'admin' ? '/admin' : '/account') : '/login'} className="block py-3">{user ? 'My account' : 'Sign in / Register'}</Link>
        </nav>
      </Drawer>
    </>
  );
}
