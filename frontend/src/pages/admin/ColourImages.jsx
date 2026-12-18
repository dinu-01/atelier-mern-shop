/** Images of one colour: saved ones (changed immediately) and pending ones (uploaded on save). */
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Trash2, X } from 'lucide-react';
import { del, patch, post } from '../../services/api';
import { Button, Img, useConfirm } from '../../components/common/ui';
import { Dropzone, run, uploadFile } from '../../components/admin/kit';
import { cx } from '../../utils';

const TYPES = ['front', 'back', 'detail'];

export function pendingFrom(files, existing) {
  const taken = new Set(existing.map((i) => i.type));
  return files.map((file) => {
    const type = !taken.has('front') ? 'front' : !taken.has('back') ? 'back' : 'detail';
    taken.add(type);
    return { id: `${file.name}-${Math.random()}`, file, type, preview: URL.createObjectURL(file) };
  });
}

export default function ColourImages({ productId, group, pending, setPending, onServer, maxMb }) {
  const confirm = useConfirm();
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(null);
  const [dragging, setDragging] = useState(null);
  const images = [...(group?.images || [])].sort((a, b) => a.order - b.order);
  const base = `/admin/products/${productId}`;

  const act = async (fn) => { const res = await run(fn); if (res?.data) onServer(res.data); };
  const reorder = (ids) => act(() => patch(`${base}/colours/${group._id}/images/order`, { ids }));
  const move = (from, to) => {
    if (to < 0 || to >= images.length || from === to) return;
    const ids = images.map((i) => i._id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    reorder(ids);
  };
  const replace = async (image, [file]) => {
    const form = new FormData();
    form.append('image', file);
    setBusy({ id: image._id, progress: 0 });
    await act(() => uploadFile(`${base}/images/${image._id}/file`, form, (progress) => setBusy({ id: image._id, progress }), 'put'));
    setBusy(null);
  };
  const remove = async (ids) => {
    if (!(await confirm({ message: `Delete ${ids.length} image(s)? This cannot be undone.`, action: 'Delete' }))) return;
    await act(() => (ids.length === 1 ? del(`${base}/images/${ids[0]}`) : post(`${base}/images/bulk-delete`, { ids })));
    setPicked([]);
  };
  const addFiles = (files) => {
    const limit = (maxMb || 5) * 1024 * 1024;
    const ok = files.filter((f) => f.size <= limit);
    if (ok.length < files.length) run(() => Promise.reject(new Error(`Each image must be ${maxMb || 5} MB or smaller`)));
    setPending([...pending, ...pendingFrom(ok, [...images, ...pending])]);
  };

  return (
    <div>
      <p className="label">Images <span className="font-normal normal-case">— front and back are required to publish</span></p>
      {(images.length > 0 || pending.length > 0) && (
        <ul className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((img, i) => (
            <li key={img._id} draggable onDragStart={() => setDragging(i)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (dragging !== null) move(dragging, i); setDragging(null); }} className="border bg-white p-2 text-xs">
              <div className="relative">
                <Img src={img.url} alt={img.alt} className="aspect-[4/5] w-full cursor-move object-cover" />
                <input type="checkbox" aria-label="Select image" checked={picked.includes(img._id)} onChange={() => setPicked(picked.includes(img._id) ? picked.filter((x) => x !== img._id) : [...picked, img._id])} className="absolute left-1 top-1 h-4 w-4" />
                <button type="button" onClick={() => remove([img._id])} aria-label="Delete image" className="absolute right-1 top-1 rounded-full bg-white p-1 shadow"><Trash2 size={13} /></button>
                {busy?.id === img._id && <progress className="absolute inset-x-1 bottom-1 w-[95%]" max="100" value={busy.progress}>{busy.progress}%</progress>}
              </div>
              <div className="mt-1 flex items-center justify-between">
                <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, i - 1)} className="p-1 disabled:opacity-30"><ArrowLeft size={13} /></button>
                <select aria-label="Image type" value={img.type} onChange={(e) => act(() => patch(`${base}/images/${img._id}`, { type: e.target.value }))} className="border py-0.5 capitalize">{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                <button type="button" aria-label="Move later" disabled={i === images.length - 1} onClick={() => move(i, i + 1)} className="p-1 disabled:opacity-30"><ArrowRight size={13} /></button>
              </div>
              <div className="mt-1 flex gap-1">
                <button type="button" aria-pressed={img.isPrimary} onClick={() => act(() => patch(`${base}/images/${img._id}`, { isPrimary: true }))} className={cx('flex-1 border py-0.5', img.isPrimary && 'bg-navy text-white')}>Primary</button>
                <button type="button" aria-pressed={img.isHover} onClick={() => act(() => patch(`${base}/images/${img._id}`, { isHover: true }))} className={cx('flex-1 border py-0.5', img.isHover && 'bg-navy text-white')}>Hover</button>
              </div>
              <input key={img.alt} aria-label="Alternative text" placeholder="Alt text" defaultValue={img.alt} maxLength={200} onBlur={(e) => e.target.value !== img.alt && act(() => patch(`${base}/images/${img._id}`, { alt: e.target.value }))} className="mt-1 w-full border px-1 py-0.5" />
              <label className="mt-1 block cursor-pointer text-center underline focus-within:outline">Replace<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={(e) => e.target.files.length && replace(img, e.target.files)} /></label>
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.id} className="border border-dashed border-steel bg-sky-50 p-2 text-xs">
              <div className="relative">
                <img src={p.preview} alt={`Preview of ${p.file.name}`} className="aspect-[4/5] w-full object-cover" />
                <button type="button" aria-label="Remove from upload" onClick={() => setPending(pending.filter((x) => x.id !== p.id))} className="absolute right-1 top-1 rounded-full bg-white p-1 shadow"><X size={13} /></button>
              </div>
              <p className="mt-1 text-center font-semibold text-steel">Not uploaded yet</p>
              <select aria-label="Image type" value={p.type} onChange={(e) => setPending(pending.map((x) => (x.id === p.id ? { ...x, type: e.target.value } : x)))} className="mt-1 w-full border py-0.5 capitalize">{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            </li>
          ))}
        </ul>
      )}
      {picked.length > 0 && <Button variant="ghost" className="btn-sm mb-2" onClick={() => remove(picked)}>Delete {picked.length} selected</Button>}
      <Dropzone multiple onFiles={addFiles} label="Drag images here or click to choose (JPG, PNG, WebP). They upload when you save." />
    </div>
  );
}
