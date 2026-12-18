import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useDispatch } from 'react-redux';
import { del, put } from '../../services/api';
import { loadSite } from '../../store';
import { useFetch, useMeta } from '../../hooks';
import { Badge, Button, ErrorState, Field, Img, PageLoader } from '../../components/common/ui';
import { Dropzone, PageHeader, Panel, run, uploadFile } from '../../components/admin/kit';
import { fromCents, toCents } from '../../utils';

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const pairs = (text, a, b) => lines(text).map((l) => { const [first, ...rest] = l.split('|'); return { [a]: first.trim(), [b]: rest.join('|').trim() }; });
const localDate = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const TEXTS = ['shopName', 'tagline', 'description', 'phone', 'whatsapp', 'email', 'address', 'facebookUrl', 'instagramUrl', 'tiktokUrl', 'currencyCode', 'currencySymbol', 'aboutUs', 'returnPolicy', 'privacyPolicy', 'terms', 'shippingPolicy', 'footerText'];

function BrandImage({ field, label, url, onChange }) {
  const [busy, setBusy] = useState(false);
  const upload = async ([file]) => {
    const form = new FormData();
    form.append('image', file);
    setBusy(true);
    const res = await run(() => uploadFile(`/admin/settings/${field}`, form));
    setBusy(false);
    if (res) onChange(res.data);
  };
  return (
    <div>
      <p className="label">{label}</p>
      {url && <div className="mb-2 flex items-center gap-3"><Img src={url} alt={label} className="h-14 max-w-[160px] border object-contain p-1" /><button type="button" className="text-xs underline" onClick={async () => { const res = await run(() => del(`/admin/settings/${field}`)); if (res) onChange(res.data); }}>Remove</button></div>}
      <Dropzone onFiles={upload} label={busy ? 'Uploading…' : 'Drop an image or click to choose'} />
    </div>
  );
}

