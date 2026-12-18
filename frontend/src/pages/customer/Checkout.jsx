import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { Check } from 'lucide-react';
import { loadCart } from '../../store';
import { get, post, errorMessage } from '../../services/api';
import { useFetch, useMeta } from '../../hooks';
import { Button, Empty, ErrorState, Field, Img, PageLoader, useMoney } from '../../components/common/ui';
import AddressFields, { AddressText, EMPTY_ADDRESS, pickAddress } from '../../components/common/AddressFields';
import { CouponForm, Totals } from '../../components/cart/CartParts';
import { BankDetails } from '../../components/common/OrderBits';
import { rules } from '../auth/AuthPages';
import { DELIVERY_LABELS, PAYMENT_LABELS, cx, newKey } from '../../utils';

const STEPS = ['Your details', 'Delivery address', 'Delivery method', 'Payment', 'Review'];
const KEY_STORE = 'atelier.checkout';

/** The same key is reused while the order details are unchanged, so a retry can never create a second order. */
function keyFor(payload) {
  const signature = JSON.stringify([payload.customer, payload.address, payload.deliveryMethod, payload.paymentMethod]);
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY_STORE));
    if (saved?.signature === signature) return saved.key;
  } catch { /* storage unavailable */ }
  const key = newKey();
  try { sessionStorage.setItem(KEY_STORE, JSON.stringify({ signature, key })); } catch { /* storage unavailable */ }
  return key;
}

