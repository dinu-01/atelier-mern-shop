import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronLeft, ChevronRight, Headphones, Pause, Play, RefreshCw, Truck, Wallet } from 'lucide-react';
import { useFetch, useMeta } from '../../hooks';
import { ErrorState, Img, Skeleton, Stars } from '../../components/common/ui';
import MensShowroom from '../../components/products/MensShowroom';
import ProductCard, { GridSkeleton } from '../../components/products/ProductCard';
import { Newsletter, waLink } from '../../components/layout/Footer';

/** Internal links use the router; external ones open normally. */
export const SmartLink = ({ to, children, ...p }) => (/^https?:/i.test(to || '') ? <a href={to} {...p}>{children}</a> : <Link to={to || '/shop'} {...p}>{children}</Link>);

function Hero({ slides }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  useEffect(() => {
    if (paused || count < 2) return undefined;
    const t = setTimeout(() => setI((n) => (n + 1) % count), 6000);
    return () => clearTimeout(t);
  }, [i, paused, count]);
  const s = slides[i % count];
  const ctrl = 'inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink/30 bg-white/80 hover:bg-white';
  return (
    <section aria-roledescription="carousel" aria-label="Featured" className="relative overflow-hidden bg-ivory">
      <div className="relative flex min-h-[560px] flex-col lg:block lg:min-h-[640px] lg:aspect-[9/5] lg:max-h-[78vh]">
        <AnimatePresence initial={false}>
          <motion.div key={s._id} className="relative h-72 sm:h-96 lg:absolute lg:inset-0 lg:h-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }}>
            <Img src={s.image} alt={s.title} eager className="h-full w-full object-cover object-[78%_center]" />
          </motion.div>
        </AnimatePresence>
        <div className="page relative flex flex-1 items-center pb-20 pt-8 lg:h-full lg:pb-0 lg:pt-0 lg:absolute lg:inset-0">
          <div className="max-w-lg">
            {s.subtitle && <p className="eyebrow">{s.subtitle}</p>}
            <h1 className="mt-3 font-serif text-4xl font-medium leading-[1.08] sm:text-5xl xl:text-7xl">{s.title}</h1>
            {s.description && <p className="mt-4 max-w-sm text-neutral-700">{s.description}</p>}
            <div className="mt-7 flex flex-wrap gap-3">
              {s.buttonText && <SmartLink to={s.link} className="btn-primary">{s.buttonText}</SmartLink>}
              {s.secondaryText && <SmartLink to={s.secondaryLink} className="btn-outline">{s.secondaryText}</SmartLink>}
            </div>
          </div>
        </div>
      </div>
      {count > 1 && (
        <div className="absolute bottom-4 left-0 right-0">
          <div className="page flex items-center gap-2">
            <button type="button" className={ctrl} aria-label="Previous slide" onClick={() => setI((i - 1 + count) % count)}><ChevronLeft size={18} /></button>
            <button type="button" className={ctrl} aria-label="Next slide" onClick={() => setI((i + 1) % count)}><ChevronRight size={18} /></button>
            <button type="button" className={ctrl} aria-label={paused ? 'Play slideshow' : 'Pause slideshow'} onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
            <span className="ml-2 text-xs tabular-nums">{(i % count) + 1} / {count}</span>
          </div>
        </div>
      )}
    </section>
  );
}

function Heading({ eyebrow, title, to, cta = 'View all' }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
      <div><p className="eyebrow">{eyebrow}</p><h2 className="h-section mt-1">{title}</h2></div>
      {to && <Link to={to} className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-widest hover:text-gold-deep">{cta} <ArrowRight size={14} /></Link>}
    </div>
  );
}

