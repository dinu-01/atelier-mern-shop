import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { useSelector } from 'react-redux';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { errorMessage, post, put, asset } from '../../services/api';
import { useFetch, useMeta } from '../../hooks';
import { Button, ErrorState, Field, Modal, PageLoader, useConfirm, useMoney } from '../../components/common/ui';
import { PageHeader, Panel, uploadFile } from '../../components/admin/kit';
import ColourImages from './ColourImages';
import { fromCents, toCents } from '../../utils';

const uid = () => Math.random().toString(36).slice(2);
const newVariant = () => ({ key: uid(), size: '', sizeLabel: '', sku: '', stock: 0, lowStockThreshold: 3, priceOverride: '', isActive: true });
const newColour = () => ({ key: uid(), colour: '', name: '', hex: '#171717', isActive: true, variants: [newVariant()] });

const toColourState = (product) => product.colours.map((c) => ({
  key: c._id, _id: c._id, colour: c.colour || '', name: c.name, hex: c.hex, isActive: c.isActive,
  variants: c.variants.map((v) => ({ key: v._id, _id: v._id, size: v.size || '', sizeLabel: v.sizeLabel, sku: v.sku, stock: v.stock, loadedStock: v.stock, lowStockThreshold: v.lowStockThreshold, priceOverride: v.priceOverride ? fromCents(v.priceOverride) : '', isActive: v.isActive })),
}));

const toValues = (p) => ({
  name: p?.name || '', slug: p?.slug || '', code: p?.code || '', brand: p?.brand?._id || p?.brand || '', category: p?.category?._id || p?.category || '', subcategory: p?.subcategory?._id || p?.subcategory || '',
  shortDescription: p?.shortDescription || '', description: p?.description || '', material: p?.material || '', fabricType: p?.fabricType || '', careInstructions: p?.careInstructions || '', gender: p?.gender || 'unisex', ageGroup: p?.ageGroup || '',
  tags: (p?.tags || []).join(', '), specifications: (p?.specifications || []).map((s) => `${s.label}: ${s.value}`).join('\n'),
  costPrice: p ? fromCents(p.costPrice) : '', regularPrice: p ? fromCents(p.regularPrice) : '', sellingPrice: p?.sellingPrice && p.sellingPrice !== p.regularPrice ? fromCents(p.sellingPrice) : '', discountPrice: p?.discountPrice ? fromCents(p.discountPrice) : '',
  status: p?.status || 'draft', isFeatured: Boolean(p?.isFeatured), isNewArrival: Boolean(p?.isNewArrival), isFlashSale: Boolean(p?.isFlashSale),
});

