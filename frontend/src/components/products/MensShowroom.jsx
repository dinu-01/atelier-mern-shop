import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useNavigationType } from 'react-router-dom';
import { asset } from '../../services/api';

// The visible area excludes the sticky navigation bar.
function getFlowViewport(iframe) {
  if (!iframe) return { active: false, top: 0, bottom: 0, headerBottom: 0, height: 0 };
  const rect = iframe.getBoundingClientRect();
  const height = document.documentElement.clientHeight;
  const headerRect = document.querySelector('header')?.getBoundingClientRect();
  const headerBottom = Math.max(0, Math.min(height, headerRect?.bottom || 0));
  return { top: rect.top, bottom: rect.bottom, headerBottom, height,
    active: rect.height > 0 && rect.top >= headerBottom - 2 && rect.bottom <= height + 2 };
}
function getFlowScrollDelta(delta, view) {
  if (view.active) return delta;
  if (delta > 0 && view.top >= view.headerBottom && view.bottom > view.height)
    return Math.min(delta, view.bottom - view.height + 1);
  if (delta < 0 && view.top < view.headerBottom && view.bottom <= view.height)
    return Math.max(delta, view.top - view.headerBottom - 1);
  return delta;
}

export default function MensShowroom({ products = [], flow = 'men' }) {
  const title = { men: 'Men’s Flow', women: 'Women’s Flow', kids: 'Children’s Flow' }[flow] || 'Men’s Flow';
  const RESTORE = flow === 'men' ? 'atelier-showroom-return-v2' : `atelier-showroom-return-${flow}-v2`;
  const frame = useRef(null), section = useRef(null), end = useRef(null), skipBar = useRef(null);
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [badImages, setBadImages] = useState([]);
  const restore = useRef(null);
  const items = useMemo(() => {
    const ids = new Set();
    return products.filter(p => p.image && p.slug && p._id && !ids.has(String(p._id)) && ids.add(String(p._id))).map(p => ({
      id: String(p._id), slug: p.slug, name: p.name,
      frontImage: new URL(import.meta.env.DEV && p.image.startsWith('/uploads/') ? p.image : asset(p.image), window.location.href).href,
      price: Number(p.price ?? 0) / 100, colourHex: p.colourHex, alt: p.imageAlt || p.name,
    }));
  }, [products]);
  const show = flow !== 'men' || items.length > 0;
  const [reduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fallback = failed || reduceMotion;
  useEffect(() => {
    if (!items.length) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(RESTORE) || 'null');
      sessionStorage.removeItem(RESTORE);
      if (navigationType === 'POP' && saved && Date.now() - saved.time < 1800000) {
        restore.current = saved;
        requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
      }
    } catch { /* storage may be disabled */ }
  }, [navigationType, items.length]);
  useEffect(() => {
    if (!section.current || !show) return;
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '150px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [show]);
  // Keep the entire viewport visible below the sticky store header.
  // Visibility for rendering is independent from permission to walk.
  useEffect(() => {
    if (!show || fallback || !frame.current) return;
    const iframe = frame.current;
    const header = document.querySelector('header');
    let lastActive;
    const sync = () => {
      const height = document.documentElement.clientHeight;
      const headerHeight = header?.getBoundingClientRect().height || 0;
      const barHeight = skipBar.current?.getBoundingClientRect().height || 0;
      const desired = Math.max(1, Math.floor(height - headerHeight - barHeight - 2));
      if (iframe.style.height !== `${desired}px`) iframe.style.height = `${desired}px`;
      const active = getFlowViewport(iframe).active;
      if (ready && active !== lastActive) {
        iframe.contentWindow?.postMessage({ type: 'atelier-showroom-interaction', active }, window.location.origin);
        lastActive = active;
      }
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    if (header) observer?.observe(header);
    if (skipBar.current) observer?.observe(skipBar.current);
    observer?.observe(iframe);
    return () => {
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      observer?.disconnect();
    };
  }, [show, fallback, ready]);
  useEffect(() => {
    const onMessage = event => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || !event.data) return;
      const msg = event.data;
      if (msg.type === 'atelier-showroom-ready') setReady(true);
      if (msg.type === 'atelier-showroom-open') {
        const product = items.find(p => p.id === msg.id);
        if (!product) return;
        try { sessionStorage.setItem(RESTORE, JSON.stringify({ z: Number(msg.z) || 0, time: Date.now() })); } catch { /* storage disabled */ }
        navigate(`/product/${encodeURIComponent(product.slug)}`);
      }
      if (msg.type === 'atelier-showroom-scroll' && Number.isFinite(msg.delta)) {
        const delta = Math.max(-800, Math.min(800, msg.delta));
        const view = getFlowViewport(frame.current);
        // While entering a partly visible flow, stop at its fully visible position.
        // At either end of an active flow, let the normal page scroll continue.
        window.scrollBy({ top: getFlowScrollDelta(delta, view), behavior: 'instant' });
      }
      if (msg.type === 'atelier-showroom-image-error' && items.some(p=>p.id===msg.id)) setBadImages(old => old.includes(msg.id)?old:[...old,msg.id]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [items, navigate]);
  useEffect(() => {
    if (!ready || !frame.current) return;
    frame.current.contentWindow?.postMessage({ type: 'atelier-showroom-products', items, initialZ: restore.current?.z }, window.location.origin);
    restore.current = null;
  }, [ready, items]);
  useEffect(() => {
    if (ready && frame.current) frame.current.contentWindow?.postMessage({ type: 'atelier-showroom-visibility', visible }, window.location.origin);
  }, [ready, visible]);
  useEffect(() => {
    if (ready || !visible || fallback || !show) return;
    const timer = setTimeout(() => setFailed(true), 15000);
    return () => clearTimeout(timer);
  }, [ready, visible, fallback, show]);
  if (!show) return null;
  const grid = (list) => <div className="page grid grid-cols-2 gap-4 py-6 sm:grid-cols-3 lg:grid-cols-5">{list.map(p => <Link className="group block" key={p.id} to={`/product/${encodeURIComponent(p.slug)}`}><div className="aspect-[4/5] bg-white"><img src={p.frontImage} alt={p.alt} loading="lazy" onError={e=>{if(!e.currentTarget.dataset.failed){e.currentTarget.dataset.failed="1";e.currentTarget.src=`${import.meta.env.BASE_URL}placeholder.svg`;}}} className="h-full w-full object-contain transition group-hover:scale-[1.03]" /></div><p className="mt-2 font-serif text-lg">{p.name}</p><p className="text-sm text-muted">Rs. {p.price.toLocaleString('en-LK')}</p></Link>)}</div>;
  return (
    <section ref={section} className="mt-0 mb-0 scroll-mt-28 border-y border-ink/10 bg-ivory" aria-label={title}>
      <div ref={skipBar} className="page flex justify-end py-3">
        <button className="link text-xs text-muted" type="button" onClick={()=>end.current?.scrollIntoView({behavior:reduceMotion?'instant':'smooth',block:'start'})}>Skip showroom</button>
      </div>
      {fallback ? (items.length ? grid(items) : <div className="page py-12 text-center"><h2 className="font-serif text-3xl">{title}</h2><p className="mt-2 text-muted">New pieces coming soon.</p></div>) : <>
        <iframe ref={frame} title={`${title} — interactive 3D clothing showroom`} src={`${import.meta.env.BASE_URL}showroom/index.html${flow === "men" ? "" : `?flow=${encodeURIComponent(flow)}`}`} loading="lazy" onLoad={()=>frame.current?.contentWindow?.postMessage({type:'atelier-showroom-ping'}, window.location.origin)} className="block h-[75svh] w-full border-0 bg-[#171411]" />
        {badImages.length>0 && <p role="status" className="page py-3 text-xs text-muted">{badImages.length} product image(s) could not load. Check the original backend/uploads folder and image URLs. The showroom remains available.</p>}
      </>}
      <div ref={end} className="scroll-mt-28" />
    </section>
  );
}
