import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useList, PageHeader, Panel } from '../../components/admin/kit';
import { Badge, useMoney } from '../../components/common/ui';
import { dateTime } from '../../utils';

const HUE = '#4A6488';
const axis = { tick: { fontSize: 11, fill: '#6E6E6E' }, tickLine: false, axisLine: { stroke: '#D1D5DB' } };
const compact = (cents) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);

export function Chart({ data, x, y, label, format = (v) => v, tick = (v) => v, type = 'bar', horizontal }) {
  if (!data?.some((r) => r[y])) return <p className="flex h-56 items-center justify-center text-sm text-muted">No data yet</p>;
  const tooltip = <Tooltip formatter={(v) => [format(v), label]} cursor={{ fill: '#F3F4F6', stroke: '#9CA3AF' }} contentStyle={{ fontSize: 12, borderRadius: 0 }} />;
  const grid = <CartesianGrid stroke="#E5E7EB" vertical={Boolean(horizontal)} horizontal={!horizontal} />;
  return (
    <figure aria-label={`${label} chart`} className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        {type === 'line' ? (
          <LineChart data={data} margin={{ left: 0, right: 8, top: 6 }}>{grid}<XAxis dataKey={x} {...axis} minTickGap={24} /><YAxis {...axis} tickFormatter={tick} width={44} allowDecimals={false} />{tooltip}<Line type="linear" dataKey={y} stroke={HUE} strokeWidth={2} dot={data.length < 3} activeDot={{ r: 5 }} isAnimationActive={false} /></LineChart>
        ) : (
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: 0, right: 8, top: 6 }}>
            {grid}
            {horizontal ? <><XAxis type="number" {...axis} tickFormatter={tick} allowDecimals={false} /><YAxis type="category" dataKey={x} {...axis} width={112} tickFormatter={(v) => (String(v).length > 17 ? `${String(v).slice(0, 16)}…` : v)} interval={0} /></>
              : <><XAxis dataKey={x} {...axis} minTickGap={12} /><YAxis {...axis} tickFormatter={tick} width={44} allowDecimals={false} /></>}
            {tooltip}
            <Bar dataKey={y} fill={HUE} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </figure>
  );
}

export default function Dashboard() {
  const money = useMoney();
  const q = useList('/admin/dashboard', undefined, 'Dashboard');
  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Live figures from your database. Sales counts every placed order that is not cancelled, returned or refunded. Revenue counts only the paid ones." />
      {q.view((d) => {
        const c = d.cards;
        const cards = [['Total revenue', money(c.revenue), '/admin/reports'], ["Today's sales", money(c.todaySales), '/admin/orders'], ['Sales this month', money(c.monthSales), '/admin/reports'], ['Total orders', c.totalOrders, '/admin/orders'],
          ['Pending orders', c.pending, '/admin/orders?status=Pending'], ['Delivered orders', c.delivered, '/admin/orders?status=Delivered'], ['Cancelled orders', c.cancelled, '/admin/orders?status=Cancelled'], ['Customers', c.totalCustomers, '/admin/customers'],
          ['Total products', c.totalProducts, '/admin/products'], ['Active products', c.activeProducts, '/admin/products?status=active'], ['Low-stock variants', c.lowStock, '/admin/inventory?filter=low'], ['Out-of-stock variants', c.outOfStock, '/admin/inventory?filter=out']];
        const sales = money;
        return (
          <div className="space-y-4">
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {cards.map(([label, value, to]) => <li key={label}><Link to={to} className="block h-full border border-gray-200 bg-white p-4 hover:border-steel"><p className="text-xs text-muted">{label}</p><p className="mt-1 break-words text-lg font-bold text-navy sm:text-xl">{value}</p></Link></li>)}
            </ul>
            <div className="grid gap-4 xl:grid-cols-2">
              <Panel title="Daily sales (30 days)"><Chart type="line" data={d.daily.map((r) => ({ ...r, day: r.period.slice(5) }))} x="day" y="sales" label="Sales" format={sales} tick={compact} /></Panel>
              <Panel title="Monthly revenue"><Chart data={d.monthly} x="period" y="revenue" label="Revenue" format={sales} tick={compact} /></Panel>
              <Panel title="Sales by category"><Chart horizontal data={d.categories} x="name" y="sales" label="Sales" format={sales} tick={compact} /></Panel>
              <Panel title="Order status"><Chart horizontal data={d.statuses} x="name" y="value" label="Orders" /></Panel>
              <Panel title="Top-selling products"><Chart horizontal data={d.top} x="name" y="units" label="Units sold" /></Panel>
              <Panel title="Customer registrations"><Chart type="line" data={d.growth} x="period" y="count" label="New customers" /></Panel>
              <Panel title="Recent orders">
                <ul className="divide-y text-sm">{d.recentOrders.map((o) => <li key={o._id}><Link to={`/admin/orders/${o._id}`} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{o.orderNumber}</b> <span className="text-muted">{o.customer.firstName} {o.customer.lastName}</span></span><span className="flex items-center gap-2"><Badge>{o.status}</Badge>{money(o.grandTotal)}</span></Link></li>)}</ul>
                {!d.recentOrders.length && <p className="text-sm text-muted">No orders yet</p>}
              </Panel>
              <Panel title="Recent customers">
                <ul className="divide-y text-sm">{d.recentCustomers.map((u) => <li key={u._id}><Link to={`/admin/customers/${u._id}`} className="block py-2"><b>{u.firstName} {u.lastName}</b> <span className="break-all text-muted">{u.email}</span></Link></li>)}</ul>
                {!d.recentCustomers.length && <p className="text-sm text-muted">No customers yet</p>}
              </Panel>
              <Panel title="Low-stock alerts" action={<Link className="text-xs underline" to="/admin/inventory?filter=low">Manage</Link>}>
                <ul className="divide-y text-sm">{d.lowStock.map((v) => <li key={v.variantId} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{v.name} · {v.colour} · {v.size}</span><b className="text-amber-800">{v.available} left</b></li>)}</ul>
                {!d.lowStock.length && <p className="text-sm text-muted">Nothing is running low</p>}
              </Panel>
              <Panel title="Recent activity" action={<Link className="text-xs underline" to="/admin/audit-log">All</Link>}>
                <ul className="divide-y text-sm">{d.activity.map((a) => <li key={a._id} className="py-2 [overflow-wrap:anywhere]"><b>{a.adminName}</b> {a.action} {a.entity}<span className="block text-xs text-muted">{dateTime(a.createdAt)}</span></li>)}</ul>
                {!d.activity.length && <p className="text-sm text-muted">No admin activity yet</p>}
              </Panel>
            </div>
            <Panel title="Best sellers">
              <ol className="list-decimal pl-5 text-sm">{d.top.map((p) => <li key={p._id} className="py-1">{p.name} — {p.units} sold, {money(p.sales)}</li>)}</ol>
              {!d.top.length && <p className="text-sm text-muted">No sales yet</p>}
            </Panel>
          </div>
        );
      })}
    </div>
  );
}