function Editor({ initial }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const money = useMoney();
  const [product, setProduct] = useState(initial);
  const [colours, setColours] = useState(() => (initial ? toColourState(initial) : [newColour()]));
  const [pending, setPending] = useState({});
  const [progress, setProgress] = useState('');
  const [preview, setPreview] = useState(null);
  const version = useRef(initial?.__v);
  const maxMb = useSelector((s) => s.settings.features?.maxFileMb);
  const form = useForm({ defaultValues: toValues(initial) });
  const { register, watch, setValue, formState: { errors, isDirty } } = form;

  const categories = useFetch('/admin/categories', { limit: 200 });
  const subcategories = useFetch('/admin/subcategories', { limit: 500 });
  const brands = useFetch('/admin/brands', { limit: 200 });
  const library = useFetch('/admin/colours', { limit: 500, status: 'active' });
  const sizes = useFetch('/admin/sizes', { limit: 500, status: 'active' });
  const category = watch('category');
  const [regular, selling, discount] = watch(['regularPrice', 'sellingPrice', 'discountPrice']);
  const effective = Number(discount) || Number(selling) || Number(regular) || 0;
  const percent = Number(regular) > effective && effective > 0 ? Math.round((1 - effective / Number(regular)) * 100) : 0;
  const hasPending = Object.values(pending).some((l) => l.length);
  const [touched, setTouched] = useState(false);
  const dirty = isDirty || touched || hasPending;
  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const editColour = (key, changes) => { setTouched(true); setColours((list) => list.map((c) => (c.key === key ? { ...c, ...changes } : c))); };
  const editVariant = (ckey, vkey, changes) => editColour(ckey, { variants: colours.find((c) => c.key === ckey).variants.map((v) => (v.key === vkey ? { ...v, ...changes } : v)) });
  const removeColour = async (c) => {
    if (!(await confirm({ message: `Remove ${c.name || 'this colour'} and its sizes? It takes effect when you save.`, action: 'Remove' }))) return;
    setTouched(true);
    setColours((list) => list.filter((x) => x.key !== c.key));
    setPending((p) => ({ ...p, [c.key]: [] }));
  };

  /** Image actions save immediately; adopt the new images and version without discarding unsaved form edits. */
  const onServer = (next) => { setProduct(next); version.current = next.__v; };

  const body = (values, list, status, holdBack) => ({
    ...values,
    status,
    costPrice: toCents(values.costPrice) ?? 0,
    regularPrice: toCents(values.regularPrice) ?? 0,
    sellingPrice: toCents(values.sellingPrice) ?? 0,
    discountPrice: toCents(values.discountPrice),
    specifications: values.specifications.split('\n').map((l) => l.split(':')).filter((p) => p.length > 1 && p[0].trim()).map(([label, ...rest]) => ({ label: label.trim(), value: rest.join(':').trim() })),
    slug: values.slug || undefined,
    ...(version.current !== undefined ? { __v: version.current } : {}),
    colours: list.map((c) => ({
      _id: c._id, colour: c.colour || undefined, name: c.name, hex: c.hex, isActive: holdBack?.has(c.key) ? false : c.isActive,
      variants: c.variants.map((v) => ({
        _id: v._id, size: v.size || undefined, sizeLabel: v.sizeLabel, sku: v.sku || undefined,
        // Existing stock is only sent when it was edited, so sales made meanwhile are never overwritten.
        ...(!v._id || Number(v.stock) !== v.loadedStock ? { stock: Number(v.stock) } : {}),
        lowStockThreshold: Number(v.lowStockThreshold), priceOverride: toCents(v.priceOverride), isActive: v.isActive,
      })),
    })),
  });

  const save = (target) => form.handleSubmit(async (values) => {
    if (!colours.every((c) => c.name && c.variants.every((v) => v.sizeLabel))) { toast.error('Every colour needs a name, and every size row needs a size'); return; }
    const status = target || values.status;
    let saved = product;
    let list = colours;
    try {
      setProgress('Saving…');
      // Colours that do not have two saved images yet stay hidden until their uploads finish.
      const holdBack = new Set(colours.filter((c) => (product?.colours.find((x) => x._id === c._id)?.images.length || 0) < 2).map((c) => c.key));
      const uploads = colours.filter((c) => pending[c.key]?.length);
      if (uploads.length) {
        const interim = product?.status === 'active' && status === 'active' ? 'active' : 'draft';
        const first = body(values, colours, interim, holdBack);
        saved = (saved ? await put(`/admin/products/${saved._id}`, first) : await post('/admin/products', first)).data;
        version.current = saved.__v;
        // Match the colours just created to their form rows (new ones are appended in order).
        const known = new Set(colours.map((c) => c._id).filter(Boolean));
        const created = saved.colours.filter((c) => !known.has(c._id));
        list = colours.map((c) => (c._id ? c : { ...c, _id: created.shift()?._id }));
        list = list.map((c) => ({ ...c, variants: toColourState(saved).find((x) => x._id === c._id)?.variants.map((v) => ({ ...v })) || c.variants }));
        setProduct(saved);
        setColours(list);
        for (const c of list) {
          const files = pending[c.key];
          if (!files?.length) continue;
          const data = new FormData();
          files.forEach((f) => data.append('images', f.file));
          data.append('types', files.map((f) => f.type).join(','));
          const res = await uploadFile(`/admin/products/${saved._id}/colours/${c._id}/images`, data, (p) => setProgress(`Uploading ${c.name} images… ${p}%`));
          saved = res.data;
          version.current = saved.__v;
          files.forEach((f) => URL.revokeObjectURL(f.preview));
          setPending((all) => ({ ...all, [c.key]: [] }));
          setProduct(saved);
        }
        setProgress('Finishing…');
      }
      const final = body(values, list, status);
      const res = saved ? await put(`/admin/products/${saved._id}`, final) : await post('/admin/products', final);
      version.current = res.data.__v;
      setProduct(res.data);
      setColours(toColourState(res.data));
      setTouched(false);
      form.reset(toValues(res.data));
      toast.success(target === 'active' ? 'Product published' : 'Product saved');
      if (!initial) navigate(`/admin/products/${res.data._id}/edit`, { replace: true });
    } catch (e) {
      toast.error(errorMessage(e), { duration: 9000 });
      // Part of the product exists now: continue on its edit page instead of creating a duplicate.
      if (!initial && saved) navigate(`/admin/products/${saved._id}/edit`, { replace: true });
    } finally { setProgress(''); }
  }, () => toast.error('Please fix the highlighted fields'))();

  const price = (label, name, rule) => <Field label={label} type="number" step="0.01" min="0" error={errors[name]?.message} {...register(name, { min: { value: 0, message: 'Cannot be negative' }, ...rule })} />;
  const text = (label, name, props, rule) => <Field label={label} error={errors[name]?.message} {...props} {...register(name, rule)} />;
  const options = (list, empty) => <><option value="">{empty}</option>{list?.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}</>;
  const lists = { categories: categories.data?.items, brands: brands.data?.items, subs: subcategories.data?.items.filter((s) => (s.category?._id || s.category) === category) };
  const ready = categories.data && brands.data && subcategories.data && library.data && sizes.data;
  if (!ready) return categories.error ? <ErrorState message={categories.error} onRetry={categories.retry} /> : <PageLoader />;

  const actions = (
    <>
      <Button variant="ghost" onClick={async () => { if (!dirty || await confirm({ message: 'Leave without saving your changes?', action: 'Leave' })) navigate('/admin/products'); }}>Cancel</Button>
      <Button variant="ghost" onClick={() => setPreview({ ...form.getValues() })}><Eye size={14} /> Preview</Button>
      <Button variant="ghost" disabled={Boolean(progress)} onClick={() => save('draft')}>Save as draft</Button>
      <Button variant="outline" disabled={Boolean(progress)} onClick={() => save()}>Save product</Button>
      <Button disabled={Boolean(progress)} onClick={() => save('active')}>Publish</Button>
    </>
  );

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="space-y-4">
      <PageHeader title={product ? `Edit: ${product.name}` : 'Add product'} subtitle={product ? `Current status: ${product.status}` : undefined}>{actions}</PageHeader>
      {progress && <p role="status" className="bg-sky-50 p-3 text-sm font-semibold">{progress}</p>}

      <Panel title="General information">
        <div className="grid gap-4 md:grid-cols-2">
          {text('Product name', 'name', {}, { required: 'Product name is required' })}
          {text('Product code', 'code', {}, { required: 'Product code is required' })}
          {text('Slug (optional)', 'slug', { hint: 'Used in the web address. Left blank, it comes from the name.' })}
          <Field label="Brand" as="select" key={`b${lists.brands.length}`} {...register('brand')}>{options(lists.brands, 'No brand')}</Field>
          <Field label="Main category" as="select" error={errors.category?.message} {...register('category', { required: 'Choose a category', onChange: () => setValue('subcategory', '') })}>{options(lists.categories, 'Choose…')}</Field>
          <Field label="Subcategory" as="select" key={`s${category}`} {...register('subcategory')}>{options(lists.subs, 'None')}</Field>
          {text('Short description', 'shortDescription', { maxLength: 300 })}
          {text('Material', 'material')}
          {text('Fabric type', 'fabricType')}
          {text('Washing instructions', 'careInstructions')}
          <Field label="Gender" as="select" {...register('gender')}><option value="unisex">Unisex</option><option value="men">Men</option><option value="women">Women</option><option value="kids">Kids</option></Field>
          {text('Age group', 'ageGroup', { placeholder: 'e.g. adult, kids, baby' })}
          {text('Full description', 'description', { as: 'textarea', rows: 5, className: 'md:col-span-2' })}
          {text('Specifications (one "Label: value" per line)', 'specifications', { as: 'textarea', rows: 3 })}
          {text('Tags (comma separated, used by collections)', 'tags', { as: 'textarea', rows: 3 })}
        </div>
      </Panel>

      <Panel title="Pricing (Rs.)">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {price('Cost price', 'costPrice')}
          {price('Regular price', 'regularPrice', { required: 'Regular price is required' })}
          {price('Selling price (blank = regular)', 'sellingPrice', { validate: (v) => !v || Number(v) <= Number(form.getValues('regularPrice')) || 'Above regular price' })}
          {price('Discount price', 'discountPrice', { validate: (v) => !v || Number(v) < Number(form.getValues('sellingPrice') || form.getValues('regularPrice')) || 'Must be below the selling price' })}
          <div><p className="label">Discount</p><p className="input bg-soft" aria-live="polite">{percent}%</p></div>
        </div>
      </Panel>

      <Panel title="Colours, images and stock" action={<Button variant="ghost" className="btn-sm" onClick={() => { setTouched(true); setColours([...colours, newColour()]); }}><Plus size={13} /> Add another colour</Button>}>
        <div className="space-y-5">
          {colours.map((c, index) => (
            <fieldset key={c.key} className="border border-gray-300 p-3 sm:p-4">
              <legend className="px-1 text-sm font-bold">Colour {index + 1}{c.name && `: ${c.name}`}</legend>
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <Field label="From library" as="select" value={c.colour} onChange={(e) => { const found = library.data.items.find((x) => x._id === e.target.value); editColour(c.key, found ? { colour: found._id, name: found.name, hex: found.hex } : { colour: '' }); }}>
                  <option value="">Custom</option>{library.data.items.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                </Field>
                <Field label="Colour name" value={c.name} onChange={(e) => editColour(c.key, { name: e.target.value })} />
                <div><p className="label">Picker</p><input type="color" aria-label="Colour picker" value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : '#000000'} onChange={(e) => editColour(c.key, { hex: e.target.value })} className="h-11 w-14 border" /></div>
                <Field label="HEX code" className="w-28" value={c.hex} maxLength={7} onChange={(e) => editColour(c.key, { hex: e.target.value })} />
                <span aria-label="Colour preview" role="img" className="mb-1 h-9 w-9 rounded-full border" style={{ background: c.hex }} />
                <Field type="checkbox" className="mb-3" label="Visible in shop" checked={c.isActive} onChange={(e) => editColour(c.key, { isActive: e.target.checked })} />
                <Button variant="ghost" className="btn-sm mb-1 ml-auto text-red-800" disabled={colours.length === 1} onClick={() => removeColour(c)}><Trash2 size={13} /> Remove colour</Button>
              </div>

              <ColourImages productId={product?._id} group={product?.colours.find((x) => x._id === c._id)} maxMb={maxMb}
                pending={pending[c.key] || []} setPending={(list) => setPending((all) => ({ ...all, [c.key]: list }))} onServer={onServer} />

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="uppercase text-muted"><tr><th className="py-1">Size</th><th>SKU (blank = auto)</th><th>Stock</th><th>Low-stock at</th><th>Variant price</th><th>Active</th><th /></tr></thead>
                  <tbody>
                    {c.variants.map((v) => {
                      const cell = (name, props) => <input className="input !min-h-[36px] !py-1" value={v[name]} onChange={(e) => editVariant(c.key, v.key, { [name]: e.target.value })} {...props} />;
                      return (
                        <tr key={v.key}>
                          <td className="py-1 pr-2">
                            <select aria-label="Size" className="input !min-h-[36px] !py-1" value={v.size} onChange={(e) => editVariant(c.key, v.key, { size: e.target.value, sizeLabel: sizes.data.items.find((s) => s._id === e.target.value)?.label || '' })}>
                              <option value="">{v.sizeLabel && !v.size ? v.sizeLabel : 'Choose…'}</option>
                              {sizes.data.items.map((s) => <option key={s._id} value={s._id}>{s.label} ({s.group})</option>)}
                            </select>
                          </td>
                          <td className="pr-2">{cell('sku', { 'aria-label': 'SKU' })}</td>
                          <td className="w-24 pr-2">{cell('stock', { type: 'number', min: 0, step: 1, 'aria-label': 'Stock quantity' })}</td>
                          <td className="w-24 pr-2">{cell('lowStockThreshold', { type: 'number', min: 0, 'aria-label': 'Low stock threshold' })}</td>
                          <td className="w-28 pr-2">{cell('priceOverride', { type: 'number', min: 0, step: '0.01', 'aria-label': 'Variant price', placeholder: 'Default' })}</td>
                          <td className="pr-2"><input type="checkbox" aria-label="Size active" checked={v.isActive} onChange={(e) => editVariant(c.key, v.key, { isActive: e.target.checked })} /></td>
                          <td><button type="button" aria-label="Remove size" className="icon-btn" onClick={() => editColour(c.key, { variants: c.variants.filter((x) => x.key !== v.key) })}><Trash2 size={14} /></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Button variant="ghost" className="btn-sm mt-2" onClick={() => editColour(c.key, { variants: [...c.variants, newVariant()] })}><Plus size={13} /> Add size</Button>
            </fieldset>
          ))}
        </div>
      </Panel>

      <Panel title="Visibility">
        <div className="flex flex-wrap items-end gap-6">
          <Field label="Status" as="select" {...register('status')}><option value="draft">Draft</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></Field>
          <Field type="checkbox" label="Featured" {...register('isFeatured')} />
          <Field type="checkbox" label="New arrival" {...register('isNewArrival')} />
          <Field type="checkbox" label="Part of the flash sale" {...register('isFlashSale')} />
          <p className="text-xs text-muted">A product is marked “Sale” automatically when it has a discount.</p>
        </div>
      </Panel>
      <div className="flex flex-wrap justify-end gap-2">{actions}</div>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title="Preview" size="max-w-2xl">
        {preview && (
          <div>
            <h3 className="font-serif text-2xl">{preview.name || 'Untitled product'}</h3>
            <p className="my-2"><b>{money(Math.round(effective * 100))}</b>{percent > 0 && <> <s className="text-muted">{money(toCents(preview.regularPrice))}</s> -{percent}%</>}</p>
            <p className="text-sm text-muted">{preview.shortDescription}</p>
            {colours.map((c) => {
              const saved = product?.colours.find((x) => x._id === c._id)?.images || [];
              return (
                <div key={c.key} className="mt-4">
                  <p className="flex items-center gap-2 text-sm font-semibold"><span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} />{c.name || 'Unnamed colour'}</p>
                  <div className="my-2 flex gap-2 overflow-x-auto">{[...saved.map((i) => asset(i.url)), ...(pending[c.key] || []).map((p) => p.preview)].map((src) => <img key={src} src={src} alt="" className="h-40 w-32 shrink-0 object-cover" />)}</div>
                  <div className="flex flex-wrap gap-1">{c.variants.filter((v) => v.sizeLabel).map((v) => <span key={v.key} className={`border px-2 py-1 text-xs ${Number(v.stock) ? '' : 'text-gray-400 line-through'}`}>{v.sizeLabel}</span>)}</div>
                </div>
              );
            })}
            <p className="mt-4 text-sm">{preview.description}</p>
          </div>
        )}
      </Modal>
    </form>
  );
}

export default function ProductForm() {
  const { id } = useParams();
  useMeta(id ? 'Edit product · Admin' : 'Add product · Admin');
  const q = useFetch(`/admin/products/${id}`, undefined, { skip: !id });
  if (!id) return <Editor key="new" />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
  if (q.loading || q.data?._id !== id) return <PageLoader />;
  return <Editor key={id} initial={q.data} />;
}
