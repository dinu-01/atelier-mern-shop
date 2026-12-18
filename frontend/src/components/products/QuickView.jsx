import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { quickView } from '../../store';
import { useFetch } from '../../hooks';
import { ErrorState, Modal, PageLoader } from '../common/ui';
import BuyBox, { useVariant } from './BuyBox';
import Gallery from './Gallery';

function Content({ product, close }) {
  const selection = useVariant(product);
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Gallery key={selection.colour?._id} images={selection.colour?.images || []} name={product.name} />
      <div className="min-w-0">
        <p className="eyebrow">{product.brand}</p>
        <h3 className="mb-3 font-serif text-2xl">{product.name}</h3>
        <BuyBox product={product} selection={selection} onDone={close} />
        <Link to={`/product/${product.slug}`} className="link mt-5 inline-block text-sm">View full details</Link>
      </div>
    </div>
  );
}

export default function QuickView() {
  const slug = useSelector((s) => s.ui.quickView);
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  const close = () => dispatch(quickView(null));
  useEffect(() => { close(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, error, loading, retry } = useFetch(`/products/${slug}`, undefined, { skip: !slug });
  return (
    <Modal open={Boolean(slug)} onClose={close} title="Quick view" size="max-w-4xl">
      {error ? <ErrorState message={error} onRetry={retry} /> : loading || data?.slug !== slug ? <PageLoader /> : <Content key={slug} product={data} close={close} />}
    </Modal>
  );
}
