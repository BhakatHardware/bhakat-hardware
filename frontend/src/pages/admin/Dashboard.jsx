import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import {
  Package, TrendingUp, IndianRupee, AlertTriangle,
  ShoppingCart, BarChart3, ArrowRight, AlertCircle, X, PlusCircle, Check
} from 'lucide-react';
import { PRODUCT_UNITS } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];

const StatCard = ({ icon: Icon, label, value, sub, color, delay }) => (
  <motion.div className="glass-card stat-card"
    initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.4 }}
    whileHover={{ y: -4, transition: { duration: 0.2 } }}
    style={{ color }}
  >
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
      <div style={{ width: 44, height: 44, borderRadius: 10, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={22} style={{ color }} />
      </div>
    </div>
    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--color-dark)', lineHeight: 1 }}>{value}</div>
    <div style={{ color: 'var(--color-ash)', fontSize: '0.8rem', marginTop: 6 }}>{label}</div>
    {sub && <div style={{ color, fontSize: '0.75rem', marginTop: 4, fontWeight: 600 }}>{sub}</div>}
  </motion.div>
);

const MiniChart = ({ data }) => {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data.map(d => d.revenue), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 60 }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <div style={{ width: '100%', borderRadius: 4, background: 'linear-gradient(to top, var(--color-lime-dark), var(--color-lime-light))', height: `${(d.revenue / max) * 52}px`, minHeight: 4, opacity: i === data.length - 1 ? 1 : 0.5 }} />
          <span style={{ fontSize: '0.6rem', color: 'var(--color-ash)' }}>{d.date?.slice(-2)}</span>
        </div>
      ))}
    </div>
  );
};

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recordModal, setRecordModal] = useState(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordForm, setRecordForm] = useState({
    name: '',
    category: 'General Hardware',
    unit: 'pcs',
    size: '',
    location: '',
    purchasePrice: '',
    sellingPrice: '',
    totalStock: '',
  });

  const loadDashboard = () => {
    axios.get('/api/dashboard').then(r => setData(r.data)).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const openRecordModal = (item) => {
    setRecordModal(item);
    setRecordForm({
      name: item.productName || '',
      category: 'General Hardware',
      unit: item.unit || 'pcs',
      size: '',
      location: '',
      purchasePrice: '',
      sellingPrice: item.sellingPrice !== undefined ? String(item.sellingPrice) : '',
      totalStock: '',
    });
  };

  const handleRecordToInventory = async (e) => {
    e.preventDefault();
    if (!recordModal) return;
    setSavingRecord(true);
    try {
      await axios.post(`/api/sales/${recordModal.saleId}/resolve-unlisted/${recordModal.itemId}`, {
        name: recordForm.name,
        category: recordForm.category,
        unit: recordForm.unit,
        size: recordForm.size,
        location: recordForm.location,
        purchasePrice: recordForm.purchasePrice,
        sellingPrice: recordForm.sellingPrice,
        totalStock: recordForm.totalStock,
      });
      toast.success(`"${recordForm.name}" recorded in Inventory!`);
      setRecordModal(null);
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record item.');
    } finally {
      setSavingRecord(false);
    }
  };

  const handleDismissUnlisted = async (item) => {
    try {
      await axios.post(`/api/sales/${item.saleId}/resolve-unlisted/${item.itemId}`, {
        dismissOnly: true,
      });
      toast.success('Alert cleared.');
      loadDashboard();
    } catch {
      toast.error('Failed to clear alert.');
    }
  };

  if (loading) return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20 }}>
      {Array(8).fill(0).map((_, i) => <div key={i} className="skeleton" style={{ height: 130, borderRadius: 16 }} />)}
    </div>
  );

  const inv = data?.inventory || {};
  const sales = data?.sales || {};
  const unlistedSoldItems = data?.unlistedSoldItems || [];

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 4 }}>Dashboard</h1>
        <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>Welcome back. Here's what's happening today.</p>
      </div>

      {/* Exclamation Alert: Items Sold Not in Inventory */}
      {unlistedSoldItems.length > 0 && (
        <motion.div
          className="glass-card"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            padding: 20,
            marginBottom: 24,
            background: '#fffbeb',
            border: '1.5px solid #f59e0b',
            borderRadius: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: '#f59e0b',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 900,
                fontSize: '1.2rem',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(245, 158, 11, 0.35)',
              }}
              title="Action Required"
            >
              !
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertCircle size={16} /> Item Sold Not in Inventory — Record the Item ({unlistedSoldItems.length})
              </div>
              <div style={{ fontSize: '0.8rem', color: '#b45309' }}>
                These items were sold directly on a bill before being added to your Inventory. Record them below.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {unlistedSoldItems.map((item) => (
              <div
                key={`${item.saleId}-${item.itemId}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  background: '#ffffff',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  borderRadius: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-dark)' }}>
                    {item.productName}{' '}
                    <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--color-ash)' }}>
                      ({item.quantity} {item.unit} × {fmt(item.sellingPrice)})
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                    Bill: <span style={{ fontFamily: 'monospace', color: '#92400e' }}>{item.invoiceNumber}</span> · Customer: {item.customerName} · {new Date(item.saleDate).toLocaleDateString('en-IN')}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => openRecordModal(item)}
                    className="btn-primary"
                    style={{ padding: '7px 14px', fontSize: '0.8rem', gap: 6 }}
                  >
                    <PlusCircle size={14} /> Record Item
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissUnlisted(item)}
                    className="btn-ghost"
                    style={{ padding: '7px 10px', fontSize: '0.75rem', gap: 4 }}
                    title="Mark already recorded"
                  >
                    <Check size={13} /> Done
                  </button>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Top Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 16, marginBottom: 24 }}>
        <StatCard icon={Package} label="Total SKUs" value={inv.totalSKUs || 0} sub="Active products" color="#C9A84C" delay={0} />
        <StatCard icon={TrendingUp} label="Total Stock" value={`${(inv.totalStock || 0).toLocaleString()}`} sub="Units available" color="#60a5fa" delay={0.05} />
        <StatCard icon={IndianRupee} label="Today Revenue" value={fmt(sales.today?.revenue)} sub={`${sales.today?.count || 0} transactions`} color="#4ade80" delay={0.1} />
        <StatCard icon={BarChart3} label="Today Profit" value={fmt(sales.today?.profit)} sub="Net today" color="#a78bfa" delay={0.15} />
        <StatCard icon={IndianRupee} label="This Month" value={fmt(sales.month?.revenue)} sub={`${sales.month?.count || 0} sales`} color="#fb923c" delay={0.2} />
        <StatCard icon={TrendingUp} label="Month Profit" value={fmt(sales.month?.profit)} sub="Net this month" color="#34d399" delay={0.25} />
        <StatCard icon={AlertTriangle} label="Low Stock" value={inv.lowStockItems || 0} sub="Items ≤ 5 units" color="#f87171" delay={0.3} />
        <StatCard
          icon={Package}
          label="Out of Stock"
          value={inv.outOfStock || 0}
          sub={inv.negativeStockItems > 0 ? `${inv.negativeStockItems} in negative stock` : 'Needs restocking'}
          color="#f59e0b"
          delay={0.35}
        />
      </div>

      {/* Charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, marginBottom: 24 }}>
        {/* 7-Day Chart */}
        <motion.div className="glass-card" style={{ padding: 24 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>7-Day Revenue</div>
              <div style={{ color: 'var(--color-ash)', fontSize: '0.8rem' }}>Last 7 days</div>
            </div>
            <div className="text-gold-gradient font-display" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
              {fmt(data?.last7Days?.reduce((s, d) => s + d.revenue, 0))}
            </div>
          </div>
          <MiniChart data={data?.last7Days} />
        </motion.div>

        {/* Inventory Value */}
        <motion.div className="glass-card" style={{ padding: 24 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 20 }}>Inventory Valuation</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'Cost Value', value: fmt(inv.inventoryValue), color: '#f87171' },
              { label: 'Retail Value', value: fmt(inv.inventoryRetailValue), color: '#4ade80' },
              { label: 'Potential Profit', value: fmt((inv.inventoryRetailValue || 0) - (inv.inventoryValue || 0)), color: '#C9A84C' },
              { label: 'Pending Dues', value: fmt(data?.pendingDues), color: '#fb923c' },
            ].map(item => (
              <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{item.label}</span>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', color: item.color }}>{item.value}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Bottom row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
        {/* Category Breakdown */}
        <motion.div className="glass-card" style={{ padding: 24 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 20 }}>Category Breakdown</div>
          {(data?.categoryBreakdown || []).map((cat, i) => (
            <div key={i} style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: '0.8rem' }}>
                <span style={{ color: 'var(--color-ash)' }}>{cat._id}</span>
                <span style={{ color: 'var(--color-dark)', fontWeight: 600 }}>{cat.count} SKUs · {cat.totalStock} units</span>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: 'rgba(0,0,0,0.06)', overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 2, background: 'linear-gradient(90deg, var(--color-lime-dark), var(--color-lime))', width: `${(cat.count / Math.max(...(data?.categoryBreakdown || []).map(c => c.count), 1)) * 100}%` }} />
              </div>
            </div>
          ))}
        </motion.div>

        {/* Top Products */}
        <motion.div className="glass-card" style={{ padding: 24 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Top Selling Products</div>
          </div>
          {(data?.topProducts || []).length === 0 && <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>No sales yet.</p>}
          {(data?.topProducts || []).map((p, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(101,163,13,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-lime-dark)' }}>{i + 1}</div>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-dark)' }}>{p._id}</span>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-lime-dark)' }}>{p.totalQty} units</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>{fmt(p.totalRevenue)}</div>
              </div>
            </div>
          ))}
        </motion.div>
      </div>

      {/* Quick Actions */}
      <motion.div style={{ marginTop: 20, display: 'flex', gap: 12, flexWrap: 'wrap' }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
        <Link to="/admin/inventory/add" className="btn-primary" style={{ gap: 8 }}>
          <Package size={16} /> Add Product
        </Link>
        <Link to="/admin/sales/new" className="btn-outline" style={{ gap: 8 }}>
          <ShoppingCart size={16} /> Record Sale
        </Link>
        <Link to="/admin/inventory" className="btn-ghost" style={{ gap: 8 }}>
          View Inventory <ArrowRight size={14} />
        </Link>
      </motion.div>

      {/* Modal to Record Unlisted Sold Item into Inventory */}
      {recordModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 480, padding: 26 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Record Sold Item to Inventory</h2>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 2 }}>
                  From Bill {recordModal.invoiceNumber} ({recordModal.quantity} {recordModal.unit} sold)
                </div>
              </div>
              <button onClick={() => setRecordModal(null)} className="btn-ghost" style={{ padding: 6 }}><X size={16} /></button>
            </div>

            <form onSubmit={handleRecordToInventory}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ gridColumn: '1/-1' }}>
                  <label className="input-label">Product Name *</label>
                  <input
                    className="input-field"
                    value={recordForm.name}
                    onChange={(e) => setRecordForm({ ...recordForm, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="input-label">Category</label>
                  <select
                    className="input-field"
                    value={recordForm.category}
                    onChange={(e) => setRecordForm({ ...recordForm, category: e.target.value })}
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="input-label">Unit *</label>
                  <select
                    className="input-field"
                    value={recordForm.unit}
                    onChange={(e) => setRecordForm({ ...recordForm, unit: e.target.value })}
                  >
                    {PRODUCT_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="input-label">Purchase Price (₹)</label>
                  <input
                    className="input-field"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={recordForm.purchasePrice}
                    onChange={(e) => setRecordForm({ ...recordForm, purchasePrice: e.target.value })}
                  />
                </div>
                <div>
                  <label className="input-label">Selling Price (₹)</label>
                  <input
                    className="input-field"
                    type="number"
                    min="0"
                    step="0.01"
                    value={recordForm.sellingPrice}
                    onChange={(e) => setRecordForm({ ...recordForm, sellingPrice: e.target.value })}
                  />
                </div>
                <div>
                  <label className="input-label">Remaining Stock in Shop (Optional)</label>
                  <input
                    className="input-field"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={recordForm.totalStock}
                    onChange={(e) => setRecordForm({ ...recordForm, totalStock: e.target.value })}
                  />
                </div>
                <div>
                  <label className="input-label">Location (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="e.g., Rack A-2, Godown"
                    value={recordForm.location}
                    onChange={(e) => setRecordForm({ ...recordForm, location: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <button type="submit" disabled={savingRecord} className="btn-primary" style={{ flex: 1 }}>
                  {savingRecord ? 'Saving...' : 'Save to Inventory & Clear Alert'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setRecordModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
