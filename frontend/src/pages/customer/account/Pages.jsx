import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { Bell, Clock, MapPin, Package, RotateCcw, Star } from 'lucide-react';
import { userUpdated } from '../../../store';
import { api, del, errorMessage, patch, post, put, setToken } from '../../../services/api';
import { useFetch, useMeta } from '../../../hooks';
import { Badge, Button, Empty, ErrorState, Field, Modal, PageLoader, Pagination, Stars, useConfirm, useMoney } from '../../../components/common/ui';
import AddressFields, { AddressText, EMPTY_ADDRESS, pickAddress } from '../../../components/common/AddressFields';
import { ProductGrid } from '../../../components/products/ProductCard';
import { ReviewForm } from '../Product';
import { rules } from '../../auth/AuthPages';
import { date, dateTime } from '../../../utils';

const Title = ({ children, action }) => <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="h-section">{children}</h1>{action}</div>;
const state = (q) => (q.error ? <ErrorState message={q.error} onRetry={q.retry} /> : q.loading ? <PageLoader /> : null);

function OrderRows({ orders }) {
  const money = useMoney();
  return (
    <ul className="divide-y border-y">
      {orders.map((o) => (
        <li key={o._id}>
          <Link to={`/account/orders/${o._id}`} className="flex flex-wrap items-center justify-between gap-2 py-4 hover:bg-ivory">
            <span><span className="block text-sm font-semibold">{o.orderNumber}</span><span className="text-xs text-muted">{date(o.createdAt)}</span></span>
            <span className="flex items-center gap-4"><Badge>{o.status}</Badge><span className="text-sm font-semibold">{money(o.grandTotal)}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Overview() {
  useMeta('My account');
  const user = useSelector((s) => s.auth.user);
  const wish = useSelector((s) => s.wishlist.items.length);
  const q = useFetch('/account/overview');
  if (state(q)) return state(q);
  const cards = [['Orders', q.data.orders, '/account/orders'], ['Addresses', q.data.addresses, '/account/addresses'], ['Reviews', q.data.reviews, '/account/reviews'], ['Wishlist', wish, '/wishlist']];
  return (
    <div>
      <Title>Hello, {user.firstName}</Title>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{cards.map(([l, n, to]) => <Link key={l} to={to} className="card hover:border-ink"><p className="text-2xl font-semibold">{n}</p><p className="text-xs uppercase tracking-wider text-muted">{l}</p></Link>)}</div>
      <h2 className="mb-3 mt-8 font-semibold">Recent orders</h2>
      {q.data.recent.length ? <OrderRows orders={q.data.recent} /> : <p className="text-sm text-muted">You have not ordered yet. <Link className="link" to="/shop">Start shopping</Link></p>}
    </div>
  );
}

export function Orders() {
  useMeta('My orders');
  const [page, setPage] = useState(1);
  const q = useFetch('/orders/my-orders', { page });
  if (state(q)) return state(q);
  if (!q.data.items.length) return <Empty icon={Package} title="No orders yet"><Link to="/shop" className="btn-primary">Shop now</Link></Empty>;
  return <div><Title>My orders</Title><OrderRows orders={q.data.items} /><Pagination page={q.data.page} pages={q.data.pages} onChange={setPage} /></div>;
}

export function Profile() {
  useMeta('Profile');
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  const [progress, setProgress] = useState(null);
  const [editing, setEditing] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ defaultValues: user });
  const save = handleSubmit(async ({ firstName, lastName, phone }) => {
    try { const res = await patch('/account/profile', { firstName, lastName, phone }); dispatch(userUpdated(res.data)); toast.success(res.message); setEditing(false); }
    catch (e) { toast.error(errorMessage(e)); }
  });
  const upload = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('image', file);
    setProgress(0);
    try {
      const res = await api.post('/account/avatar', form, { onUploadProgress: (p) => setProgress(Math.round((p.loaded / (p.total || p.loaded)) * 100)) });
      dispatch(userUpdated({ avatar: res.data.data.avatar }));
      toast.success(res.data.message);
    } catch (e) { toast.error(errorMessage(e)); }
    setProgress(null);
  };
  const f = (name, label, rule) => <Field label={label} error={errors[name]?.message} disabled={!editing} {...register(name, rule)} />;
  return (
    <div className="max-w-xl">
      <Title action={!editing && <Button variant="outline" onClick={() => setEditing(true)}>Edit profile</Button>}>Personal information</Title>
      <form onSubmit={save} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">{f('firstName', 'First name', rules.required('First name'))}{f('lastName', 'Last name', rules.required('Last name'))}</div>
        <Field label="Email address" value={user.email} disabled readOnly hint="Your email is your sign-in name and cannot be changed here." />
        {f('phone', 'Phone number', rules.phone)}
        {editing && <div className="flex gap-3"><Button type="submit" loading={isSubmitting}>Save changes</Button><Button variant="ghost" onClick={() => { reset(user); setEditing(false); }}>Cancel</Button></div>}
      </form>
      <div className="mt-8 border-t pt-6">
        <Field label="Profile photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => upload(e.target.files[0])} />
        {progress !== null && <progress className="mt-2 w-full" max="100" value={progress}>{progress}%</progress>}
      </div>
    </div>
  );
}

export function Password() {
  useMeta('Change password');
  const { register, handleSubmit, watch, reset, formState: { errors, isSubmitting } } = useForm();
  const submit = handleSubmit(async (values) => {
    try {
      // The server ends every other session and returns a fresh token for this one.
      const res = await patch('/auth/change-password', values);
      toast.success(res.message);
      reset();
      if (res.data?.accessToken) setToken(res.data.accessToken);
    } catch (e) { toast.error(errorMessage(e)); }
  });
  return (
    <div className="max-w-md">
      <Title>Change password</Title>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword', rules.required('Current password'))} />
        <Field label="New password" type="password" autoComplete="new-password" error={errors.newPassword?.message} {...register('newPassword', rules.password)} />
        <Field label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword', { validate: (v) => v === watch('newPassword') || 'Passwords do not match' })} />
        <Button type="submit" loading={isSubmitting}>Update password</Button>
      </form>
    </div>
  );
}

function AddressEditor({ address, onDone }) {
  const form = useForm({ defaultValues: { ...EMPTY_ADDRESS, label: 'Home', isDefault: false, ...(address._id ? { ...pickAddress(address), label: address.label, isDefault: address.isDefault } : {}) } });
  const submit = form.handleSubmit(async (values) => {
    try {
      const body = { ...pickAddress(values), label: values.label, isDefault: values.isDefault };
      const res = address._id ? await put(`/account/addresses/${address._id}`, body) : await post('/account/addresses', body);
      toast.success(res.message);
      onDone();
    } catch (e) { toast.error(errorMessage(e)); }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Label (e.g. Home, Office)" maxLength={40} {...form.register('label')} />
      <AddressFields form={form} />
      <Field type="checkbox" label="Use as my default address" {...form.register('isDefault')} />
      <Button type="submit" loading={form.formState.isSubmitting}>Save address</Button>
    </form>
  );
}

export function Addresses() {
  useMeta('Saved addresses');
  const q = useFetch('/account/addresses');
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  if (state(q)) return state(q);
  const act = async (fn) => { try { toast.success((await fn()).message); q.reload(); } catch (e) { toast.error(errorMessage(e)); } };
  return (
    <div>
      <Title action={<Button onClick={() => setEditing({})}>Add new address</Button>}>Saved addresses</Title>
      {!q.data.length && <Empty icon={MapPin} title="No saved addresses" />}
      <ul className="grid gap-4 md:grid-cols-2">
        {q.data.map((a) => (
          <li key={a._id} className="card">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase">{a.label}{a.isDefault && <Badge tone="green">Default</Badge>}</p>
            <AddressText a={a} />
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="ghost" className="btn-sm" onClick={() => setEditing(a)}>Edit</Button>
              {!a.isDefault && <Button variant="ghost" className="btn-sm" onClick={() => act(() => patch(`/account/addresses/${a._id}/default`))}>Set default</Button>}
              <Button variant="ghost" className="btn-sm" onClick={async () => { if (await confirm({ message: 'Delete this address?', action: 'Delete' })) act(() => del(`/account/addresses/${a._id}`)); }}>Delete</Button>
            </div>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?._id ? 'Edit address' : 'New address'} size="max-w-2xl">
        {editing && <AddressEditor address={editing} onDone={() => { setEditing(null); q.reload(); }} />}
      </Modal>
    </div>
  );
}

export function Returns() {
  useMeta('Return requests');
  const q = useFetch('/returns');
  if (state(q)) return state(q);
  if (!q.data.length) return <Empty icon={RotateCcw} title="No return requests" text="You can request a return from a delivered order within the return window." />;
  return (
    <div>
      <Title>Return requests</Title>
      <ul className="space-y-3">
        {q.data.map((r) => (
          <li key={r._id} className="card text-sm">
            <div className="flex flex-wrap justify-between gap-2"><Link className="link font-semibold" to={`/account/orders/${r.order?._id}`}>{r.order?.orderNumber}</Link><Badge>{r.status}</Badge></div>
            <p className="mt-2">{r.reason}</p>{r.details && <p className="text-muted">{r.details}</p>}
            {r.adminNote && <p className="mt-2 bg-ivory p-2">Shop reply: {r.adminNote}</p>}
            <p className="mt-2 text-xs text-muted">{date(r.createdAt)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Reviews() {
  useMeta('My reviews');
  const q = useFetch('/reviews/mine');
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  if (state(q)) return state(q);
  if (!q.data.length) return <Empty icon={Star} title="No reviews yet" text="Review products from your delivered orders." />;
  const remove = async (r) => {
    if (!(await confirm({ message: 'Delete this review?', action: 'Delete' }))) return;
    try { await del(`/reviews/${r._id}`); toast.success('Review deleted'); q.reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return (
    <div>
      <Title>My reviews</Title>
      <ul className="space-y-3">
        {q.data.map((r) => (
          <li key={r._id} className="card text-sm">
            <div className="flex flex-wrap justify-between gap-2"><Link className="link font-semibold" to={`/product/${r.product?.slug}`}>{r.product?.name || 'Product'}</Link><Badge>{r.status}</Badge></div>
            <Stars value={r.rating} />
            <p className="mt-1">{r.body}</p>
            <div className="mt-3 flex gap-2"><Button variant="ghost" className="btn-sm" onClick={() => setEditing(r)}>Edit</Button><Button variant="ghost" className="btn-sm" onClick={() => remove(r)}>Delete</Button></div>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit review">
        {editing && <ReviewForm productId={editing.product?._id} existing={editing} onSaved={() => { setEditing(null); q.reload(); }} />}
      </Modal>
    </div>
  );
}

export function RecentlyViewed() {
  useMeta('Recently viewed');
  const q = useFetch('/account/recently-viewed');
  if (state(q)) return state(q);
  if (!q.data.length) return <Empty icon={Clock} title="Nothing viewed yet"><Link to="/shop" className="btn-primary">Browse</Link></Empty>;
  return <div><Title>Recently viewed</Title><ProductGrid products={q.data} className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4" /></div>;
}

export function Notifications() {
  useMeta('Notifications');
  const q = useFetch('/account/notifications');
  if (state(q)) return state(q);
  const markRead = async () => { try { await patch('/account/notifications/read'); q.reload(); } catch (e) { toast.error(errorMessage(e)); } };
  if (!q.data.items.length) return <Empty icon={Bell} title="No notifications" />;
  return (
    <div>
      <Title action={q.data.unread > 0 && <Button variant="ghost" onClick={markRead}>Mark all as read</Button>}>Notifications</Title>
      <ul className="divide-y border-y">
        {q.data.items.map((n) => (
          <li key={n._id} className={n.readAt ? '' : 'bg-ivory'}>
            <Link to={n.link || '/account'} className="block px-3 py-3 text-sm"><p className="font-semibold">{n.title}</p><p>{n.message}</p><p className="text-xs text-muted">{dateTime(n.createdAt)}</p></Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