/** Horizontal rail that becomes a grid on wide screens. Hidden when there is nothing to show. */
function Rail({ eyebrow, title, to, products }) {
  if (!products?.length) return null;
  return (
    <section className="page mt-20">
      <Heading eyebrow={eyebrow} title={title} to={to} />
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:gap-5 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
        {products.map((p, i) => <div key={p._id} className={`w-[64vw] max-w-[280px] shrink-0 snap-start sm:w-[38vw] lg:w-auto lg:max-w-none ${i > 3 ? 'lg:hidden' : ''}`}><ProductCard product={p} /></div>)}
      </div>
    </section>
  );
}

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, new Date(until) - now);
  const parts = [['Days', Math.floor(left / 86400000)], ['Hrs', Math.floor(left / 3600000) % 24], ['Min', Math.floor(left / 60000) % 60], ['Sec', Math.floor(left / 1000) % 60]];
  return (
    <div className="flex gap-2" role="timer" aria-label="Time remaining">
      {parts.map(([l, v]) => <div key={l} className="w-14 border border-ink/20 bg-white py-2 text-center"><p className="text-lg font-semibold tabular-nums">{String(v).padStart(2, '0')}</p><p className="text-[10px] uppercase tracking-widest text-muted">{l}</p></div>)}
    </div>
  );
}

const Tile = ({ b, tall }) => (
  <SmartLink to={b.link} className={`group relative block overflow-hidden bg-ivory ${tall ? 'aspect-[4/3]' : 'min-h-[260px]'}`}>
    <Img src={b.image} alt={b.title} className="absolute inset-0 h-full w-full object-cover object-right transition duration-700 group-hover:scale-105" />
    <span className="absolute inset-x-3 bottom-3 block bg-white/95 p-4 sm:inset-x-auto sm:left-5 sm:bottom-5 sm:max-w-xs">
      <span className="block font-serif text-xl">{b.title}</span>
      {b.description && <span className="mt-1 block text-xs text-muted">{b.description}</span>}
      <span className="mt-3 inline-block text-[11px] font-semibold uppercase tracking-widest underline decoration-gold underline-offset-4">{b.buttonText || 'Explore'}</span>
    </span>
  </SmartLink>
);

