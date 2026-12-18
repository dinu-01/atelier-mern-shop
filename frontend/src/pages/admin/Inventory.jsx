import { useState } from 'react';
import { post } from '../../services/api';
import { Badge, Button, Field, Modal } from '../../components/common/ui';
import { DataTable, PageHeader, Pager, SearchBox, Select, Toolbar, run, useList, useListParams } from '../../components/admin/kit';
import { cx, dateTime } from '../../utils';

function Adjust({ row, onDone }) {
  const [type, setType] = useState('in');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (await run(() => post('/admin/inventory/adjust', { productId: row.productId, variantId: row.variantId, type, quantity: Number(quantity), reason }))) onDone();
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm">{row.name} · {row.colour} · {row.size} — <b>{row.available}</b> available</p>
      <Field label="Operation" as="select" value={type} onChange={(e) => setType(e.target.value)}><option value="in">Stock in (restock)</option><option value="out">Stock out</option><option value="set">Set exact quantity</option></Field>
      <Field label="Quantity" type="number" min={type === 'set' ? 0 : 1} step="1" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      <Field label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
      <Button type="submit" loading={busy}>Save adjustment</Button>
    </form>
  );
}

export default function Inventory() {
  const [params, set] = useListParams();
  const history = params.tab === 'history';
  const q = useList(history ? '/admin/inventory/movements' : '/admin/inventory', { q: params.q, filter: params.filter, page: params.page }, 'Inventory');
  const [row, setRow] = useState(null);
  const stockColumns = [
    { key: 'name', label: 'Product' }, { key: 'sku', label: 'SKU' },
    { key: 'colour', label: 'Colour', render: (r) => <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full border" style={{ background: r.hex }} />{r.colour}</span> },
    { key: 'size', label: 'Size' }, { key: 'available', label: 'Available', render: (r) => <b className={cx(r.available === 0 && 'text-red-800')}>{r.available}</b> }, { key: 'reserved', label: 'Reserved' }, { key: 'threshold', label: 'Low at' },
    { key: 'state', label: 'State', render: (r) => (r.available === 0 ? <Badge tone="red">Out of stock</Badge> : r.available <= r.threshold ? <Badge tone="amber">Low stock</Badge> : <Badge tone="green">In stock</Badge>) },
    { key: 'actions', label: 'Actions', render: (r) => <button type="button" className="btn-ghost btn-sm" onClick={() => setRow(r)}>Adjust / restock</button> },
  ];
  const historyColumns = [
    { key: 'createdAt', label: 'When', render: (m) => dateTime(m.createdAt) }, { key: 'productName', label: 'Product' },
    { key: 'variant', label: 'Variant', render: (m) => `${m.colourName} / ${m.size} (${m.sku})` },
    { key: 'previous', label: 'Previous' }, { key: 'change', label: 'Change', render: (m) => (m.change > 0 ? `+${m.change}` : m.change) }, { key: 'next', label: 'New' },
    { key: 'type', label: 'Type' }, { key: 'reason', label: 'Reason' }, { key: 'admin', label: 'Administrator', render: (m) => (m.admin ? `${m.admin.firstName} ${m.admin.lastName}` : 'System') },
  ];
  return (
    <div>
      <PageHeader title="Inventory">
        <Button variant={history ? 'ghost' : 'primary'} onClick={() => set('tab', '')}>Stock levels</Button>
        <Button variant={history ? 'primary' : 'ghost'} onClick={() => set('tab', 'history')}>History</Button>
      </PageHeader>
      <Toolbar>
        <SearchBox value={params.q} onChange={(v) => set('q', v)} placeholder="Product, SKU or reason" />
        {!history && <Select value={params.filter} onChange={(v) => set('filter', v)} all="All variants" options={[['low', 'Low stock'], ['out', 'Out of stock']]} />}
      </Toolbar>
      {q.view((d) => <><DataTable columns={history ? historyColumns : stockColumns} rows={d.items} rowKey={(r) => r._id || r.variantId} /><Pager data={d} set={set} /></>)}
      <Modal open={Boolean(row)} onClose={() => setRow(null)} title="Stock adjustment">{row && <Adjust row={row} onDone={() => { setRow(null); q.reload(); }} />}</Modal>
    </div>
  );
}
