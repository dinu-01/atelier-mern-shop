/** List + create/edit/delete screens for the simple resources, driven by configuration. */
import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { del, post, put } from '../../services/api';
import { useFetch } from '../../hooks';
import { Badge, Button, Field, Img, Modal, useConfirm, useMoney } from '../../components/common/ui';
import { DataTable, ImageField, PageHeader, Pager, SearchBox, Select, Toolbar, run, useList, useListParams } from '../../components/admin/kit';
import { date, fromCents, toCents } from '../../utils';

const STATUS = ['active', 'inactive', 'archived'];
const statusField = (options = STATUS) => ({ name: 'status', label: 'Status', type: 'select', options, default: options[0] });
const thumb = { key: 'image', label: 'Image', render: (r) => (r.image?.url ? <Img src={r.image.url} alt="" className="h-10 w-14 object-cover" /> : '—') };
const badge = { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> };

const CONFIG = {
  categories: {
    title: 'Categories', columns: [thumb, { key: 'name', label: 'Name' }, { key: 'slug', label: 'Slug' }, { key: 'displayOrder', label: 'Order' }, badge],
    fields: [{ name: 'name', label: 'Category name', required: true }, { name: 'slug', label: 'Slug (optional)' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'image', label: 'Category image', type: 'image', folder: 'categories' }, { name: 'displayOrder', label: 'Display order', type: 'number', default: 0 }, statusField()],
    reassign: true,
  },
  subcategories: {
    title: 'Subcategories', columns: [thumb, { key: 'name', label: 'Name' }, { key: 'category', label: 'Parent', render: (r) => r.category?.name }, { key: 'displayOrder', label: 'Order' }, badge], filter: ['category', 'All categories'],
    fields: [{ name: 'category', label: 'Parent category', type: 'select', from: 'categories', required: true }, { name: 'name', label: 'Subcategory name', required: true }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'image', label: 'Image', type: 'image', folder: 'categories' }, { name: 'displayOrder', label: 'Display order', type: 'number', default: 0 }, statusField()],
  },
  brands: {
    title: 'Brands', columns: [thumb, { key: 'name', label: 'Name' }, { key: 'slug', label: 'Slug' }, badge],
    fields: [{ name: 'name', label: 'Brand name', required: true }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'image', label: 'Logo', type: 'image', folder: 'brand' }, statusField()],
  },
  colours: {
    title: 'Colour library', columns: [{ key: 'preview', label: 'Preview', render: (r) => <span className="inline-block h-7 w-7 rounded-full border" style={{ background: r.hex }} /> }, { key: 'name', label: 'Name' }, { key: 'hex', label: 'HEX' }, badge],
    fields: [{ name: 'name', label: 'Colour name', required: true }, { name: 'hex', label: 'HEX colour', type: 'colour', default: '#171717' }, statusField()],
  },
  sizes: {
    title: 'Sizes', columns: [{ key: 'label', label: 'Size' }, { key: 'group', label: 'Group' }, { key: 'description', label: 'Description' }, { key: 'm', label: 'Chest / waist / hip / length', render: (r) => [r.chest, r.waist, r.hip, r.length].map((v) => v || '—').join(' / ') }, badge],
    fields: [{ name: 'label', label: 'Size label', required: true }, { name: 'group', label: 'Group', type: 'select', options: ['alpha', 'numeric', 'kids', 'waist', 'custom'], default: 'alpha' }, { name: 'description', label: 'Description' }, { name: 'chest', label: 'Chest' }, { name: 'waist', label: 'Waist' }, { name: 'hip', label: 'Hip' }, { name: 'length', label: 'Length / height' }, { name: 'displayOrder', label: 'Display order', type: 'number', default: 0 }, statusField()],
  },
  coupons: {
    title: 'Coupons', filter: ['type', 'All types', ['percentage', 'fixed']],
    columns: [{ key: 'code', label: 'Code' }, { key: 'value', label: 'Discount', render: (r, money) => (r.type === 'percentage' ? `${r.value}%` : money(r.value)) }, { key: 'minOrder', label: 'Min order', render: (r, money) => money(r.minOrder) }, { key: 'used', label: 'Used', render: (r) => `${r.usedCount}${r.usageLimit ? ` / ${r.usageLimit}` : ''}` }, { key: 'expiresAt', label: 'Expires', render: (r) => date(r.expiresAt) }, badge],
    fields: [{ name: 'code', label: 'Coupon code', required: true }, { name: 'type', label: 'Coupon type', type: 'select', options: ['percentage', 'fixed'], default: 'percentage' }, { name: 'value', label: 'Value (% or Rs.)', type: 'number', required: true },
      { name: 'minOrder', label: 'Minimum order (Rs.)', type: 'money', default: 0 }, { name: 'maxDiscount', label: 'Maximum discount (Rs., 0 = no cap)', type: 'money', default: 0 }, { name: 'startsAt', label: 'Start date', type: 'datetime' }, { name: 'expiresAt', label: 'Expiration date', type: 'datetime' },
      { name: 'usageLimit', label: 'Total usage limit (0 = unlimited)', type: 'number', default: 0 }, { name: 'perCustomerLimit', label: 'Per-customer limit (0 = unlimited)', type: 'number', default: 1 }, { name: 'categories', label: 'Applicable categories (none = all)', type: 'multi', from: 'categories' }, { name: 'products', label: 'Applicable products (none = all)', type: 'multi', from: 'products' }, statusField()],
    toForm: (r) => ({ value: r.type === 'fixed' ? fromCents(r.value) : r.value }),
    toBody: (b) => ({ ...b, value: b.type === 'fixed' ? toCents(b.value) : Number(b.value) }),
  },
  banners: {
    title: 'Banners & homepage', filter: ['placement', 'All placements', ['hero', 'collection', 'seasonal', 'promo', 'gallery']],
    note: 'Hero = top slider · Collection = featured collections · Seasonal and Promo = homepage panels · Gallery = photo strip. Announcement messages are under Settings.',
    columns: [thumb, { key: 'title', label: 'Headline' }, { key: 'placement', label: 'Placement' }, { key: 'displayOrder', label: 'Order' }, badge],
    fields: [{ name: 'placement', label: 'Placement', type: 'select', options: ['hero', 'collection', 'seasonal', 'promo', 'gallery'], default: 'hero' }, { name: 'title', label: 'Headline', required: true }, { name: 'subtitle', label: 'Small heading' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'image', label: 'Image', type: 'image', folder: 'banners' },
      { name: 'buttonText', label: 'Button text' }, { name: 'link', label: 'Destination link (starts with / or https://)' }, { name: 'secondaryText', label: 'Second button text' }, { name: 'secondaryLink', label: 'Second button link' }, { name: 'tag', label: 'Product tag (for collections)' }, { name: 'displayOrder', label: 'Display order', type: 'number', default: 0 }, statusField(['active', 'inactive'])],
  },
  'delivery-rules': {
    title: 'Delivery charges', filter: ['method', 'All methods', ['standard', 'express', 'pickup']],
    note: 'A district rule beats a province rule, which beats the default. Courier names and tracking links are under Settings; tracking numbers are added on each order.',
    columns: [{ key: 'method', label: 'Method' }, { key: 'area', label: 'Applies to', render: (r) => (r.scope === 'default' ? 'Everywhere else' : `${r.area} (${r.scope})`) }, { key: 'fee', label: 'Fee', render: (r, money) => money(r.fee) }, { key: 'freeAbove', label: 'Free above', render: (r, money) => (r.freeAbove ? money(r.freeAbove) : '—') }, { key: 'estimate', label: 'Estimate' }, badge],
    fields: [{ name: 'method', label: 'Method', type: 'select', options: ['standard', 'express', 'pickup'], default: 'standard' }, { name: 'scope', label: 'Scope', type: 'select', options: ['default', 'province', 'district'], default: 'default' }, { name: 'area', label: 'Province or district', type: 'area' }, { name: 'fee', label: 'Fee (Rs.)', type: 'money', required: true, default: 0 }, { name: 'freeAbove', label: 'Free delivery above (Rs., 0 = never)', type: 'money', default: 0 }, { name: 'estimate', label: 'Delivery estimate' }, statusField(['active', 'inactive'])],
  },
  newsletter: {
    title: 'Newsletter subscribers', columns: [{ key: 'email', label: 'Email' }, { key: 'createdAt', label: 'Subscribed', render: (r) => date(r.createdAt) }, badge],
    fields: [{ name: 'email', label: 'Email', required: true }, statusField(['subscribed', 'unsubscribed'])],
  },
};

