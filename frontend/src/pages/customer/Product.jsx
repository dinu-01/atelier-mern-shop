import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { useFetch, useMeta } from '../../hooks';
import { api, del, errorMessage, asset } from '../../services/api';
import { Button, ErrorState, Field, Img, Skeleton, Stars, useConfirm } from '../../components/common/ui';
import BuyBox, { useVariant } from '../../components/products/BuyBox';
import Gallery from '../../components/products/Gallery';
import { ProductGrid } from '../../components/products/ProductCard';
import { date, readStore, writeStore } from '../../utils';
import NotFound from './NotFound';

export function ReviewForm({ productId, existing, onSaved }) {
  const [rating, setRating] = useState(existing?.rating || 0);
  const [title, setTitle] = useState(existing?.title || '');
  const [body, setBody] = useState(existing?.body || '');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) { toast.error('Choose a star rating'); return; }
    const form = new FormData();
    Object.entries({ productId, rating, title, body }).forEach(([k, v]) => form.append(k, v));
    files.forEach((f) => form.append('images', f));
    setBusy(true);
    try {
      const res = existing ? await api.put(`/reviews/${existing._id}`, form) : await api.post('/reviews', form);
      toast.success(res.data.message);
      onSaved();
    } catch (err) { toast.error(errorMessage(err)); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="space-y-3 border bg-ivory p-5">
      <p className="font-semibold">{existing ? 'Edit your review' : 'Write a review'}</p>
      <Stars value={rating} onChange={setRating} size={24} />
      <Field label="Title (optional)" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      <Field label="Your review" as="textarea" rows={4} value={body} required minLength={5} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
      <Field label="Photos (up to 3)" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles([...e.target.files].slice(0, 3))} />
      <Button type="submit" loading={busy}>{existing ? 'Update review' : 'Submit review'}</Button>
    </form>
  );
}

