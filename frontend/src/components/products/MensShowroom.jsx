import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useNavigationType } from 'react-router-dom';
import { asset } from '../../services/api';

const origin = window.location.origin;
const clamp = (n) => Math.min(1, Math.max(0, n));
const headerHeight = () => Math.round(document.querySelector('header')?.getBoundingClientRect().height || 0);

export default function MensShowroom({ products = [], flow = 'men' }) {
  const title = { men: 'Men’s Flow', women: 'Women’s Flow', kids: 'Children’s Flow' }[flow];
  const storageKey = 'atelier-showroom-return-v3';
  const frame = useRef(null),
    section = useRef(null),
    track = useRef(null);
  const restore = useRef(null);
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [badImages, setBadImages] = useState([]);
  const [reduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const items = useMemo(() => {
    const ids = new Set();
    return products
      .filter((p) => p.image && p.slug && p._id && !ids.has(String(p._id)) && ids.add(String(p._id)))
      .map((p) => ({
        id: String(p._id),
        slug: p.slug,
        name: p.name,
        frontImage: new URL(
          import.meta.env.DEV && p.image.startsWith('/uploads/') ? p.image : asset(p.image),
          window.location.href,
        ).href,
        price: Number(p.price ?? 0) / 100,
        colourHex: p.colourHex,
        alt: p.imageAlt || p.name,
      }));
  }, [products]);
  const show = flow !== 'men' || items.length > 0;
  const fallback = failed || reduceMotion;
  const rows = Math.ceil(items.length / 2);

  // Keep all vertical motion in the page's native scroll, including over the iframe.
  // The extra space below the sticky gallery is one walking interval per pair.
  useLayoutEffect(() => {
    if (!show || !section.current) return;
    const el = section.current;
    const header = document.querySelector('header');
    const measure = () => el.style.setProperty('--shop-header', headerHeight() + 'px');
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (header) observer?.observe(header);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [show]);

  useLayoutEffect(() => {
    if (!show || !section.current) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (saved?.flow !== flow) return;
      sessionStorage.removeItem(storageKey);
      if (navigationType !== 'POP' || Date.now() - saved.time > 1800000) return;
      restore.current = saved;
      const offset = (track.current?.offsetHeight || 0) * clamp(Number(saved.progress) || 0);
      window.scrollBy({
        top: section.current.getBoundingClientRect().top - headerHeight() + offset,
        behavior: 'instant',
      });
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [flow, show, navigationType]);

  useEffect(() => {
    if (!show || fallback) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '100px',
    });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [show, fallback]);

  useEffect(() => {
    if (!show || fallback || !frame.current) return;
    const iframe = frame.current;
    const el = section.current;
    const space = track.current;
    const send = (type, data) => iframe.contentWindow?.postMessage({ type, ...data }, origin);
    const position = () => {
      const distance = space.offsetHeight;
      const start = el.getBoundingClientRect().top - headerHeight();
      return { start, distance, progress: distance ? clamp(-start / distance) : 0 };
    };
    let previous = -1;
    const sync = () => {
      const { progress } = position();
      if (progress === previous) return;
      previous = progress;
      send('atelier-showroom-progress', { progress });
    };
    const onMessage = (event) => {
      if (event.origin !== origin || event.source !== iframe.contentWindow || !event.data) return;
      const msg = event.data;
      if (msg.type === 'atelier-showroom-ready') {
        const { progress } = position();
        send('atelier-showroom-products', { items, progress, focusId: restore.current?.focusId });
        restore.current = null;
        setReady(true);
      }
      if (msg.type === 'atelier-showroom-open') {
        const product = items.find((p) => p.id === msg.id);
        if (!product) return;
        try {
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({
              flow,
              progress: position().progress,
              focusId: msg.focusId,
              time: Date.now(),
            }),
          );
        } catch {
          /* Storage is optional. */
        }
        navigate(`/product/${encodeURIComponent(product.slug)}`);
      }
      if (msg.type === 'atelier-showroom-walk' && Number.isFinite(msg.progress)) {
        const { start, distance } = position();
        const step =
          msg.progress < 0
            ? -iframe.clientHeight
            : msg.progress > 1
              ? el.offsetHeight
              : distance * msg.progress;
        window.scrollBy({
          top: start + step,
          behavior: msg.progress < 0 || msg.progress > 1 ? 'smooth' : 'instant',
        });
        sync();
      }
      if (msg.type === 'atelier-showroom-error') setFailed(true);
      if (msg.type === 'atelier-showroom-image-error' && items.some((p) => p.id === msg.id))
        setBadImages((old) => (old.includes(msg.id) ? old : [...old, msg.id]));
    };
    window.addEventListener('message', onMessage);
    if (!ready) send('atelier-showroom-ping');
    if (ready) send('atelier-showroom-visibility', { visible });
    if (visible && ready) {
      sync();
      window.addEventListener('scroll', sync, { passive: true });
      window.addEventListener('resize', sync);
    }
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [show, ready, visible, fallback, items, navigate, flow]);

  useEffect(() => {
    if (ready || !visible || fallback || !show) return;
    const timer = setTimeout(() => setFailed(true), 15000);
    return () => clearTimeout(timer);
  }, [ready, visible, fallback, show]);

  if (!show) return null;
  const skip = () =>
    window.scrollBy({
      top: section.current.getBoundingClientRect().bottom - headerHeight(),
      behavior: reduceMotion ? 'instant' : 'smooth',
    });
  const skipBar = (
    <div className="page flex shrink-0 justify-end">
      <button className="link min-h-[44px] text-xs text-muted" type="button" onClick={skip}>
        Skip showroom
      </button>
    </div>
  );

  return (
    <section
      ref={section}
      className="relative bg-ivory"
      aria-label={title}
      style={{ overflowAnchor: 'none' }}
    >
      {fallback ? (
        <>
          {skipBar}
          <div className="page py-6">
            <h2 className="mb-5 font-serif text-3xl">{title}</h2>
            {!items.length && <p>New pieces coming soon.</p>}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {items.map((p) => (
                <Link className="block min-w-0" key={p.id} to={`/product/${encodeURIComponent(p.slug)}`}>
                  <img
                    src={p.frontImage}
                    alt={p.alt}
                    loading="lazy"
                    className="aspect-[4/5] w-full bg-white object-contain"
                    onError={(e) => {
                      const im = e.currentTarget;
                      if (!im.dataset.failed) {
                        im.dataset.failed = '1';
                        im.src = import.meta.env.BASE_URL + 'placeholder.svg';
                      }
                    }}
                  />
                  <p className="mt-2 font-serif text-lg">{p.name}</p>
                  <p className="text-sm text-muted">Rs. {p.price.toLocaleString('en-LK')}</p>
                </Link>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <div
            className="sticky flex flex-col"
            style={{
              top: 'var(--shop-header)',
              height: 'calc(100dvh - var(--shop-header))',
              minHeight: '190px',
            }}
          >
            {skipBar}
            <iframe
              ref={frame}
              title={`${title} — interactive 3D clothing showroom`}
              src={`${import.meta.env.BASE_URL}showroom/index.html?flow=${flow}`}
              loading="lazy"
              onLoad={() =>
                frame.current?.contentWindow?.postMessage({ type: 'atelier-showroom-ping' }, origin)
              }
              className="block min-h-0 w-full flex-1 border-0 bg-[#171411]"
            />
          </div>
          <div
            ref={track}
            aria-hidden="true"
            style={{ height: `calc(${rows} * clamp(280px, 56svh, 480px))` }}
          />
          {badImages.length > 0 && (
            <p role="status" className="page py-3 text-xs text-muted">
              Some photos are unavailable. You can still open the products.
            </p>
          )}
        </>
      )}
    </section>
  );
}