const localDate = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

function defaults(cfg, row) {
  const values = {};
  for (const f of cfg.fields) {
    let v = row?.[f.name] ?? f.default ?? (f.type === 'multi' ? [] : f.type === 'image' ? null : '');
    if (row && f.type === 'money') v = fromCents(row[f.name]);
    if (f.type === 'datetime') v = localDate(row?.[f.name]);
    if (f.from && f.type === 'select') v = row?.[f.name]?._id || row?.[f.name] || '';
    values[f.name] = v;
  }
  return { ...values, ...(row ? cfg.toForm?.(row) : {}) };
}

function Editor({ name, row, onDone }) {
  const cfg = CONFIG[name];
  const form = useForm({ defaultValues: defaults(cfg, row) });
  const { register, control, watch, formState: { errors, isSubmitting } } = form;
  const needs = (from) => cfg.fields.some((f) => f.from === from);
  const categories = useFetch('/admin/categories', { limit: 200 }, { skip: !needs('categories') });
  const products = useFetch('/admin/products', { limit: 100 }, { skip: !needs('products') });
  const meta = useFetch('/meta', undefined, { skip: name !== 'delivery-rules' });
  const sources = { categories: categories.data?.items, products: products.data?.items };
  const scope = watch('scope');

  const submit = form.handleSubmit(async (values) => {
    let body = { ...values };
    for (const f of cfg.fields) {
      if (f.type === 'money') body[f.name] = toCents(body[f.name] || 0);
      if (f.type === 'number') body[f.name] = body[f.name] === '' ? 0 : Number(body[f.name]);
      if (f.type === 'datetime') body[f.name] = body[f.name] ? new Date(body[f.name]).toISOString() : null;
      if (f.type === 'image') body[f.name] = body[f.name]?.url ? body[f.name] : null;
    }
    if (cfg.toBody) body = cfg.toBody(body);
    if (body.slug === '') delete body.slug;
    if (await run(() => (row ? put(`/admin/${name}/${row._id}`, body) : post(`/admin/${name}`, body)))) onDone();
  });

  const field = (f) => {
    const rule = f.required ? { required: `${f.label} is required` } : undefined;
    const error = errors[f.name]?.message;
    if (f.type === 'image') return <Controller key={f.name} name={f.name} control={control} render={({ field: c }) => <ImageField label={f.label} folder={f.folder} value={c.value} onChange={c.onChange} />} />;
    if (f.type === 'colour') {
      return (
        <Controller key={f.name} name={f.name} control={control} rules={{ pattern: { value: /^#[0-9a-fA-F]{6}$/, message: 'Use a 6-digit HEX code like #2563EB' } }} render={({ field: c }) => (
          <div><p className="label">{f.label}</p><div className="flex gap-2"><input type="color" aria-label="Colour picker" className="h-11 w-14 border" value={/^#[0-9a-f]{6}$/i.test(c.value) ? c.value : '#000000'} onChange={(e) => c.onChange(e.target.value)} /><input className="input" aria-label="HEX code" value={c.value} onChange={(e) => c.onChange(e.target.value)} /></div>{error && <p className="text-xs text-red-700">{error}</p>}</div>
        )} />
      );
    }
    if (f.type === 'multi') {
      return (
        <Controller key={f.name} name={f.name} control={control} render={({ field: c }) => (
          <fieldset><legend className="label">{f.label}</legend><div className="max-h-36 overflow-y-auto border p-2">
            {(sources[f.from] || []).map((o) => <label key={o._id} className="flex gap-2 py-0.5 text-sm"><input type="checkbox" checked={c.value.includes(o._id)} onChange={(e) => c.onChange(e.target.checked ? [...c.value, o._id] : c.value.filter((x) => x !== o._id))} />{o.name}</label>)}
          </div></fieldset>
        )} />
      );
    }
    if (f.type === 'area') {
      if (scope === 'default') return null;
      const list = scope === 'province' ? Object.keys(meta.data?.provinces || {}) : Object.values(meta.data?.provinces || {}).flat().sort();
      return <Field key={`${f.name}-${scope}-${list.length}`} label={scope === 'province' ? 'Province' : 'District'} as="select" error={error} {...register(f.name, { required: 'Choose an area' })}><option value="">Choose…</option>{list.map((v) => <option key={v}>{v}</option>)}</Field>;
    }
    if (f.type === 'select') {
      const options = f.from ? (sources[f.from] || []).map((o) => [o._id, o.name]) : f.options.map((o) => [o, o]);
      return <Field key={`${f.name}-${options.length}`} label={f.label} as="select" error={error} {...register(f.name, rule)}>{f.from && <option value="">Choose…</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Field>;
    }
    const type = { number: 'number', money: 'number', datetime: 'datetime-local' }[f.type] || 'text';
    return <Field key={f.name} label={f.label} as={f.type === 'textarea' ? 'textarea' : 'input'} {...(f.type === 'textarea' ? { rows: 3 } : { type, step: f.type === 'money' ? '0.01' : undefined, min: type === 'number' ? 0 : undefined })} error={error} {...register(f.name, rule)} />;
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {cfg.fields.map(field)}
      <div className="flex justify-end gap-3"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" loading={isSubmitting}>Save</Button></div>
    </form>
  );
}

function Reassign({ category, onDone }) {
  const categories = useFetch('/admin/categories', { limit: 200 });
  const [to, setTo] = useState('');
  const [sub, setSub] = useState('');
  const subs = useFetch('/admin/subcategories', { category: to, limit: 200 }, { skip: !to });
  return (
    <div className="space-y-4">
      <p className="text-sm">Move every product in <b>{category.name}</b> to another category.</p>
      <Field label="Destination category" as="select" value={to} onChange={(e) => { setTo(e.target.value); setSub(''); }}><option value="">Choose…</option>{categories.data?.items.filter((c) => c._id !== category._id && c.status !== 'archived').map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Field>
      <Field label="Destination subcategory (optional)" as="select" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">None</option>{to && subs.data?.items.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Field>
      <Button disabled={!to} onClick={async () => { if (await run(() => post(`/admin/categories/${category._id}/reassign`, { toCategory: to, toSubcategory: sub || undefined }))) onDone(); }}>Move products</Button>
    </div>
  );
}

export default function Resources({ name }) {
  const cfg = CONFIG[name];
  const money = useMoney();
  const confirm = useConfirm();
  const [params, set] = useListParams();
  const q = useList(`/admin/${name}`, { q: params.q, status: params.status, page: params.page, [cfg.filter?.[0] || '_']: cfg.filter ? params[cfg.filter[0]] : undefined }, cfg.title);
  const parents = useFetch('/admin/categories', { limit: 200 }, { skip: cfg.filter?.[0] !== 'category' });
  const [editing, setEditing] = useState(undefined);
  const [moving, setMoving] = useState(null);
  const statuses = cfg.fields.find((f) => f.name === 'status').options;
  const done = () => { setEditing(undefined); setMoving(null); q.reload(); };
  const remove = async (row) => {
    if (!(await confirm({ title: 'Delete record', message: `Delete "${row.name || row.title || row.code || row.label || row.email || row.method}"? This cannot be undone.`, action: 'Delete' }))) return;
    if (await run(() => del(`/admin/${name}/${row._id}`))) q.reload();
  };
  const columns = [...cfg.columns.map((c) => (c.render ? { ...c, render: (r) => c.render(r, money) } : c)), {
    key: 'actions', label: 'Actions', render: (r) => (
      <div className="flex gap-1">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(r)}>Edit</button>
        {cfg.reassign && <button type="button" className="btn-ghost btn-sm" onClick={() => setMoving(r)}>Reassign</button>}
        <button type="button" className="btn-ghost btn-sm text-red-800" onClick={() => remove(r)}>Delete</button>
      </div>
    ),
  }];
  return (
    <div>
      <PageHeader title={cfg.title} subtitle={cfg.note}><Button onClick={() => setEditing(null)}>Add new</Button></PageHeader>
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} />
        <Select value={params.status} onChange={(v) => set('status', v)} options={statuses} all="Any status" />
        {cfg.filter && <Select value={params[cfg.filter[0]]} onChange={(v) => set(cfg.filter[0], v)} options={cfg.filter[2] || parents.data?.items.map((c) => [c._id, c.name]) || []} all={cfg.filter[1]} />}
      </Toolbar>
      {q.view((d) => <><DataTable columns={columns} rows={d.items} /><Pager data={d} set={set} /></>)}
      <Modal open={editing !== undefined} onClose={() => setEditing(undefined)} title={editing ? 'Edit' : 'Add new'}>
        {editing !== undefined && <Editor key={editing?._id || 'new'} name={name} row={editing} onDone={done} />}
      </Modal>
      <Modal open={Boolean(moving)} onClose={() => setMoving(null)} title="Reassign products">{moving && <Reassign category={moving} onDone={done} />}</Modal>
    </div>
  );
}
