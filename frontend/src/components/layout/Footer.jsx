import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Facebook, Instagram, Mail, MapPin, MessageCircle, Music2, Phone } from 'lucide-react';
import { post, errorMessage } from '../../services/api';
import { Button } from '../common/ui';

export function Newsletter({ dark }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { toast.success((await post('/newsletter', { email })).message); setEmail(''); }
    catch (err) { toast.error(errorMessage(err)); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-2 min-[420px]:flex-row">
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" aria-label="Email address for newsletter" className="input min-w-0 flex-1 text-ink" />
      <Button type="submit" loading={busy} variant={dark ? 'light' : 'primary'}>Subscribe</Button>
    </form>
  );
}

export const waLink = (n) => `https://wa.me/${String(n).replace(/\D/g, '').replace(/^0/, '94')}`;

export default function Footer() {
  const s = useSelector((st) => st.settings);
  const social = [[s.facebookUrl, Facebook, 'Facebook'], [s.instagramUrl, Instagram, 'Instagram'], [s.tiktokUrl, Music2, 'TikTok'], [s.whatsapp && waLink(s.whatsapp), MessageCircle, 'WhatsApp']].filter(([u]) => u);
  const column = (title, links) => (
    <nav aria-label={title}>
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-beige">{title}</h2>
      <ul className="space-y-2 text-sm text-neutral-300">{links.map(([l, to]) => <li key={to}><Link to={to} className="hover:text-white hover:underline">{l}</Link></li>)}</ul>
    </nav>
  );
  // Only advertise methods a customer can actually choose.
  const payments = [s.enableCod && 'Cash on delivery', s.features?.bankTransfer && 'Bank transfer', s.enablePayhere && 'PayHere'].filter(Boolean);
  return (
    <footer className="no-print mt-20 bg-ink text-white">
      <div className="page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1.6fr]">
        <div>
          <p className="font-serif text-2xl tracking-[0.2em]">{s.shopName}</p>
          <p className="mt-2 text-sm text-neutral-300">{s.footerText || s.description}</p>
          <ul className="mt-4 space-y-2 text-sm text-neutral-300">
            {s.phone && <li className="flex gap-2"><Phone size={15} className="mt-0.5 shrink-0" />{s.phone}</li>}
            {s.email && <li className="flex gap-2 break-all"><Mail size={15} className="mt-0.5 shrink-0" />{s.email}</li>}
            {s.address && <li className="flex gap-2"><MapPin size={15} className="mt-0.5 shrink-0" />{s.address}</li>}
          </ul>
        </div>
        {column('Shop', [...s.categories.map((c) => [c.name, `/shop/${c.slug}`]), ['New arrivals', '/shop?newArrival=true'], ['Sale', '/shop?sale=true']])}
        {column('Customer service', [['My account', '/account'], ['Track an order', '/account/orders'], ['Shipping policy', '/shipping-policy'], ['Return policy', '/return-policy'], ['Contact us', '/contact']])}
        {column('About', [['About us', '/about'], ['Collections', '/collections'], ['Privacy policy', '/privacy-policy'], ['Terms and conditions', '/terms']])}
        <div>
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-beige">Newsletter</h2>
          <p className="mb-3 text-sm text-neutral-300">New collections and offers, occasionally.</p>
          <Newsletter dark />
          <ul className="mt-5 flex gap-2">
            {social.map(([url, Icon, label]) => <li key={label}><a href={url} target="_blank" rel="noreferrer noopener" aria-label={label} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 hover:bg-white hover:text-ink"><Icon size={17} /></a></li>)}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="page flex flex-col gap-3 py-5 text-xs text-neutral-400 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {s.shopName}. All rights reserved.</p>
          <ul className="flex flex-wrap gap-2" aria-label="Payment methods">{payments.map((p) => <li key={p} className="border border-white/20 px-2 py-1">{p}</li>)}</ul>
        </div>
      </div>
    </footer>
  );
}