export default function Home() {
  useMeta(null, 'Modern clothing for men, women and kids with islandwide delivery in Sri Lanka.');
  const settings = useSelector((s) => s.settings);
  const { data, error, loading, retry } = useFetch('/home');
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (loading || !data) return <div><Skeleton className="h-[60vh]" /><div className="page mt-12"><GridSkeleton count={4} /></div></div>;
  const icons = [Truck, Wallet, RefreshCw, Headphones];
  return (
    <>
      {data.hero.length > 0 && <Hero slides={data.hero} />}
      <MensShowroom key={`men:${JSON.stringify(data.showroom ?? [])}`} products={data.showroom} />
      <MensShowroom key={`women:${JSON.stringify(data.womenShowroom ?? [])}`} products={data.womenShowroom} flow="women" />
      <MensShowroom key={`kids:${JSON.stringify(data.kidsShowroom ?? [])}`} products={data.kidsShowroom} flow="kids" />

      {settings.benefits?.length > 0 && (
        <section aria-label="Shopping benefits" className="border-b">
          <ul className="page grid grid-cols-2 gap-4 py-6 lg:grid-cols-4">
            {settings.benefits.map((b, i) => { const Icon = icons[i % 4]; return <li key={b.title} className="flex items-start gap-3"><Icon size={22} strokeWidth={1.4} className="shrink-0 text-gold-deep" /><div><p className="text-sm font-semibold">{b.title}</p><p className="text-xs text-muted">{b.text}</p></div></li>; })}
          </ul>
        </section>
      )}

      {data.sections.map((c, i) => (
        <section key={c._id} className="page mt-20">
          <div className={`grid items-center gap-8 ${i % 2 ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'}`}>
            <Link to={`/shop/${c.slug}`} className={`group block aspect-[4/5] overflow-hidden bg-ivory ${i % 2 ? 'lg:order-2' : ''}`}>
              <Img src={c.image} alt={c.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
            </Link>
            <div className="min-w-0">
              <p className="eyebrow">Section {String(i + 1).padStart(2, '0')}</p>
              <h2 className="h-section mt-2">{c.name}</h2>
              <p className="mt-2 max-w-md text-muted">{c.description}</p>
              <Link to={`/shop/${c.slug}`} className="btn-outline mt-5">Shop collection</Link>
              <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">{c.products.map((p) => <ProductCard key={p._id} product={p} />)}</div>
            </div>
          </div>
        </section>
      ))}

      <Rail eyebrow="Just landed" title="New arrivals" to="/shop?newArrival=true" products={data.newArrivals} />

      {data.flashSale?.products.length > 0 && (
        <div className="mt-20 bg-ivory py-12">
          <section className="page">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div><p className="eyebrow">Limited time</p><h2 className="h-section mt-1">{data.flashSale.title || 'Flash sale'}</h2></div>
              <Countdown until={data.flashSale.endsAt} />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">{data.flashSale.products.slice(0, 4).map((p) => <ProductCard key={p._id} product={p} />)}</div>
          </section>
        </div>
      )}

      <Rail eyebrow="Most viewed" title="Trending now" to="/shop?sort=popular" products={data.trending} />

      {data.collections.length > 0 && (
        <section className="page mt-20">
          <Heading eyebrow="Curated" title="Featured collections" to="/collections" />
          <div className="grid gap-5 md:grid-cols-2">{data.collections.map((b) => <Tile key={b._id} b={b} tall />)}</div>
        </section>
      )}

      <Rail eyebrow="Customer favourites" title="Best sellers" to="/shop?sort=best-selling" products={data.bestSellers} />
      <Rail eyebrow="Picked by us" title="Featured pieces" to="/shop?featured=true" products={data.featured} />

      {data.promos.length > 0 && <section className="page mt-20 grid gap-5">{data.promos.map((b) => <Tile key={b._id} b={b} />)}</section>}
      <Rail eyebrow="Special offers" title="Worth a look" to="/shop?sale=true" products={data.offers} />

      {data.seasonal.length > 0 && (
        <section className="page mt-20">
          <Heading eyebrow="In season" title="Seasonal collections" />
          <div className="grid gap-5">{data.seasonal.map((b) => <Tile key={b._id} b={b} />)}</div>
        </section>
      )}

      <Rail eyebrow="Fresh on the rail" title="Recently added" to="/shop" products={data.recent} />

      {data.testimonials.length > 0 && (
        <section className="page mt-20">
          <Heading eyebrow="In their words" title="Customer reviews" />
          <div className="grid gap-5 md:grid-cols-3">
            {data.testimonials.map((t) => <figure key={t._id} className="border p-6"><Stars value={t.rating} /><blockquote className="mt-3 font-serif text-lg">“{t.body}”</blockquote><figcaption className="mt-3 text-xs text-muted">{t.name} · <Link className="underline" to={`/product/${t.product?.slug}`}>{t.product?.name}</Link></figcaption></figure>)}
          </div>
        </section>
      )}

      {data.gallery.length > 0 && (
        <section className="mt-20">
          <div className="page"><Heading eyebrow="Style notes" title="The gallery" /></div>
          <ul className="grid grid-cols-3 gap-1 lg:grid-cols-6">
            {data.gallery.map((g) => <li key={g._id}><SmartLink to={g.link} className="group block aspect-square overflow-hidden"><Img src={g.image} alt={g.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-110" /></SmartLink></li>)}
          </ul>
          {settings.instagramUrl && <p className="mt-4 text-center text-sm"><a className="link" href={settings.instagramUrl} target="_blank" rel="noreferrer noopener">Follow us on Instagram</a></p>}
        </section>
      )}

      <section className="page mt-20 grid gap-5 lg:grid-cols-2">
        <div className="bg-ivory p-7 sm:p-10">
          <p className="eyebrow">Newsletter</p>
          <h2 className="h-section mt-1">Stay in the loop</h2>
          <p className="mb-5 mt-2 text-sm text-muted">New collections and offers, straight to your inbox.</p>
          <Newsletter />
        </div>
        <div className="border p-7 sm:p-10">
          <p className="eyebrow">Customer support</p>
          <h2 className="h-section mt-1">Here to help</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {settings.phone && <li>Call us: <a className="link" href={`tel:${settings.phone.replace(/\s/g, '')}`}>{settings.phone}</a></li>}
            {settings.whatsapp && <li>WhatsApp: <a className="link" href={waLink(settings.whatsapp)} target="_blank" rel="noreferrer noopener">{settings.whatsapp}</a></li>}
            {settings.email && <li>Email: <a className="link break-all" href={`mailto:${settings.email}`}>{settings.email}</a></li>}
          </ul>
          <Link to="/contact" className="btn-outline mt-5">Contact us</Link>
        </div>
      </section>
    </>
  );
}
