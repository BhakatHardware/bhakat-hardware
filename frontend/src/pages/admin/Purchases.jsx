import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Plus, Search, Truck, Printer, Trash2, IndianRupee,
  X, Eye, Pencil, Building2, Phone, FileText, PackageCheck
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import DateRangeFilter from '../../components/common/DateRangeFilter';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function Purchases() {
  const navigate = useNavigate();
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');

  // Modals
  const [viewPurchase, setViewPurchase] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [printPurchase, setPrintPurchase] = useState(null);

  const fetchPurchases = async () => {
    setLoading(true);
    try {
      const params = { limit: 150 };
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
    const t = setTimeout(fetchPurchases, 180);
    return () => clearTimeout(t);
  }, [search, startDate, endDate, paymentStatus]);

  const handlePayDue = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      const res = await axios.put(`/api/purchases/${payModal._id}`, {
        addPayment: Number(payAmount),
      });
      toast.success('Supplier payment recorded!');
      if (viewPurchase && viewPurchase._id === payModal._id && res.data?.purchase) {
        setViewPurchase(res.data.purchase);
      }
      setPayModal(null);
      setPayAmount('');
      fetchPurchases();
    } catch {
      toast.error('Failed to update payment.');
    }
  };

  const handleDelete = async (p, e) => {
    e?.stopPropagation();
    const revert = window.confirm(
      `Delete purchase ${p.purchaseNumber}?\n\nClick OK to delete this record (stock in inventory will be subtracted back).`
    );
    if (!revert) return;
    try {
      await axios.delete(`/api/purchases/${p._id}?revertStock=true`);
      toast.success('Purchase deleted & stock adjusted.');
      if (viewPurchase?._id === p._id) setViewPurchase(null);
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
  const totalItemsQty = purchases.reduce(
    (s, p) => s + (p.items || []).reduce((q, it) => q + Number(it.quantity || 0), 0),
    0
  );

  return (
    <div className="w-full max-w-7xl mx-auto">
      {/* Hero Header */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 18,
          background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
          borderLeft: '5px solid #2563eb',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#1d4ed8', background: '#dbeafe', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <Truck size={12} /> Stock In · Supplier Register
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold" style={{ margin: 0 }}>
            Purchase List
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {total} purchase bills recorded · View per-item stock received, freight costs &amp; supplier dues
          </p>
        </div>

        <Link to="/admin/purchases/new" className="btn-primary" style={{ padding: '10px 18px', fontSize: '0.85rem' }}>
          <Plus size={16} /> Record Purchase
        </Link>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="glass-card" style={{ padding: '14px 16px', borderLeft: '4px solid #2563eb' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>TOTAL PURCHASED</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', marginTop: 3 }}>{fmt(totalSpent)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>{purchases.length} bills in range</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px', borderLeft: totalDue > 0 ? '4px solid #ef4444' : undefined }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>SUPPLIER BALANCE DUE</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: totalDue > 0 ? '#dc2626' : '#15803d', marginTop: 3 }}>{fmt(totalDue)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Unpaid to wholesalers</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>UNITS STOCKED IN</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#4d7c0f', marginTop: 3 }}>
            {Number(totalItemsQty.toFixed(2)).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Across listed bills</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px', background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>PURCHASE BILLS</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#60a5fa', marginTop: 3 }}>{purchases.length}</div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Total catalog records: {total}</div>
        </div>
      </div>

      {/* Filters & Date Frame */}
      <div className="glass-card" style={{ padding: 14, marginBottom: 16 }}>
        <div className="flex flex-col md:flex-row gap-3 mb-3">
          <div className="relative flex-1">
            <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#2563eb' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 38, paddingRight: search ? 34 : 12, background: 'var(--color-surface)' }}
              placeholder="Search supplier name, PUR#, supplier challan, or product..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ash)' }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0 items-center">
            {[
              { value: '', label: 'All Bills' },
              { value: 'Paid', label: 'Paid' },
              { value: 'Partial', label: 'Partial' },
              { value: 'Pending', label: 'Pending Due' },
            ].map((st) => {
              const active = paymentStatus === st.value;
              return (
                <button
                  key={st.value || 'all'}
                  type="button"
                  onClick={() => setPaymentStatus(st.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    border: active ? '1px solid #2563eb' : '1px solid var(--color-border)',
                    background: active ? '#2563eb' : 'var(--color-surface)',
                    color: active ? '#ffffff' : 'var(--color-dark-muted)',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <DateRangeFilter
            startDate={startDate}
            endDate={endDate}
            onChange={({ startDate: s, endDate: e }) => {
              setStartDate(s);
              setEndDate(e);
            }}
          />
        </div>
      </div>

      {/* MOBILE VIEW: Purchase Cards */}
      <div className="block md:hidden space-y-3">
        {loading && Array(4).fill(0).map((_, i) => <div key={i} className="skeleton" style={{ height: 150, borderRadius: 14 }} />)}

        {!loading && purchases.length === 0 && (
          <div className="glass-card p-8 text-center" style={{ color: 'var(--color-ash)' }}>
            <Truck size={38} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
            No purchases found for this filter.
          </div>
        )}

        {!loading && purchases.map((p) => (
          <div
            key={p._id}
            className="glass-card p-4"
            onClick={() => setViewPurchase(p)}
            style={{
              cursor: 'pointer',
              borderLeft: p.amountDue > 0 ? '4px solid #ef4444' : '4px solid #2563eb',
            }}
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 800, color: '#2563eb' }}>
                  {p.purchaseNumber}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--color-dark)' }}>
                  {p.supplierName || 'Walk-in Supplier'}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                  {new Date(p.purchaseDate || p.createdAt).toLocaleDateString('en-IN')} · {p.items?.length || 0} item(s) · {p.paymentMode}
                </div>
              </div>
              <div className="text-right">
                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#2563eb' }}>{fmt(p.totalAmount)}</div>
                {statusBadge(p.paymentStatus)}
              </div>
            </div>

            {p.amountDue > 0 && (
              <div className="mb-3">
                <span className="badge badge-red" style={{ fontSize: '0.68rem' }}>
                  Due to Supplier: {fmt(p.amountDue)}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => setViewPurchase(p)} className="btn-outline flex-1 justify-center" style={{ padding: '7px 8px', fontSize: '0.74rem', gap: 4 }}>
                <Eye size={13} /> View
              </button>
              <button
                type="button"
                onClick={() => navigate(`/admin/purchases/edit/${p._id}`)}
                className="btn-outline flex-1 justify-center"
                style={{ padding: '7px 8px', fontSize: '0.74rem', gap: 4, borderColor: '#2563eb55', color: '#1d4ed8' }}
              >
                <Pencil size={12} /> Edit
              </button>
              {p.amountDue > 0 && (
                <button
                  type="button"
                  onClick={() => { setPayModal(p); setPayAmount(String(p.amountDue)); }}
                  className="btn-primary flex-1 justify-center"
                  style={{ padding: '7px 8px', fontSize: '0.74rem', gap: 4, background: '#2563eb', color: '#ffffff' }}
                >
                  <IndianRupee size={13} /> Pay
                </button>
              )}
              <button type="button" onClick={() => setPrintPurchase(p)} className="btn-primary justify-center" style={{ padding: '7px 10px', fontSize: '0.74rem', gap: 4 }}>
                <Printer size={13} />
              </button>
              <button type="button" onClick={(e) => handleDelete(p, e)} className="btn-ghost" style={{ padding: '7px 8px', color: '#ef4444' }}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* DESKTOP VIEW: Clean Purchase Table */}
      <motion.div className="glass-card hidden md:block" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Purchase #</th>
                <th>Supplier</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total Cost</th>
                <th>Balance Due</th>
                <th>Payment</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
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
                    No purchases found.{' '}
                    <Link to="/admin/purchases/new" style={{ color: '#2563eb', fontWeight: 700 }}>
                      Record your first purchase.
                    </Link>
                  </td>
                </tr>
              )}
              {!loading && purchases.map((p) => (
                <tr key={p._id} style={{ cursor: 'pointer' }} onClick={() => setViewPurchase(p)}>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.82rem', color: '#2563eb', fontWeight: 700 }}>
                      {p.purchaseNumber}
                    </span>
                    {p.supplierInvoiceNo && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>Bill: {p.supplierInvoiceNo}</div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--color-dark)' }}>
                      {p.supplierName || 'Walk-in Supplier'}
                    </div>
                    {p.supplierPhone && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>{p.supplierPhone}</div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)', whiteSpace: 'nowrap' }}>
                    {new Date(p.purchaseDate || p.createdAt).toLocaleDateString('en-IN')}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-dark-muted)' }}>
                    {p.items?.length || 0} item{(p.items?.length || 0) === 1 ? '' : 's'}
                  </td>
                  <td>
                    <div style={{ fontWeight: 800, color: '#2563eb' }}>{fmt(p.totalAmount)}</div>
                    {p.shippingCost > 0 && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)' }}>Freight: +{fmt(p.shippingCost)}</div>
                    )}
                  </td>
                  <td style={{ fontWeight: 800, color: p.amountDue > 0 ? '#dc2626' : 'var(--color-ash)' }}>
                    {p.amountDue > 0 ? fmt(p.amountDue) : '—'}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{p.paymentMode}</td>
                  <td>{statusBadge(p.paymentStatus)}</td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setViewPurchase(p)}
                        className="btn-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                        title="View Purchased Items & Details"
                      >
                        <Eye size={13} /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/purchases/edit/${p._id}`)}
                        className="btn-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4, borderColor: '#2563eb55', color: '#1d4ed8' }}
                        title="Edit Purchase & Items"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      {p.amountDue > 0 && (
                        <button
                          type="button"
                          onClick={() => { setPayModal(p); setPayAmount(String(p.amountDue)); }}
                          className="btn-primary"
                          style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 3, background: '#2563eb', color: '#ffffff' }}
                          title="Pay supplier due"
                        >
                          <IndianRupee size={12} /> Pay
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintPurchase(p)}
                        className="btn-primary"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                        title="Print Purchase Voucher"
                      >
                        <Printer size={13} /> Print
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDelete(p, e)}
                        className="btn-ghost"
                        style={{ padding: 6, color: '#ef4444' }}
                        title="Delete purchase"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* FULL "VIEW PURCHASE" MODAL (Per-item breakdown matching SalesHistory) */}
      <AnimatePresence>
        {viewPurchase && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 800, maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
            >
              {/* Modal Top Bar */}
              <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--color-border)', background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '1.05rem', fontWeight: 800, color: '#2563eb' }}>
                      {viewPurchase.purchaseNumber}
                    </span>
                    {statusBadge(viewPurchase.paymentStatus)}
                    <span className="badge badge-gray" style={{ gap: 4, fontSize: '0.66rem' }}>
                      <PackageCheck size={11} /> Added to Inventory
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', marginTop: 3 }}>
                    {new Date(viewPurchase.purchaseDate || viewPurchase.createdAt).toLocaleString('en-IN', {
                      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                    })}
                  </div>
                </div>

                <button type="button" onClick={() => setViewPurchase(null)} className="btn-ghost" style={{ padding: 7 }}>
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Supplier & Payment Info Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>Supplier / Wholesaler</div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <Building2 size={14} color="#2563eb" /> {viewPurchase.supplierName || 'Walk-in Supplier'}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
                      {viewPurchase.supplierPhone && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Phone size={12} /> {viewPurchase.supplierPhone}
                        </span>
                      )}
                      {viewPurchase.supplierInvoiceNo && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <FileText size={12} /> Bill#: {viewPurchase.supplierInvoiceNo}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>Payment &amp; Cost</div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', marginTop: 3 }}>
                      {viewPurchase.paymentMode} · Paid {fmt(viewPurchase.amountPaid)}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', marginTop: 2 }}>
                      Total Purchase Cost: <b style={{ color: '#2563eb' }}>{fmt(viewPurchase.totalAmount)}</b>
                    </div>
                  </div>
                </div>

                {/* Highlighted Balance Due Alert */}
                {Number(viewPurchase.amountDue) > 0 && (
                  <div style={{ padding: '12px 16px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ color: '#b91c1c', fontWeight: 800, fontSize: '0.88rem' }}>
                      Balance Due to Supplier: {fmt(viewPurchase.amountDue)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPayModal(viewPurchase);
                        setPayAmount(String(viewPurchase.amountDue));
                      }}
                      className="btn-primary"
                      style={{ padding: '6px 14px', fontSize: '0.78rem', background: '#2563eb', color: '#ffffff' }}
                    >
                      Pay Balance Now
                    </button>
                  </div>
                )}

                {/* Purchased Items Table */}
                <div style={{ border: '1px solid var(--color-border)', borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', background: 'var(--color-surface)', borderBottom: '1px solid var(--color-border)', fontWeight: 700, fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#1d4ed8' }}>
                    Purchased Items Added to Inventory ({viewPurchase.items?.length || 0})
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Product Name</th>
                          <th>Qty Bought</th>
                          <th>Cost Price / Unit</th>
                          <th>New Selling Rate</th>
                          <th>Line Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(viewPurchase.items || []).map((item, idx) => (
                          <tr key={item._id || idx}>
                            <td style={{ fontSize: '0.78rem', color: 'var(--color-ash)' }}>{idx + 1}</td>
                            <td>
                              <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-dark)' }}>{item.productName}</div>
                              {item.dimensionNote && (
                                <div style={{ fontSize: '0.7rem', color: '#047857', fontWeight: 600 }}>{item.dimensionNote}</div>
                              )}
                              {item.productSku && (
                                <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: 'var(--color-ash)' }}>{item.productSku}</div>
                              )}
                            </td>
                            <td style={{ fontWeight: 700 }}>
                              {item.quantity} {item.unit || 'pcs'}
                            </td>
                            <td>{fmt(item.purchasePrice)}</td>
                            <td style={{ color: '#4d7c0f', fontWeight: 600 }}>
                              {item.sellingPrice !== undefined && item.sellingPrice !== null ? fmt(item.sellingPrice) : '—'}
                            </td>
                            <td style={{ fontWeight: 800, color: '#2563eb' }}>{fmt(item.totalCost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Totals & Note Summary */}
                <div style={{ padding: 14, borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, fontSize: '0.82rem' }}>
                  <div className="space-y-1">
                    <div className="flex justify-between"><span>Items Subtotal:</span><b>{fmt(viewPurchase.subtotal)}</b></div>
                    {Number(viewPurchase.shippingCost) > 0 && (
                      <div className="flex justify-between" style={{ color: '#1d4ed8' }}><span>Freight / Transport:</span><b>+{fmt(viewPurchase.shippingCost)}</b></div>
                    )}
                    <div className="flex justify-between" style={{ fontSize: '0.95rem', paddingTop: 4, borderTop: '1px solid var(--color-border)' }}>
                      <b>Total Purchase Cost:</b><b style={{ color: '#2563eb' }}>{fmt(viewPurchase.totalAmount)}</b>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between"><span>Amount Paid:</span><b style={{ color: '#15803d' }}>{fmt(viewPurchase.amountPaid)}</b></div>
                    <div className="flex justify-between">
                      <span>Balance Due:</span>
                      <b style={{ color: viewPurchase.amountDue > 0 ? '#dc2626' : 'var(--color-ash)' }}>{fmt(viewPurchase.amountDue)}</b>
                    </div>
                    {viewPurchase.note && <div style={{ paddingTop: 4 }}><b>Note:</b> {viewPurchase.note}</div>}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div style={{ padding: '14px 22px', borderTop: '1px solid var(--color-border)', background: '#ffffff', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  onClick={(e) => handleDelete(viewPurchase, e)}
                  className="btn-ghost"
                  style={{ color: '#ef4444', gap: 6, fontSize: '0.84rem' }}
                >
                  <Trash2 size={15} /> Delete Purchase
                </button>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = viewPurchase._id;
                      setViewPurchase(null);
                      navigate(`/admin/purchases/edit/${targetId}`);
                    }}
                    className="btn-outline"
                    style={{ gap: 6, fontSize: '0.84rem', padding: '9px 16px', borderColor: '#2563eb66', color: '#1d4ed8' }}
                  >
                    <Pencil size={14} /> Edit Purchase
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintPurchase(viewPurchase)}
                    className="btn-primary"
                    style={{ gap: 6, fontSize: '0.84rem', padding: '9px 18px' }}
                  >
                    <Printer size={15} /> Print Voucher (80mm)
                  </button>
                  <button type="button" onClick={() => setViewPurchase(null)} className="btn-ghost">
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Confirm Payment</button>
                <button type="button" className="btn-ghost" onClick={() => setPayModal(null)}>Cancel</button>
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
