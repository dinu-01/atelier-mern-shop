import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2, UploadCloud } from 'lucide-react';
import { api, errorMessage } from '../../services/api';
import { useDebounce, useFetch, useMeta } from '../../hooks';
import { Empty, ErrorState, Img, Pagination, Skeleton } from '../common/ui';
import { cx } from '../../utils';

export const PageHeader = ({ title, subtitle, children }) => (
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-xl font-bold text-navy sm:text-2xl">{title}</h1>{subtitle && <p className="text-sm text-muted">{subtitle}</p>}</div>
    <div className="no-print flex flex-wrap gap-2">{children}</div>
  </div>
);
export const Panel = ({ title, children, className, action }) => (
  <section className={cx('min-w-0 border border-gray-200 bg-white p-4 sm:p-5', className)}>
    {title && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-bold uppercase tracking-wider text-navy">{title}</h2>{action}</div>}
    {children}
  </section>
);

/** columns: [{ key, label, render(row), className }] */
export function DataTable({ columns, rows, rowKey = (r) => r._id, selected, onSelect, empty = 'No records found' }) {
  const all = rows.length > 0 && rows.every((r) => selected?.includes(rowKey(r)));
  return (
    <div className="overflow-x-auto border border-gray-200 bg-white">
      <table className="w-full min-w-max text-left text-sm">
        <thead className="border-b bg-gray-50 text-[11px] uppercase tracking-wider text-muted">
          <tr>
            {onSelect && <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all" checked={all} onChange={() => onSelect(all ? [] : rows.map(rowKey))} /></th>}
            {columns.map((c) => <th key={c.key} scope="col" className={cx('px-3 py-2 font-semibold', c.className)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, i) => (
            <tr key={rowKey(row) ?? i} className="hover:bg-gray-50">
              {onSelect && <td className="px-3 py-2"><input type="checkbox" aria-label="Select row" checked={selected.includes(rowKey(row))} onChange={() => onSelect(selected.includes(rowKey(row)) ? selected.filter((x) => x !== rowKey(row)) : [...selected, rowKey(row)])} /></td>}
              {columns.map((c) => <td key={c.key} className={cx('px-3 py-2 align-middle', c.className)}>{c.render ? c.render(row) : row[c.key] ?? '—'}</td>)}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length + (onSelect ? 1 : 0)}><Empty title={empty} /></td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Filters live in the URL so searches can be linked and survive reloads. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const set = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  }, { replace: true });
  return [Object.fromEntries(params), set];
}

export function SearchBox({ value = '', onChange, placeholder = 'Search…' }) {
  const [v, setV] = useState(value);
  const slow = useDebounce(v, 350);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => { if (slow !== value) onChange(slow); }, [slow]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input className="input w-full sm:w-64" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} />;
}
export const Select = ({ value = '', onChange, options, all, label }) => (
  <select className="input w-auto max-w-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label || all}>
    {all && <option value="">{all}</option>}
    {options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}
  </select>
);
export const Toolbar = ({ children }) => <div className="no-print mb-3 flex flex-wrap items-center gap-2">{children}</div>;

/** Server-paginated list with loading, error and retry states. */
export function useList(url, params, title) {
  useMeta(title ? `${title} · Admin` : undefined);
  const q = useFetch(url, params);
  const view = (render) => {
    if (q.error) return <ErrorState message={q.error} onRetry={q.retry} />;
    if (q.loading || !q.data) return <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 bg-white" />)}</div>;
    return render(q.data);
  };
  return { ...q, view };
}
export const Pager = ({ data, set }) => <Pagination page={data.page} pages={data.pages} onChange={(p) => set('page', String(p))} />;

/** Runs a request, shows its outcome and reports whether it succeeded. */
export async function run(fn) {
  try { const res = await fn(); if (res?.message) toast.success(res.message); return res || true; }
  catch (e) { toast.error(errorMessage(e), { duration: 6000 }); return null; }
}

export async function uploadFile(url, form, onProgress, method = 'post') {
  const res = await api[method](url, form, { onUploadProgress: (p) => onProgress?.(Math.round((p.loaded / (p.total || p.loaded || 1)) * 100)) });
  return res.data;
}

export function Dropzone({ onFiles, multiple, label = 'Drag images here or click to choose' }) {
  const [over, setOver] = useState(false);
  const accept = (list) => {
    const files = [...list].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (files.length < list.length) toast.error('Only JPG, PNG and WebP images are accepted');
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}
      className={cx('flex cursor-pointer flex-col items-center gap-1 border-2 border-dashed p-4 text-center text-xs text-muted focus-within:border-steel', over ? 'border-steel bg-sky-50' : 'border-gray-300')}>
      <UploadCloud size={22} />
      {label}
      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple={multiple} onChange={(e) => { accept(e.target.files); e.target.value = ''; }} />
    </label>
  );
}

/** Single image (category, banner, brand). Value is { url, storageKey }. */
export function ImageField({ label, value, folder, onChange }) {
  const [progress, setProgress] = useState(null);
  const upload = async ([file]) => {
    const form = new FormData();
    form.append('folder', folder);
    form.append('image', file);
    setProgress(0);
    try { onChange((await uploadFile('/admin/uploads', form, setProgress)).data); }
    catch (e) { toast.error(errorMessage(e)); }
    setProgress(null);
  };
  return (
    <div>
      <p className="label">{label}</p>
      {value?.url && (
        <div className="relative mb-2 inline-block">
          <Img src={value.url} alt={`${label} preview`} className="h-32 max-w-full border object-cover" />
          <button type="button" onClick={() => onChange(null)} aria-label="Remove image" className="absolute right-1 top-1 rounded-full bg-white p-1 shadow"><Trash2 size={14} /></button>
        </div>
      )}
      <Dropzone onFiles={upload} label={value?.url ? 'Drop a new image to replace' : undefined} />
      {progress !== null && <progress className="mt-1 w-full" max="100" value={progress}>{progress}%</progress>}
    </div>
  );
}