function Reviews({ product }) {
  const user = useSelector((s) => s.auth.user);
  const confirm = useConfirm();
  const { data: reviews, reload } = useFetch(`/products/${product._id}/reviews`);
  const mine = useFetch(`/reviews/eligibility/${product._id}`, undefined, { skip: !user || user.role === 'admin' });
  const [editing, setEditing] = useState(false);
  const saved = () => { setEditing(false); mine.reload(); reload(); };
  const existing = mine.data?.existing;
  const remove = async () => {
    if (!(await confirm({ message: 'Delete your review?', action: 'Delete' }))) return;
    try { await del(`/reviews/${existing._id}`); toast.success('Review deleted'); saved(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return (
    <section className="mt-16" aria-label="Customer reviews" id="reviews">
      <h2 className="h-section">Customer reviews</h2>
      <p className="mt-2 flex items-center gap-2 text-sm"><Stars value={product.ratingAverage} size={18} /> {product.ratingCount ? `${product.ratingAverage} from ${product.ratingCount} review(s)` : 'No reviews yet'}</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <ul className="divide-y">
          {reviews?.map((r) => (
            <li key={r._id} className="py-4">
              <div className="flex flex-wrap items-center gap-2"><Stars value={r.rating} />{r.verified && <span className="text-[11px] font-semibold text-emerald-800">Verified purchase</span>}</div>
              {r.title && <p className="mt-1 font-semibold">{r.title}</p>}
              <p className="mt-1 text-sm text-neutral-700">{r.body}</p>
              {r.images.length > 0 && <div className="mt-2 flex gap-2">{r.images.map((u) => <a key={u} href={asset(u)} target="_blank" rel="noreferrer"><Img src={u} alt="Customer photo" className="h-20 w-20 object-cover" /></a>)}</div>}
              <p className="mt-2 text-xs text-muted">{r.author} · {date(r.createdAt)}</p>
            </li>
          ))}
        </ul>
        <div>
          {!user ? <p className="text-sm text-muted"><Link to="/login" state={{ from: `/product/${product.slug}` }} className="link">Sign in</Link> to review a product you have received.</p>
            : existing && !editing ? (
              <div className="border p-5 text-sm">
                <p className="font-semibold">Your review ({existing.status})</p>
                <Stars value={existing.rating} />
                <p className="mt-2">{existing.body}</p>
                <div className="mt-3 flex gap-3"><Button variant="ghost" className="btn-sm" onClick={() => setEditing(true)}>Edit</Button><Button variant="ghost" className="btn-sm" onClick={remove}>Delete</Button></div>
              </div>
            ) : mine.data?.eligible ? <ReviewForm key={existing?._id || 'new'} productId={product._id} existing={existing} onSaved={saved} />
              : user.role !== 'admin' && <p className="text-sm text-muted">Reviews open once this item has been delivered to you.</p>}
        </div>
      </div>
    </section>
  );
}

function Related({ product }) {
  const { data } = useFetch(`/products/${product._id}/related`);
  const [ids] = useState(() => readStore('atelier.recent', []).filter((id) => id !== product._id).slice(0, 4));
  const recent = useFetch('/products/by-ids', { ids: ids.join(',') }, { skip: !ids.length });
  const block = (title, items) => items?.length > 0 && <section className="mt-16"><h2 className="h-section mb-6">{title}</h2><ProductGrid products={items} /></section>;
  return <>{block('Related products', data?.related)}{block('You may also like', data?.similar)}{block('Recently viewed', recent.data)}</>;
}

function View({ product }) {
  const selection = useVariant(product);
  const settings = useSelector((s) => s.settings);
  useMeta(product.name, product.shortDescription || product.description);

  useEffect(() => {
    writeStore('atelier.recent', [product._id, ...readStore('atelier.recent', []).filter((i) => i !== product._id)].slice(0, 12));
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Product', name: product.name, sku: product.code, description: product.shortDescription,
      image: product.colours.flatMap((c) => c.images.map((i) => new URL(asset(i.url), window.location.origin).href)),
      brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
      offers: { '@type': 'Offer', priceCurrency: settings.currencyCode || 'LKR', price: (product.price / 100).toFixed(2), availability: `https://schema.org/${product.inStock ? 'InStock' : 'OutOfStock'}`, url: window.location.href },
      aggregateRating: product.ratingCount ? { '@type': 'AggregateRating', ratingValue: product.ratingAverage, reviewCount: product.ratingCount } : undefined,
    });
    document.head.appendChild(ld);
    return () => ld.remove();
  }, [product]); // eslint-disable-line react-hooks/exhaustive-deps

  const details = [['Delivery information', settings.shippingPolicy], ['Return policy', settings.returnPolicy], ['Material', [product.material, product.fabricType].filter(Boolean).join(' · ')], ['Washing instructions', product.careInstructions]];
  return (
    <div className="page py-4 lg:py-6">
      <nav aria-label="Breadcrumb" className="mb-3 truncate text-xs text-muted lg:mb-5"><Link to="/">Home</Link> / <Link to={`/shop/${product.category?.slug}`}>{product.category?.name}</Link>{product.subcategory && <> / <Link to={`/shop/${product.category?.slug}/${product.subcategory.slug}`}>{product.subcategory.name}</Link></>} / {product.name}</nav>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
        <Gallery key={selection.colour?._id} images={selection.colour?.images || []} name={product.name} />
        <div className="min-w-0">
          <p className="eyebrow">{product.brand}</p>
          <h1 className="mt-1 font-serif text-2xl sm:text-4xl">{product.name}</h1>
          <a href="#reviews" className="mb-2 mt-1 flex items-center gap-2 text-sm text-muted lg:mb-4 lg:mt-2"><Stars value={product.ratingAverage} /> {product.ratingCount} review(s)</a>
          <BuyBox product={product} selection={selection} />
          <p className="mt-6 text-sm leading-7 text-neutral-700">{product.description}</p>
          <div className="mt-6 border-t">
            {details.filter(([, text]) => text).map(([title, text]) => <details key={title} className="border-b py-3"><summary className="cursor-pointer text-sm font-semibold">{title}</summary><p className="prose-text mt-2 text-sm">{text}</p></details>)}
          </div>
        </div>
      </div>
      <section className="mt-16">
        <h2 className="h-section mb-4">Specifications</h2>
        <dl className="grid max-w-3xl sm:grid-cols-2 sm:gap-x-8">
          {[{ label: 'Product code', value: product.code }, { label: 'Material', value: product.material }, { label: 'Fabric', value: product.fabricType }, { label: 'For', value: [product.ageGroup, product.gender].filter(Boolean).join(' · ') }, ...(product.specifications || [])].filter((s) => s.value).map((s) => (
            <div key={s.label} className="flex justify-between gap-4 border-b py-2 text-sm"><dt className="text-muted">{s.label}</dt><dd className="text-right capitalize">{s.value}</dd></div>
          ))}
        </dl>
      </section>
      <Reviews product={product} />
      <Related product={product} />
    </div>
  );
}

export default function Product() {
  const { slug } = useParams();
  // A showroom tap can originate several screens down the home page. Reset
  // before paint, so smooth scrolling cannot leave Safari at the footer.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [slug]);
  const { data, error, loading, retry } = useFetch(`/products/${slug}`);
  if (error === 'Product not found') return <NotFound />;
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (loading || data?.slug !== slug) return <div className="page grid gap-8 py-8 lg:grid-cols-[7fr_5fr]"><Skeleton className="aspect-[4/5]" /><div><Skeleton className="h-10 w-3/4" /><Skeleton className="mt-4 h-6 w-1/3" /><Skeleton className="mt-8 h-40" /></div></div>;
  return <View key={data._id} product={data} />;
}
