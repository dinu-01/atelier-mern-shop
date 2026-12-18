import toast from 'react-hot-toast';
import { Download, Printer } from 'lucide-react';
import { download, errorMessage } from '../../services/api';
import { useFetch } from '../../hooks';
import { Button, useMoney } from '../../components/common/ui';
import { DataTable, PageHeader, Panel, Select, Toolbar, useList, useListParams } from '../../components/admin/kit';
import { Chart } from './Dashboard';
import { date } from '../../utils';

const TYPES = [['sales', 'Sales by period'], ['products', 'Product sales'], ['categories', 'Category sales'], ['customers', 'Customers'], ['inventory', 'Inventory'], ['low-stock', 'Low stock'], ['orders', 'Orders'], ['payments', 'Payments'], ['returns', 'Returns'], ['profit', 'Profit']];
const BY_CATEGORY = ['products', 'categories'];
const NO_DATES = ['inventory', 'low-stock'];

export default function Reports() {
  const money = useMoney();
  const [params, set] = useListParams();
  const type = params.type || 'sales';
  const query = {
    ...(NO_DATES.includes(type) ? {} : { from: params.from, to: params.to }),
    ...(BY_CATEGORY.includes(type) ? { category: params.category } : {}),
    ...(type === 'sales' ? { group: params.group || 'daily' } : {}),
  };
  const q = useList(`/admin/reports/${type}`, query, 'Reports');
  const categories = useFetch('/admin/categories', { limit: 200 });
  const label = TYPES.find(([v]) => v === type)?.[1];
  return (
    <div>
      <PageHeader title="Reports" subtitle="Cancelled, returned and refunded orders are excluded from sales. Revenue counts paid orders only.">
        <Button variant="ghost" onClick={() => download(`/admin/reports/${type}`, { ...query, format: 'csv' }, `${type}-report.csv`).catch((e) => toast.error(errorMessage(e)))}><Download size={14} /> Download CSV</Button>
        <Button variant="ghost" onClick={() => window.print()}><Printer size={14} /> Print</Button>
      </PageHeader>
      <Toolbar>
        <Select label="Report" value={type} onChange={(v) => set('type', v)} options={TYPES} />
        {type === 'sales' && <Select label="Grouping" value={params.group || 'daily'} onChange={(v) => set('group', v)} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]} />}
        {!NO_DATES.includes(type) && <>
          <label className="text-xs">From <input type="date" className="input w-auto" value={params.from || ''} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="text-xs">To <input type="date" className="input w-auto" value={params.to || ''} onChange={(e) => set('to', e.target.value)} /></label>
        </>}
        {BY_CATEGORY.includes(type) && <Select value={params.category} onChange={(v) => set('category', v)} all="All categories" options={categories.data?.items.map((c) => c.name) || []} />}
      </Toolbar>
      {q.view((d) => {
        const column = d.chart && d.columns.find((c) => c.key === d.chart.y);
        return (
          <div className="space-y-4">
            <h2 className="hidden text-lg font-bold print:block">{label} report{query.from && ` from ${date(query.from)}`}{query.to && ` to ${date(query.to)}`}</h2>
            {d.note && <p className="bg-amber-50 p-3 text-sm">{d.note}</p>}
            {d.chart && d.rows.length > 0 && <Panel title={`${column.label} by ${d.columns.find((c) => c.key === d.chart.x)?.label.toLowerCase()}`}><Chart data={d.rows.slice(0, 60)} x={d.chart.x} y={d.chart.y} label={column.label} format={column.money ? money : undefined} tick={column.money ? (v) => Intl.NumberFormat('en', { notation: 'compact' }).format(v / 100) : undefined} /></Panel>}
            <DataTable rows={d.rows} rowKey={(r) => JSON.stringify(r)} empty="No data for this selection" columns={d.columns.map((c) => ({ ...c, render: c.money ? (r) => money(r[c.key]) : c.key === 'date' ? (r) => date(r[c.key]) : undefined }))} />
          </div>
        );
      })}
    </div>
  );
}
