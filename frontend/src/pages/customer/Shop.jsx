import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { SearchX, SlidersHorizontal } from 'lucide-react';
import { useDebounce, useFetch, useMeta } from '../../hooks';
import { Button, Drawer, Empty, ErrorState, Pagination } from '../../components/common/ui';
import { GridSkeleton, ProductGrid } from '../../components/products/ProductCard';
import { cx } from '../../utils';

const SORTS = [['newest', 'Newest'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['best-selling', 'Best selling'], ['rating', 'Highest rated'], ['popular', 'Most popular']];
const FILTER_KEYS = ['brand', 'minPrice', 'maxPrice', 'colour', 'size', 'rating', 'inStock', 'discount', 'sale', 'newArrival', 'featured', 'tag'];
const GRID = 'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4';

/** Text/number input that writes to the URL after the user pauses. */
function Debounced({ value, onCommit, ...p }) {
  const [v, setV] = useState(value);
  const slow = useDebounce(v, 450);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => { if (slow !== value) onCommit(slow); }, [slow]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input className="input" value={v} onChange={(e) => setV(e.target.value)} {...p} />;
}

function Filters({ params, set, toggle, facets, category, subcategory }) {
  const { categories } = useSelector((s) => s.settings);
  const has = (key, v) => (params.get(key) || '').split(',').includes(v);
  const current = categories.find((c) => c.slug === category);
  const block = 'border-b py-4';
  const check = (label, key) => (
    <label key={key} className="flex cursor-pointer items-center gap-2 py-1 text-sm"><input type="checkbox" className="h-4 w-4 accent-ink" checked={params.get(key) === 'true'} onChange={(e) => set({ [key]: e.target.checked ? 'true' : '' })} />{label}</label>
  );
  return (
    <div>
      <div className={block}>
        <p className="label">Category</p>
        <ul className="space-y-1 text-sm">
          <li><Link to="/shop" className={cx('hover:underline', !category && 'font-semibold')}>All products</Link></li>
          {categories.map((c) => <li key={c._id}><Link to={`/shop/${c.slug}`} className={cx('hover:underline', category === c.slug && 'font-semibold')}>{c.name}</Link></li>)}
        </ul>
      </div>
      {current && (
        <div className={block}>
          <p className="label">Subcategory</p>
          <ul className="space-y-1 text-sm">{current.subcategories.map((s) => <li key={s._id}><Link to={`/shop/${category}/${s.slug}`} className={cx('hover:underline', subcategory === s.slug && 'font-semibold')}>{s.name}</Link></li>)}</ul>
        </div>
      )}
      <div className={block}>
        <p className="label">Price (Rs.)</p>
        <div className="flex gap-2">
          <Debounced type="number" min="0" placeholder="Min" aria-label="Minimum price" value={params.get('minPrice') || ''} onCommit={(v) => set({ minPrice: v })} />
          <Debounced type="number" min="0" placeholder="Max" aria-label="Maximum price" value={params.get('maxPrice') || ''} onCommit={(v) => set({ maxPrice: v })} />
        </div>
      </div>
      {facets?.colours.length > 0 && (
        <div className={block}>
          <p className="label">Colour</p>
          <div className="flex flex-wrap gap-2">
            {facets.colours.map((c) => <button key={c.name} type="button" title={c.name} aria-label={c.name} aria-pressed={has('colour', c.name)} onClick={() => toggle('colour', c.name)} className={cx('h-8 w-8 rounded-full border-2 p-0.5', has('colour', c.name) ? 'border-ink' : 'border-transparent')}><span className="block h-full w-full rounded-full border border-gray-300" style={{ background: c.hex }} /></button>)}
          </div>
        </div>
      )}
      {facets?.sizes.length > 0 && (
        <div className={block}>
          <p className="label">Size</p>
          <div className="flex flex-wrap gap-1.5">{facets.sizes.map((s) => <button key={s} type="button" aria-pressed={has('size', s)} onClick={() => toggle('size', s)} className={cx('min-h-[34px] min-w-[38px] border px-2 text-xs', has('size', s) ? 'border-ink bg-ink text-white' : 'border-gray-300')}>{s}</button>)}</div>
        </div>
      )}
      {facets?.brands.length > 0 && (
        <div className={block}>
          <p className="label">Brand</p>
          {facets.brands.map((b) => <label key={b._id} className="flex cursor-pointer items-center gap-2 py-1 text-sm"><input type="checkbox" className="h-4 w-4 accent-ink" checked={has('brand', b.slug)} onChange={() => toggle('brand', b.slug)} />{b.name}</label>)}
        </div>
      )}
      <div className={block}>
        <p className="label">Rating</p>
        <select className="input" aria-label="Minimum rating" value={params.get('rating') || ''} onChange={(e) => set({ rating: e.target.value })}>
          <option value="">Any rating</option>{[4, 3, 2].map((r) => <option key={r} value={r}>{r} stars and up</option>)}
        </select>
      </div>
      <div className="py-4">{check('In stock only', 'inStock')}{check('Discounted', 'discount')}{check('New arrivals', 'newArrival')}</div>
    </div>
  );
}

export default function Shop() {
  const { category, subcategory } = useParams();
  const [params, setParams] = useSearchParams();
  const { categories } = useSelector((s) => s.settings);
  const [drawer, setDrawer] = useState(false);
  const cat = categories.find((c) => c.slug === category);
  const sub = cat?.subcategories.find((s) => s.slug === subcategory);
  const query = Object.fromEntries(params);
  const title = sub ? sub.name : cat ? cat.name : query.q ? `Results for “${query.q}”` : query.sale === 'true' ? 'Sale' : query.newArrival === 'true' ? 'New arrivals' : query.tag ? `${query.tag} collection` : 'All products';
  useMeta(title, sub?.description || cat?.description);

  const set = (changes, keepPage = false) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v); else next.delete(k);
    if (!keepPage) next.delete('page');
    return next;
  }, { replace: true });
  const toggle = (key, value) => {
    const list = (params.get(key) || '').split(',').filter(Boolean);
    set({ [key]: (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]).join(',') });
  };
  const clear = () => setParams(query.q ? { q: query.q } : {}, { replace: true });

  const { data: facets } = useFetch('/products/facets');
  const { data, error, loading, retry } = useFetch('/products', { ...query, category, subcategory, limit: 12 });
  const active = FILTER_KEYS.filter((k) => params.get(k)).length;
  const filters = <Filters params={params} set={set} toggle={toggle} facets={facets} category={category} subcategory={subcategory} />;

  return (
    <div className="page py-8">
      <nav aria-label="Breadcrumb" className="text-xs text-muted"><Link to="/">Home</Link> / <Link to="/shop">Shop</Link>{cat && <> / <Link to={`/shop/${cat.slug}`}>{cat.name}</Link></>}{sub && <> / {sub.name}</>}</nav>
      <h1 className="h-section mt-2 capitalize">{title}</h1>
      {(sub?.description || cat?.description) && <p className="mt-1 text-sm text-muted">{sub?.description || cat.description}</p>}

      {cat && (
        <ul className="mt-5 flex gap-2 overflow-x-auto pb-1" aria-label="Subcategories">
          <li><Link to={`/shop/${cat.slug}`} className={cx('block whitespace-nowrap border px-4 py-2 text-xs', !sub ? 'border-ink bg-ink text-white' : 'border-gray-300')}>All</Link></li>
          {cat.subcategories.map((s) => <li key={s._id}><Link to={`/shop/${cat.slug}/${s.slug}`} className={cx('block whitespace-nowrap border px-4 py-2 text-xs', subcategory === s.slug ? 'border-ink bg-ink text-white' : 'border-gray-300')}>{s.name}</Link></li>)}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-y py-3">
        <Button variant="ghost" className="btn-sm lg:hidden" onClick={() => setDrawer(true)}><SlidersHorizontal size={14} /> Filters{active ? ` (${active})` : ''}</Button>
        <div className="min-w-[180px] flex-1 sm:max-w-xs"><Debounced placeholder="Search name or SKU" aria-label="Search within products" value={params.get('q') || ''} onCommit={(v) => set({ q: v })} /></div>
        <p className="text-sm text-muted" aria-live="polite">{data ? `${data.total} item${data.total === 1 ? '' : 's'}` : ''}</p>
        {active > 0 && <button type="button" onClick={clear} className="text-xs underline">Clear filters</button>}
        <select className="input ml-auto w-auto" aria-label="Sort products" value={params.get('sort') || 'newest'} onChange={(e) => set({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      <div className="mt-6 flex gap-8">
        <aside aria-label="Filters" className="hidden w-60 shrink-0 lg:block">{filters}</aside>
        <div className="min-w-0 flex-1">
          {error ? <ErrorState message={error} onRetry={retry} />
            : loading ? <GridSkeleton count={8} className={GRID} />
              : !data.items.length ? <Empty icon={SearchX} title="Nothing matches yet" text="Try removing a filter or searching for something else."><Button variant="outline" onClick={() => setParams({})}>Reset</Button></Empty>
                : <><ProductGrid products={data.items} className={GRID} /><Pagination page={data.page} pages={data.pages} onChange={(p) => { set({ page: String(p) }, true); window.scrollTo(0, 0); }} /></>}
        </div>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" side="left">
        {filters}
        <Button className="mt-2 w-full" onClick={() => setDrawer(false)}>Show {data?.total ?? ''} results</Button>
      </Drawer>
    </div>
  );
}
