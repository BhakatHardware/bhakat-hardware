import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, Search, Truck, Printer, Trash2, IndianRupee, X } from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function Purchases() {
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [expanded, setExpanded] = useState(null);

  // Payment update modal for partial/pending supplier bills
  const [payModal, setPayModal] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [printPurchase, setPrintPurchase] = useState(null);

  const fetchPurchases = async () => {
    setLoading(true);
    try {
      const params = { limit: 100 };
      if (search) params.search = search;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (paymentStatus) params.paymentStatus = paymentStatus;
      const res = await axios.get('/api/purchases', { params });
      setPurchases(res.data.purchases || []);
      setTotal(res.data.total || 0);
    } catch {
      toast.error('Failed to load purchase list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchPurchases, 200);
    return () => clearTimeout(t);
  }, [search, startDate, endDate, paymentStatus]);

  const handlePayDue = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      await axios.put(`/api/purchases/${payModal._id}`, {
        addPayment: Number(payAmount),
      });
      toast.success('Supplier payment recorded!');
      setPayModal(null);
      setPayAmount('');
      fetchPurchases();
    } catch {
      toast.error('Failed to update payment.');
    }
  };

  const handleDelete = async (p, e) => {
    e.stopPropagation();
    const revert = window.confirm(
      `Delete purchase ${p.purchaseNumber}?\n\nClick OK to delete this record (stock in inventory will be subtracted back).`
    );
    if (!revert) return;
    try {
      await axios.delete(`/api/purchases/${p._id}?revertStock=true`);
      toast.success('Purchase deleted & stock adjusted.');
      fetchPurchases();
    } catch {
      toast.error('Failed to delete purchase.');
    }
  };

  const statusBadge = (s) => {
    if (s === 'Paid') return <span className="badge badge-green">{s}</span>;
    if (s === 'Partial') return <span className="badge badge-gold">{s}</span>;
    return <span className="badge badge-red">{s}</span>;
  };

  const totalSpent = purchases.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
  const totalDue = purchases.reduce((s, p) => s + Number(p.amountDue || 0), 0);

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#2563eb', background: '#eff6ff', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
            <Truck size={13} /> Stock In • Supplier Purchases
          </div>
          <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 4 }}>Purchase List</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>
            {total} purchase bills recorded — separate from Inventory & Sales
          </p>
        </div>
        <Link to="/admin/purchases/new" className="btn-primary">
          <Plus size={16} /> Record Purchase
        </Link>
      </div>

      {/* Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Total Purchased', value: fmt(totalSpent), color: '#2563eb' },
          { label: 'Supplier Balance Due', value: fmt(totalDue), color: totalDue > 0 ? '#ef4444' : '#22c55e' },
          { label: 'Purchase Bills', value: purchases.length, color: 'var(--color-lime-dark)' },
        ].map((s) => (
          <div key={s.label} className="glass-card" style={{ padding: '16px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 220px', position: 'relative' }}>
          <label className="input-label">Search Supplier / Bill / Item</label>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 38 }}
              placeholder="Search supplier, PUR#, bill#..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="input-label">From Date</label>
          <input className="input-field" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={{ width: 'auto' }} />
        </div>
        <div>
          <label className="input-label">To Date</label>
          <input className="input-field" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={{ width: 'auto' }} />
        </div>
        <div>
          <label className="input-label">Payment Status</label>
          <select className="input-field" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} style={{ width: 'auto' }}>
            <option value="">All</option>
            {['Paid', 'Partial', 'Pending'].map((s) => (
              <option key={s} value={s} style={{ background: '#ffffff' }}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <motion.div className="glass-card" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Purchase #</th>
                <th>Supplier</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total Cost</th>
                <th>Due</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(9).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 14, width: '80%' }} /></td>)}</tr>
              ))}
              {!loading && purchases.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 60, color: 'var(--color-ash)' }}>
                    <Truck size={40} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No purchases recorded yet.{' '}
                    <Link to="/admin/purchases/new" style={{ color: 'var(--color-lime-dark)', fontWeight: 600 }}>
                      Record your first purchase.
                    </Link>
                  </td>
                </tr>
              )}
              {!loading && purchases.map((p) => (
                <>
                  <tr key={p._id} style={{ cursor: 'pointer' }} onClick={() => setExpanded(expanded === p._id ? null : p._id)}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: '#2563eb', fontWeight: 700 }}>
                        {p.purchaseNumber}
                      </span>
                      {p.supplierInvoiceNo && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>Bill: {p.supplierInvoiceNo}</div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      {p.supplierName || 'Walk-in Supplier'}
                      {p.supplierPhone && <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 400 }}>{p.supplierPhone}</div>}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>
                      {new Date(p.purchaseDate || p.createdAt).toLocaleDateString('en-IN')}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{p.items?.length || 0} items</td>
                    <td style={{ fontWeight: 700, color: '#2563eb' }}>{fmt(p.totalAmount)}</td>
                    <td style={{ fontWeight: 700, color: p.amountDue > 0 ? '#ef4444' : 'var(--color-ash)' }}>
                      {p.amountDue > 0 ? fmt(p.amountDue) : '—'}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{p.paymentMode}</td>
                    <td>{statusBadge(p.paymentStatus)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {p.amountDue > 0 && (
                          <button
                            onClick={() => { setPayModal(p); setPayAmount(String(p.amountDue)); }}
                            className="btn-outline"
                            style={{ padding: '4px 8px', fontSize: '0.72rem', gap: 4 }}
                            title="Pay supplier due"
                          >
                            <IndianRupee size={12} /> Pay
                          </button>
                        )}
                        <button
                          onClick={() => setPrintPurchase(p)}
                          className="btn-ghost"
                          style={{ padding: 6 }}
                          title="Print Purchase Voucher"
                        >
                          <Printer size={15} />
                        </button>
                        <button
                          onClick={(e) => handleDelete(p, e)}
                          className="btn-ghost"
                          style={{ padding: 6, color: '#ef4444' }}
                          title="Delete purchase"
                        >
                          <Trash2 size={14} />
                        </button>
                        <span style={{ color: 'var(--color-ash)', fontSize: '0.75rem', marginLeft: 2 }}>
                          {expanded === p._id ? '▲' : '▼'}
                        </span>
                      </div>
                    </td>
                  </tr>

                  {expanded === p._id && (
                    <tr key={`${p._id}-detail`}>
                      <td colSpan={9} style={{ padding: '0 16px 16px' }}>
                        <div style={{ background: 'rgba(37,99,235,0.04)', border: '1px solid rgba(37,99,235,0.12)', borderRadius: 10, padding: 16 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#2563eb', marginBottom: 12 }}>
                            PURCHASED ITEMS (ADDED TO INVENTORY)
                          </div>
                          {p.items?.map((item, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid rgba(0,0,0,0.04)', fontSize: '0.8rem', gap: 12, flexWrap: 'wrap' }}>
                              <span style={{ color: 'var(--color-dark)', fontWeight: 600, flex: '1 1 200px' }}>
                                {item.productName} {item.productSku ? `(${item.productSku})` : ''}
                              </span>
                              <span style={{ color: 'var(--color-ash)' }}>
                                {item.quantity} {item.unit || 'pcs'} × {fmt(item.purchasePrice)}
                              </span>
                              <span style={{ color: '#2563eb', fontWeight: 700 }}>{fmt(item.totalCost)}</span>
                            </div>
                          ))}
                          {p.shippingCost > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8, fontSize: '0.8rem', color: 'var(--color-ash)' }}>
                              Freight / Shipping: +{fmt(p.shippingCost)}
                            </div>
                          )}
                          {p.discount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4, fontSize: '0.8rem', color: '#16a34a' }}>
                              Discount: -{fmt(p.discount)}
                            </div>
                          )}
                          {p.note && <div style={{ marginTop: 8, fontSize: '0.8rem', color: 'var(--color-ash)' }}>Note: {p.note}</div>}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Pay Supplier Due Modal */}
      {payModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 400, padding: 26 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Pay Supplier Balance</h2>
              <button onClick={() => setPayModal(null)} className="btn-ghost" style={{ padding: 6 }}><X size={16} /></button>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-ash)', marginBottom: 18 }}>
              Supplier: <strong>{payModal.supplierName}</strong> ({payModal.purchaseNumber}). Remaining due: <strong style={{ color: '#ef4444' }}>{fmt(payModal.amountDue)}</strong>
            </p>
            <form onSubmit={handlePayDue}>
              <div style={{ marginBottom: 18 }}>
                <label className="input-label">Amount Paying Now (₹) *</label>
                <input
                  className="input-field"
                  type="number"
                  min="1"
                  max={payModal.amountDue}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Confirm Payment</button>
                <button type="button" className="btn-ghost" onClick={() => setPayModal(null)} style={{ flex: 1 }}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Purchase Voucher Modal */}
      <ThermalPrintModal
        isOpen={!!printPurchase}
        onClose={() => setPrintPurchase(null)}
        type="purchase"
        data={printPurchase}
      />
    </div>
  );
}
