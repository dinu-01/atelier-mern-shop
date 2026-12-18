import { Link, useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useFetch, useMeta } from '../../hooks';
import { ErrorState, PageLoader, useMoney } from '../../components/common/ui';
import { BankDetails, PayHereButton, ReceiptUpload } from '../../components/common/OrderBits';
import { PAYMENT_LABELS } from '../../utils';

export default function OrderSuccess() {
  useMeta('Order placed');
  const { id } = useParams();
  const money = useMoney();
  const { data: order, error, loading, retry, reload } = useFetch(`/orders/${id}`);
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (loading) return <PageLoader />;
  return (
    <div className="page max-w-xl py-14 text-center">
      <CheckCircle2 size={46} strokeWidth={1.2} className="mx-auto text-emerald-700" />
      <h1 className="h-section mt-4">Thank you</h1>
      <p className="mt-2">Your order <b>{order.orderNumber}</b> has been placed.</p>
      <p className="mt-1 text-sm text-muted">{money(order.grandTotal)} · {PAYMENT_LABELS[order.paymentMethod]} · {order.deliveryEstimate}</p>
      <div className="mt-6 space-y-4 text-left">
        {order.paymentMethod === 'bank_transfer' && <>
          <BankDetails bank={order.bank} orderNumber={order.orderNumber} />
          {order.hasReceipt ? <p role="status" className="text-center text-sm text-emerald-800">Receipt received. We will verify your payment.</p> : <ReceiptUpload orderId={order._id} onDone={reload} />}
        </>}
        {order.paymentMethod === 'payhere' && order.paymentStatus !== 'Paid' && <div className="text-center"><p className="mb-3 text-sm">Complete your payment to confirm the order.</p><PayHereButton orderId={order._id} /></div>}
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to={`/account/orders/${order._id}`} className="btn-primary">View order</Link>
        <Link to="/shop" className="btn-outline">Continue shopping</Link>
      </div>
    </div>
  );
}