function SettingsForm({ initial, reload }) {
  const dispatch = useDispatch();
  const [images, setImages] = useState({ logo: initial.logo, favicon: initial.favicon });
  const defaults = {
    ...Object.fromEntries(TEXTS.map((k) => [k, initial[k] || ''])),
    announcements: (initial.announcements || []).join('\n'),
    benefits: (initial.benefits || []).map((b) => `${b.title} | ${b.text}`).join('\n'),
    couriers: (initial.couriers || []).map((c) => `${c.name} | ${c.trackingUrl || ''}`).join('\n'),
    bank: { bankName: '', accountName: '', accountNumber: '', branch: '', instructions: '', ...initial.bank },
    enableCod: initial.enableCod, enableBankTransfer: initial.enableBankTransfer, enablePayhere: initial.enablePayhere,
    freeDeliveryThreshold: fromCents(initial.freeDeliveryThreshold || 0), returnWindowDays: initial.returnWindowDays,
    flashSale: { enabled: Boolean(initial.flashSale?.enabled), title: initial.flashSale?.title || '', endsAt: localDate(initial.flashSale?.endsAt) },
  };
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({ defaultValues: defaults });
  const refresh = () => dispatch(loadSite()).catch(() => {});
  const submit = handleSubmit(async (v) => {
    const body = {
      ...v,
      announcements: lines(v.announcements),
      benefits: pairs(v.benefits, 'title', 'text'),
      couriers: pairs(v.couriers, 'name', 'trackingUrl'),
      freeDeliveryThreshold: toCents(v.freeDeliveryThreshold || 0),
      returnWindowDays: Number(v.returnWindowDays),
      flashSale: { ...v.flashSale, endsAt: v.flashSale.endsAt ? new Date(v.flashSale.endsAt).toISOString() : null },
    };
    if (await run(() => put('/admin/settings', body))) { refresh(); reload(); }
  });
  const f = (name, label, props) => <Field label={label} {...props} {...register(name)} />;
  const area = (name, label, rows = 5, hint) => f(name, label, { as: 'textarea', rows, hint });
  const on = initial.integrations;
  const setImage = (data) => { setImages({ logo: data.logo, favicon: data.favicon }); refresh(); };

  return (
    <form onSubmit={submit} className="space-y-4">
      <PageHeader title="Settings" subtitle="Changes appear on the shop as soon as they are saved."><Button type="submit" loading={isSubmitting}>Save settings</Button></PageHeader>
      <Panel title="Integrations">
        <ul className="flex flex-wrap gap-4 text-sm">
          <li>Email (SMTP): <Badge tone={on.email ? 'green' : 'amber'}>{on.email ? 'Configured' : 'Not configured'}</Badge></li>
          <li>PayHere: <Badge tone={on.payhere ? 'green' : 'amber'}>{on.payhere ? 'Configured' : 'Not configured'}</Badge></li>
          <li>Image storage: <Badge>{on.storage}</Badge></li>
          <li>MongoDB transactions: <Badge>{on.transactions ? 'On' : 'Off (standalone mode)'}</Badge></li>
        </ul>
        <p className="mt-2 text-xs text-muted">Keys and passwords are set in backend/.env, never here.</p>
      </Panel>
      <Panel title="Shop identity">
        <div className="grid gap-4 md:grid-cols-2">
          {f('shopName', 'Shop name', { required: true })}{f('tagline', 'Tagline')}
          <BrandImage field="logo" label="Shop logo" url={images.logo} onChange={setImage} />
          <BrandImage field="favicon" label="Favicon" url={images.favicon} onChange={setImage} />
          {area('description', 'Shop description', 3)}{area('footerText', 'Footer text', 3)}
        </div>
      </Panel>
      <Panel title="Contact and social">
        <div className="grid gap-4 md:grid-cols-2">
          {f('phone', 'Contact phone')}{f('whatsapp', 'WhatsApp number')}{f('email', 'Email address', { type: 'email' })}{f('address', 'Business address')}
          {f('facebookUrl', 'Facebook URL', { type: 'url' })}{f('instagramUrl', 'Instagram URL', { type: 'url' })}{f('tiktokUrl', 'TikTok URL', { type: 'url' })}
        </div>
      </Panel>
      <Panel title="Homepage">
        <div className="grid gap-4 md:grid-cols-2">
          {area('announcements', 'Announcement messages (one per line)', 4)}
          {area('benefits', 'Delivery benefits (one "Title | text" per line)', 4)}
          <div className="space-y-3 md:col-span-2">
            <Field type="checkbox" label="Run a flash sale (mark products in the product form; their discount price ends with the sale)" {...register('flashSale.enabled')} />
            <div className="grid gap-4 md:grid-cols-2">{f('flashSale.title', 'Flash sale title')}{f('flashSale.endsAt', 'Flash sale ends', { type: 'datetime-local' })}</div>
          </div>
        </div>
      </Panel>
      <Panel title="Currency, delivery and returns">
        <div className="grid gap-4 md:grid-cols-2">
          {f('currencyCode', 'Currency code')}{f('currencySymbol', 'Currency symbol')}
          {f('freeDeliveryThreshold', 'Free standard delivery above (Rs., 0 = off)', { type: 'number', min: 0, step: '0.01' })}
          {f('returnWindowDays', 'Return window (days)', { type: 'number', min: 0 })}
          {area('couriers', 'Courier services (one "Name | tracking link with {number}" per line)', 4)}
          <p className="self-center text-sm text-muted">Delivery fees per method, province and district are managed under Delivery. Online payments are always charged in LKR.</p>
        </div>
      </Panel>
      <Panel title="Payments and bank details">
        <div className="mb-4 flex flex-wrap gap-6">
          <Field type="checkbox" label="Cash on delivery" {...register('enableCod')} />
          <Field type="checkbox" label="Bank transfer" {...register('enableBankTransfer')} />
          <Field type="checkbox" label="PayHere (needs keys in .env)" {...register('enablePayhere')} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {f('bank.bankName', 'Bank name')}{f('bank.accountName', 'Account name')}{f('bank.accountNumber', 'Account number')}{f('bank.branch', 'Branch')}{area('bank.instructions', 'Instructions for customers', 2)}
        </div>
      </Panel>
      <Panel title="Pages and policies">
        <div className="space-y-4">{area('aboutUs', 'About us')}{area('shippingPolicy', 'Shipping policy')}{area('returnPolicy', 'Return policy')}{area('privacyPolicy', 'Privacy policy')}{area('terms', 'Terms and conditions')}</div>
      </Panel>
      <div className="flex justify-end"><Button type="submit" loading={isSubmitting}>Save settings</Button></div>
    </form>
  );
}

export default function Settings() {
  useMeta('Settings · Admin');
  const q = useFetch('/admin/settings');
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading && !q.data) return <PageLoader />;
  return <SettingsForm initial={q.data} reload={q.reload} />;
}
