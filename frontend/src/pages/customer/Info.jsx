import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useFetch, useMeta } from '../../hooks';
import { Empty, ErrorState, Img, PageLoader } from '../../components/common/ui';
import { waLink } from '../../components/layout/Footer';

const PAGES = {
  about: ['About us', 'aboutUs'], privacy: ['Privacy policy', 'privacyPolicy'], terms: ['Terms and conditions', 'terms'],
  shipping: ['Shipping policy', 'shippingPolicy'], returns: ['Return policy', 'returnPolicy'],
};
export function Policy({ page }) {
  const [title, key] = PAGES[page];
  const text = useSelector((s) => s.settings[key]);
  useMeta(title);
  return (
    <article className="page max-w-3xl py-12">
      <h1 className="h-section">{title}</h1>
      <p className="prose-text mt-6">{text || 'This page has not been written yet.'}</p>
    </article>
  );
}

export function Contact() {
  useMeta('Contact us');
  const s = useSelector((st) => st.settings);
  const items = [
    [Phone, 'Phone', s.phone, s.phone && `tel:${s.phone.replace(/\s/g, '')}`], [MessageCircle, 'WhatsApp', s.whatsapp, s.whatsapp && waLink(s.whatsapp)],
    [Mail, 'Email', s.email, s.email && `mailto:${s.email}`], [MapPin, 'Address', s.address, null],
  ].filter((x) => x[2]);
  return (
    <div className="page max-w-3xl py-12">
      <h1 className="h-section">Contact us</h1>
      <p className="mt-3 text-muted">Questions about sizing, delivery or an order? Reach us directly.</p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {items.map(([Icon, label, value, href]) => (
          <li key={label} className="card">
            <Icon size={22} strokeWidth={1.4} className="text-gold-deep" />
            <p className="label mt-3">{label}</p>
            {href ? <a className="link break-words" href={href}>{value}</a> : <p>{value}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Collections() {
  useMeta('Collections');
  const { data, error, loading, retry } = useFetch('/collections');
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (loading) return <PageLoader />;
  if (!data.length) return <Empty title="No collections right now"><Link className="btn-primary" to="/shop">Shop everything</Link></Empty>;
  return (
    <div className="page py-10">
      <h1 className="h-section">Collections</h1>
      <ul className="mt-8 grid gap-8 md:grid-cols-2">
        {data.map((c) => (
          <li key={c._id}>
            <Link to={c.link || '/shop'} className="group block">
              <div className="aspect-[4/3] overflow-hidden bg-ivory"><Img src={c.image} alt={c.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" /></div>
              <p className="eyebrow mt-4">{c.placement === 'seasonal' ? 'Seasonal' : 'Collection'}</p>
              <h2 className="font-serif text-2xl">{c.title}</h2>
              <p className="text-sm text-muted">{c.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
