import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Star, X } from 'lucide-react';
import { useSelector } from 'react-redux';
import { asset } from '../../services/api';
import { cx, money } from '../../utils';

export const useMoney = () => { const symbol = useSelector((s) => s.settings.currencySymbol); return (v) => money(v, symbol); };

export const Spinner = ({ className }) => <Loader2 aria-label="Loading" className={cx('h-5 w-5 animate-spin', className)} />;
export const Button = ({ variant = 'primary', loading, className, children, disabled, type = 'button', ...p }) => (
  <button type={type} className={cx(`btn-${variant}`, className)} disabled={disabled || loading} {...p}>{loading && <Spinner className="h-4 w-4" />}{children}</button>
);

export const Field = forwardRef(function Field({ label, error, as = 'input', type = 'text', className, children, hint, ...p }, ref) {
  const id = useId();
  const [show, setShow] = useState(false);
  const Tag = as;
  if (type === 'checkbox') {
    return (
      <div className={className}>
        <label htmlFor={id} className="flex cursor-pointer items-start gap-2 text-sm">
          <input id={id} ref={ref} type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" {...p} /><span>{label}</span>
        </label>
        {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
      </div>
    );
  }
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}</label>}
      <div className="relative">
        <Tag id={id} ref={ref} type={as === 'input' ? (type === 'password' && show ? 'text' : type) : undefined}
          className={cx('input', error && 'border-red-600', type === 'password' && 'pr-11')} aria-invalid={Boolean(error)} {...p}>{children}</Tag>
        {type === 'password' && (
          <button type="button" className="absolute inset-y-0 right-0 px-3 text-muted" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
});

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
const stack = [];
/** Escape to close, focus trap, focus restore and scroll lock for dialogs and drawers. */
function useDialog(open, onClose) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const token = {};
    stack.push(token);
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => ref.current && !ref.current.contains(document.activeElement) && ref.current.focus(), 30);
    const onKey = (e) => {
      if (stack.at(-1) !== token) return;
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]; const last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(token), 1);
      if (!stack.length) document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, children, size = 'max-w-lg' }) {
  const ref = useDialog(open, onClose);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} initial={{ y: 24 }} animate={{ y: 0 }} exit={{ y: 24 }} className={cx('max-h-[92vh] w-full overflow-y-auto bg-white shadow-soft outline-none', size)}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-3">
              <h2 className="text-base font-semibold">{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body);
}

export function Drawer({ open, onClose, title, side = 'right', children }) {
  const ref = useDialog(open, onClose);
  const from = side === 'right' ? '100%' : '-100%';
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.aside ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} initial={{ x: from }} animate={{ x: 0 }} exit={{ x: from }} transition={{ type: 'tween', duration: 0.28 }}
            className={cx('absolute inset-y-0 flex w-[min(92vw,420px)] flex-col bg-white outline-none', side === 'right' ? 'right-0' : 'left-0')}>
            <div className="flex items-center justify-between border-b px-5 py-3">
              <h2 className="text-sm font-semibold uppercase tracking-widest">{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>, document.body);
}

const ConfirmContext = createContext(null);
export const useConfirm = () => useContext(ConfirmContext);
export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  const confirm = useCallback((options) => new Promise((resolve) => setAsk({ ...options, resolve })), []);
  const done = (value) => { ask?.resolve(value); setAsk(null); };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal open={Boolean(ask)} onClose={() => done(false)} title={ask?.title || 'Please confirm'}>
        <p className="text-sm text-neutral-700">{ask?.message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => done(false)}>Keep</Button>
          <Button onClick={() => done(true)}>{ask?.action || 'Confirm'}</Button>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export const Skeleton = ({ className }) => <div aria-hidden="true" className={cx('animate-pulse bg-soft', className)} />;
export const PageLoader = () => <div className="flex min-h-[50vh] items-center justify-center"><Spinner className="h-7 w-7 text-gold" /></div>;
export const Empty = ({ icon: Icon, title, text, children }) => (
  <div className="flex flex-col items-center px-4 py-16 text-center">
    {Icon && <Icon size={38} strokeWidth={1.2} className="mb-4 text-gold" />}
    <h2 className="font-serif text-2xl">{title}</h2>
    {text && <p className="mt-2 max-w-md text-sm text-muted">{text}</p>}
    {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
  </div>
);
export const ErrorState = ({ message, onRetry }) => (
  <div role="alert" className="flex flex-col items-center px-4 py-14 text-center">
    <p className="text-sm text-red-800">{message}</p>
    {onRetry && <Button variant="outline" className="mt-4" onClick={onRetry}>Try again</Button>}
  </div>
);

const TONES = {
  green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-900', red: 'bg-red-50 text-red-800',
  blue: 'bg-sky-50 text-sky-900', gray: 'bg-gray-100 text-gray-700',
};
const STATUS_TONE = {
  active: 'green', Delivered: 'green', Paid: 'green', approved: 'green', completed: 'green', subscribed: 'green',
  Pending: 'amber', 'Pending Verification': 'amber', pending: 'amber', draft: 'amber', requested: 'amber', 'Return Requested': 'amber',
  Cancelled: 'red', Failed: 'red', Rejected: 'red', blocked: 'red', rejected: 'red', Returned: 'red',
  Confirmed: 'blue', Processing: 'blue', Packed: 'blue', Shipped: 'blue', 'Out for Delivery': 'blue',
};
export const Badge = ({ children, tone }) => <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize', TONES[tone || STATUS_TONE[children] || 'gray'])}>{children}</span>;

export function Pagination({ page, pages, onChange }) {
  if (!pages || pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="no-print mt-8 flex items-center justify-center gap-3 text-sm">
      <button type="button" className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <span>Page {page} of {pages}</span>
      <button type="button" className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
    </nav>
  );
}

export const Stars = ({ value = 0, size = 14, onChange }) => (
  <span className="inline-flex items-center gap-0.5" role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? 'Rating' : `${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => {
      const star = <Star size={size} className={n <= Math.round(value) ? 'fill-gold text-gold' : 'text-gray-300'} />;
      return onChange ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} stars`} onClick={() => onChange(n)} className="p-1">{star}</button> : <span key={n}>{star}</span>;
    })}
  </span>
);

export const Img = ({ src, alt = '', className, eager, ...p }) => (
  <img src={asset(src)} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" className={className}
    onError={(e) => { if (!e.currentTarget.dataset.failed) { e.currentTarget.dataset.failed = '1'; e.currentTarget.src = '/placeholder.svg'; } }} {...p} />
);