export default function Checkout() {
  useMeta('Checkout');
  const user = useSelector((s) => s.auth.user);
  const { view, loading } = useSelector((s) => s.cart);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const money = useMoney();
  const [step, setStep] = useState(0);
  const [customer, setCustomer] = useState(null);
  const [address, setAddress] = useState(null);
  const [addressId, setAddressId] = useState(undefined);
  const [method, setMethod] = useState('standard');
  const [payment, setPayment] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [placing, setPlacing] = useState(false);
  const submitting = useRef(false);

  const customerForm = useForm({ defaultValues: { firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone || '', altPhone: '' } });
  const addressForm = useForm({ defaultValues: { ...EMPTY_ADDRESS, save: false } });
  const addresses = useFetch('/account/addresses');
  const options = useFetch('/checkout/payment-options');

  useEffect(() => {
    if (addresses.data && addressId === undefined) setAddressId(addresses.data.find((a) => a.isDefault)?._id || addresses.data[0]?._id || 'new');
  }, [addresses.data, addressId]);

  const requote = async () => {
    setQuoteError('');
    try { setQuote(await get('/checkout/quote', { district: address?.district, deliveryMethod: method })); }
    catch (e) { setQuoteError(errorMessage(e)); }
  };
  useEffect(() => { if (address && view.lines.length) requote(); }, [address, method, view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  useEffect(() => {
    if (quote?.deliveryOptions.length && !quote.deliveryOptions.some((o) => o.method === method)) setMethod(quote.deliveryOptions[0].method);
  }, [quote, method]);

  if (loading && !view.lines.length) return <PageLoader />;
  if (!view.lines.length && !placing) return <Empty title="There is nothing to check out"><Link to="/shop" className="btn-primary">Continue shopping</Link></Empty>;

  const next = () => setStep((s) => s + 1);
  const submitCustomer = customerForm.handleSubmit((v) => {
    setCustomer(v);
    // Most people ship to themselves: start the new-address form with their own details.
    for (const key of ['firstName', 'lastName', 'phone']) if (!addressForm.getValues(key)) addressForm.setValue(key, v[key]);
    next();
  });
  const useSaved = () => {
    const saved = addresses.data.find((a) => a._id === addressId);
    if (!saved) return;
    setAddress(pickAddress(saved));
    next();
  };
  const submitAddress = addressForm.handleSubmit(async ({ save, ...v }) => {
    const value = pickAddress(v);
    if (save) {
      try { const res = await post('/account/addresses', value); setAddressId(res.data._id); await addresses.reload(); }
      catch (e) { toast.error(errorMessage(e)); return; }
    }
    setAddress(value);
    next();
  });

  const place = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPlacing(true);
    const payload = { customer, address, deliveryMethod: method, paymentMethod: payment, expectedTotal: quote.grandTotal };
    try {
      const res = await post('/orders', payload, { headers: { 'Idempotency-Key': keyFor(payload) } });
      try { sessionStorage.removeItem(KEY_STORE); } catch { /* storage unavailable */ }
      navigate(`/order-success/${res.data.order._id}`, { replace: true });
      dispatch(loadCart());
    } catch (e) {
      toast.error(errorMessage(e), { duration: 7000 });
      await dispatch(loadCart());
      await requote();
      setPlacing(false);
      submitting.current = false;
    }
  };

  const cf = (name, label, rule, props) => <Field label={label} error={customerForm.formState.errors[name]?.message} {...props} {...customerForm.register(name, rule)} />;
  const choice = (checked, disabled) => cx('flex cursor-pointer items-start gap-3 border p-4', checked ? 'border-ink bg-ivory' : 'border-gray-300', disabled && 'cursor-not-allowed opacity-55');
  const back = <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>Back</Button>;

  return (
    <div className="page py-8">
      <h1 className="h-section">Checkout</h1>
      <ol className="mt-5 flex gap-1 overflow-x-auto" aria-label="Checkout steps">
        {STEPS.map((label, i) => (
          <li key={label} className="min-w-0 flex-1">
            <button type="button" disabled={i > step} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined} className={cx('w-full border-t-2 pt-2 text-left text-xs', i <= step ? 'border-ink' : 'border-gray-200 text-muted')}>
              <span className="inline-flex items-center gap-1 font-semibold">{i < step ? <Check size={12} /> : `0${i + 1}`}</span>
              <span className="ml-1 hidden sm:inline">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_360px]">
        <section className="min-w-0" aria-label={STEPS[step]}>
          <h2 className="mb-4 text-lg font-semibold">{STEPS[step]}</h2>

          {step === 0 && (
            <form onSubmit={submitCustomer} noValidate className="grid gap-4 sm:grid-cols-2">
              {cf('firstName', 'First name', rules.required('First name'))}
              {cf('lastName', 'Last name', rules.required('Last name'))}
              {cf('email', 'Email address', rules.email, { type: 'email' })}
              {cf('phone', 'Phone number', rules.phone, { type: 'tel' })}
              {cf('altPhone', 'Alternative phone (optional)', { validate: (v) => !v || rules.phone.validate(v) }, { type: 'tel' })}
              <div className="sm:col-span-2"><Button type="submit">Continue</Button></div>
            </form>
          )}

          {step === 1 && (addresses.error ? <ErrorState message={addresses.error} onRetry={addresses.retry} /> : !addresses.data ? <PageLoader /> : (
            <div>
              {addresses.data.length > 0 && (
                <fieldset className="mb-5 grid gap-3 sm:grid-cols-2">
                  <legend className="sr-only">Saved addresses</legend>
                  {addresses.data.map((a) => (
                    <label key={a._id} className={choice(addressId === a._id)}>
                      <input type="radio" name="addr" className="mt-1 accent-ink" checked={addressId === a._id} onChange={() => setAddressId(a._id)} />
                      <span className="min-w-0"><span className="text-xs font-semibold uppercase">{a.label}{a.isDefault && ' · Default'}</span><AddressText a={a} /></span>
                    </label>
                  ))}
                  <label className={choice(addressId === 'new')}><input type="radio" name="addr" className="mt-1 accent-ink" checked={addressId === 'new'} onChange={() => setAddressId('new')} /><span className="text-sm font-semibold">Use a new address</span></label>
                </fieldset>
              )}
              {addressId === 'new' ? (
                <form onSubmit={submitAddress} noValidate className="space-y-4">
                  <AddressFields form={addressForm} />
                  <Field type="checkbox" label="Save this address to my account" {...addressForm.register('save')} />
                  <div className="flex gap-3">{back}<Button type="submit" loading={addressForm.formState.isSubmitting}>Continue</Button></div>
                </form>
              ) : <div className="flex gap-3">{back}<Button onClick={useSaved}>Deliver here</Button></div>}
            </div>
          ))}

          {step === 2 && (quoteError ? <ErrorState message={quoteError} onRetry={requote} /> : !quote ? <PageLoader /> : (
            <div>
              <fieldset className="space-y-3">
                <legend className="sr-only">Delivery method</legend>
                {quote.deliveryOptions.map((o) => (
                  <label key={o.method} className={choice(method === o.method)}>
                    <input type="radio" name="method" className="mt-1 accent-ink" checked={method === o.method} onChange={() => setMethod(o.method)} />
                    <span className="flex-1"><span className="block text-sm font-semibold">{DELIVERY_LABELS[o.method]}</span><span className="text-xs text-muted">{o.estimate}{o.freeAbove > 0 && !o.free && ` · Free over ${money(o.freeAbove)}`}</span></span>
                    <span className="text-sm font-semibold">{o.fee ? money(o.fee) : 'Free'}</span>
                  </label>
                ))}
              </fieldset>
              {!quote.deliveryOptions.length && <p role="alert" className="text-sm text-red-800">No delivery method is available for this district. Please contact us.</p>}
              <div className="mt-5 flex gap-3">{back}<Button disabled={!quote.deliveryOptions.length} onClick={next}>Continue</Button></div>
            </div>
          ))}

          {step === 3 && (options.error ? <ErrorState message={options.error} onRetry={options.retry} /> : !options.data ? <PageLoader /> : (
            <div>
              <fieldset className="space-y-3">
                <legend className="sr-only">Payment method</legend>
                {Object.entries(PAYMENT_LABELS).map(([value, label]) => {
                  const o = options.data[value];
                  return (
                    <label key={value} className={choice(payment === value, !o.available)}>
                      <input type="radio" name="payment" className="mt-1 accent-ink" disabled={!o.available} checked={payment === value} onChange={() => setPayment(value)} />
                      <span><span className="block text-sm font-semibold">{label}</span>
                        <span className="text-xs text-muted">{!o.available ? `Unavailable${o.reason ? `: ${o.reason.toLowerCase()}` : ''}` : value === 'cod' ? 'Pay the courier when your order arrives.' : value === 'bank_transfer' ? 'Transfer the total, then upload your receipt.' : 'Card and wallet payments on PayHere. We never see your card details.'}</span></span>
                    </label>
                  );
                })}
              </fieldset>
              {payment === 'bank_transfer' && <div className="mt-4"><BankDetails bank={options.data.bank_transfer.details} /></div>}
              <div className="mt-5 flex gap-3">{back}<Button disabled={!payment} onClick={next}>Review order</Button></div>
            </div>
          ))}

          {step === 4 && (quoteError ? <ErrorState message={quoteError} onRetry={requote} /> : !quote ? <PageLoader /> : (
            <div className="space-y-5">
              <ul className="divide-y border-y">
                {quote.lines.map((l) => (
                  <li key={l.variantId} className="flex gap-3 py-3">
                    <Img src={l.image} alt={`${l.name} in ${l.colourName}`} className="h-20 w-16 bg-ivory object-cover" />
                    <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{l.name}</p><p className="text-xs text-muted">{l.colourName} · {l.size} · Qty {l.quantity} · {money(l.unitPrice)} each</p>{l.problem && <p role="alert" className="text-xs text-red-800">{l.problem}</p>}</div>
                    <p className="text-sm font-semibold">{money(l.lineTotal)}</p>
                  </li>
                ))}
              </ul>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="card"><p className="label">Deliver to</p><AddressText a={address} /></div>
                <div className="card text-sm"><p className="label">Delivery & payment</p><p>{DELIVERY_LABELS[method]}<br /><span className="text-muted">{quote.delivery?.estimate}</span></p><p className="mt-2">{PAYMENT_LABELS[payment]}</p><p className="mt-2 text-muted">{customer.email}<br />{customer.phone}</p></div>
              </div>
              <div className="flex gap-3">{back}<Button className="flex-1 sm:flex-none" loading={placing} disabled={quote.hasProblems} onClick={place}>Place order · {money(quote.grandTotal)}</Button></div>
              {quote.hasProblems && <p role="alert" className="text-sm text-red-800">Some items are no longer available. <Link className="underline" to="/cart">Update your bag</Link>.</p>}
            </div>
          ))}
        </section>

        <aside className="h-fit space-y-4 bg-ivory p-6 lg:sticky lg:top-24">
          <h2 className="font-semibold">Order summary ({view.lines.reduce((n, l) => n + l.quantity, 0)} items)</h2>
          <CouponForm />
          <Totals quote={quote || view} showDelivery={Boolean(quote)} />
          <Link to="/cart" className="link text-sm">Edit bag</Link>
        </aside>
      </div>
    </div>
  );
}
