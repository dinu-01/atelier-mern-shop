import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Copy, Eye, Pencil, Plus } from 'lucide-react';
import { del, post } from '../../services/api';
import { useFetch } from '../../hooks';
import { Badge, Button, Img, Modal, useConfirm, useMoney } from '../../components/common/ui';
import { DataTable, PageHeader, Pager, SearchBox, Select, Toolbar, run, useList, useListParams } from '../../components/admin/kit';
import { date } from '../../utils';

const firstImage = (p) => { const all = p.colours.flatMap((c) => c.images); return (all.find((i) => i.isPrimary) || all[0])?.url; };

function ProductView({ product: p }) {
  const money = useMoney();
  return (
    <div className="space-y-4 text-sm">
      <p>{p.shortDescription}</p>
      <dl className="grid grid-cols-2 gap-2">
        {[['Code', p.code], ['Category', p.category?.name], ['Subcategory', p.subcategory?.name], ['Brand', p.brand?.name], ['Cost', money(p.costPrice)], ['Price', money(p.effectivePrice)], ['Units sold', p.soldCount], ['Views', p.viewCount]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v || '—'}</dd></div>)}
      </dl>
      {p.colours.map((c) => (
        <div key={c._id} className="border p-3">
          <p className="flex items-center gap-2 font-semibold"><span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} />{c.name}{!c.isActive && <Badge>inactive</Badge>}</p>
          <div className="my-2 flex gap-2 overflow-x-auto">{c.images.map((i) => <Img key={i._id} src={i.url} alt={i.alt} className="h-24 w-20 object-cover" />)}</div>
          <table className="w-full text-left text-xs"><thead><tr><th>Size</th><th>SKU</th><th>Stock</th><th>Reserved</th></tr></thead><tbody>{c.variants.map((v) => <tr key={v._id} className="border-t"><td>{v.sizeLabel}</td><td>{v.sku}</td><td>{v.stock}</td><td>{v.reservedQuantity}</td></tr>)}</tbody></table>
        </div>
      ))}
      <div className="flex gap-3">
        <Link className="btn-primary btn-sm" to={`/admin/products/${p._id}/edit`}>Edit</Link>
        {p.status === 'active' && <Link className="btn-ghost btn-sm" to={`/product/${p.slug}`} target="_blank">Open in shop</Link>}
      </div>
    </div>
  );
}

export default function Products() {
  const money = useMoney();
  const confirm = useConfirm();
  const [params, set] = useListParams();
  const q = useList('/admin/products', params, 'Products');
  const categories = useFetch('/admin/categories', { limit: 200 });
  const brands = useFetch('/admin/brands', { limit: 200 });
  const [selected, setSelected] = useState([]);
  const [viewing, setViewing] = useState(null);

  const after = async (result) => { if (result) { setSelected([]); await q.reload(); } };
  const bulk = async (action) => {
    if (action === 'archive' && !(await confirm({ message: `Archive ${selected.length} product(s)? They will disappear from the shop.`, action: 'Archive' }))) return;
    const res = await run(() => post('/admin/products/bulk', { action, ids: selected }));
    res?.data?.skipped.forEach((s) => run(() => Promise.reject(new Error(s))));
    after(res);
  };
  const remove = async (p) => {
    if (!(await confirm({ title: 'Delete or archive', message: `Remove "${p.name}"? Products with order history are archived, others are deleted permanently.`, action: 'Remove' }))) return;
    after(await run(() => del(`/admin/products/${p._id}`)));
  };

  const columns = [
    { key: 'image', label: 'Image', render: (p) => <Img src={firstImage(p)} alt="" className="h-14 w-11 object-cover" /> },
    { key: 'name', label: 'Product name', render: (p) => <span className="block max-w-[220px] whitespace-normal font-semibold">{p.name}</span> },
    { key: 'code', label: 'SKU' },
    { key: 'category', label: 'Category', render: (p) => p.category?.name },
    { key: 'brand', label: 'Brand', render: (p) => p.brand?.name || '—' },
    { key: 'price', label: 'Price', render: (p) => money(p.regularPrice) },
    { key: 'discount', label: 'Discount price', render: (p) => (p.discountPercent ? `${money(p.effectivePrice)} (-${p.discountPercent}%)` : '—') },
    { key: 'colours', label: 'Colours', render: (p) => <span className="flex gap-1">{p.colours.map((c) => <span key={c._id} title={c.name} className="h-4 w-4 rounded-full border" style={{ background: c.hex }} />)}</span> },
    { key: 'totalStock', label: 'Stock', render: (p) => <span className={p.totalStock ? '' : 'font-bold text-red-800'}>{p.totalStock}</span> },
    { key: 'status', label: 'Status', render: (p) => <Badge>{p.status}</Badge> },
    { key: 'createdAt', label: 'Created', render: (p) => date(p.createdAt) },
    {
      key: 'actions', label: 'Actions', render: (p) => (
        <div className="flex gap-1">
          <button type="button" className="icon-btn" title="View" aria-label={`View ${p.name}`} onClick={() => setViewing(p)}><Eye size={16} /></button>
          <Link className="icon-btn" title="Edit" aria-label={`Edit ${p.name}`} to={`/admin/products/${p._id}/edit`}><Pencil size={16} /></Link>
          <button type="button" className="icon-btn" title="Duplicate" aria-label={`Duplicate ${p.name}`} onClick={async () => after(await run(() => post(`/admin/products/${p._id}/duplicate`)))}><Copy size={16} /></button>
          <button type="button" className="icon-btn text-red-800" title="Delete or archive" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><Archive size={16} /></button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title="Products"><Link to="/admin/products/new" className="btn-primary"><Plus size={15} /> Add product</Link></PageHeader>
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} placeholder="Name, code or SKU" />
        <Select value={params.status} onChange={(v) => set('status', v)} all="All except archived" options={['active', 'inactive', 'draft', 'archived']} />
        <Select value={params.category} onChange={(v) => set('category', v)} all="All categories" options={categories.data?.items.map((c) => [c._id, c.name]) || []} />
        <Select value={params.brand} onChange={(v) => set('brand', v)} all="All brands" options={brands.data?.items.map((c) => [c._id, c.name]) || []} />
        <Select value={params.stock} onChange={(v) => set('stock', v)} all="Any stock" options={[['out', 'Out of stock']]} />
        <Select value={params.flag} onChange={(v) => set('flag', v)} all="Any flag" options={[['isFeatured', 'Featured'], ['isNewArrival', 'New arrival'], ['isSale', 'On sale'], ['isFlashSale', 'Flash sale']]} />
        <Select value={params.sort} onChange={(v) => set('sort', v)} all="Newest first" options={[['name', 'Name'], ['price', 'Price'], ['stock', 'Stock']]} />
      </Toolbar>
      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 bg-sky-50 p-2 text-sm">
          <b>{selected.length} selected</b>
          {['activate', 'deactivate', 'archive'].map((a) => <Button key={a} variant="ghost" className="btn-sm" onClick={() => bulk(a)}>{a}</Button>)}
        </div>
      )}
      {q.view((d) => <><p className="mb-2 text-xs text-muted">{d.total} product(s)</p><DataTable columns={columns} rows={d.items} selected={selected} onSelect={setSelected} /><Pager data={d} set={set} /></>)}
      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.name} size="max-w-2xl">{viewing && <ProductView product={viewing} />}</Modal>
    </div>
  );
}
