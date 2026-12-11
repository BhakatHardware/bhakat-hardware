import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Receipt, Printer, Plus, ShoppingCart, Eye, Pencil, RefreshCw,
  Search, X, User, Phone, MapPin, ArrowLeftRight, CheckCircle2,
  Coins, Clock, Trash2, AlertCircle
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import CashBoxSelector from '../../components/common/CashBoxSelector';
import DateRangeFilter from '../../components/common/DateRangeFilter';
import { PRODUCT_UNITS } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function SalesHistory() {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [quickTab, setQuickTab] = useState('all'); // 'all' | 'Paid' | 'Partial' | 'Pending' | 'credit' | 'replaced'

  // Modals
  const [viewSale, setViewSale] = useState(null);
  const [printSale, setPrintSale] = useState(null);
  const [replaceSale, setReplaceSale] = useState(null);

  // Return & Replacement form state
  const [returnRows, setReturnRows] = useState([]); // [{ saleItemId, productName, unit, maxReturnable, rate, returnQty, restock }]
  const [repItems, setRepItems] = useState([]); // [{ productId, productName, unit, maxStock, isIndigenous, sellingPrice, quantity, isUnlisted }]
  const [repSearchQ, setRepSearchQ] = useState('');
  const [repSearchResults, setRepSearchResults] = useState([]);
  const [extraPaymentMode, setExtraPaymentMode] = useState('Cash');
  const [extraCashBox, setExtraCashBox] = useState('owner');
  const [extraPayLater, setExtraPayLater] = useState(false);
  const [repNote, setRepNote] = useState('');
  const [savingRep, setSavingRep] = useState(false);

  const fetchSales = async () => {
    setLoading(true);
    try {
      const params = { limit: 150 };
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (['Paid', 'Partial', 'Pending'].includes(quickTab)) {
        params.paymentStatus = quickTab;
      }
      const res = await axios.get('/api/sales', { params });
      setSales(res.data.sales || []);
      setTotal(res.data.total || 0);
    } catch {
      toast.error('Failed to load sales.');
    } finally {
      setLoading(false);
    }
  };

  const loadProducts = async () => {
    try {
      const r = await axios.get('/api/products', { params: { limit: 300 } });
      setProducts(r.data.products || []);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    fetchSales();
  }, [startDate, endDate, quickTab]);

  useEffect(() => {
    loadProducts();
  }, []);

  const openReplacementModal = (sale) => {
    const rows = (sale.items || [])
      .map((it) => {
        const remaining = Number(it.quantity || 0) - Number(it.returnedQuantity || 0);
        return {
          saleItemId: it._id,
          productName: it.productName,
          unit: it.unit || 'pcs',
          maxReturnable: Math.max(0, Number(remaining.toFixed(2))),
          rate: Number(it.sellingPrice || 0),
          returnQty: '',
          restock: true,
          isReplacement: Boolean(it.isReplacement),
        };
      })
      .filter((r) => r.maxReturnable > 0);

    setReturnRows(rows);
    setRepItems([]);
    setRepSearchQ('');
    setRepSearchResults([]);
    setExtraPaymentMode('Cash');
    setExtraCashBox('owner');
    setExtraPayLater(false);
    setRepNote('');
    setReplaceSale(sale);
  };

  const handleRepSearch = (q) => {
    setRepSearchQ(q);
    if (!q.trim()) {
      setRepSearchResults([]);
      return;
    }
    const lower = q.toLowerCase();
    const res = products.filter(
      (p) =>
        p.name?.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower) || p.size?.toLowerCase().includes(lower)
    );
    setRepSearchResults(res.slice(0, 8));
  };

  const addRepItem = (p) => {
    setRepItems((prev) => {
      const existing = prev.find((i) => !i.isUnlisted && i.productId === p._id);
      if (existing) {
        return prev.map((i) => (!i.isUnlisted && i.productId === p._id ? { ...i, quantity: Number(i.quantity || 0) + 1 } : i));
      }
      return [
        ...prev,
        {
          productId: p._id,
          productName: p.name,
          unit: p.unit || 'pcs',
          maxStock: p.isIndigenous ? null : p.totalStock,
          isIndigenous: Boolean(p.isIndigenous),
          sellingPrice: p.sellingPrice ?? 0,
          quantity: 1,
          isUnlisted: false,
        },
      ];
    });
    setRepSearchQ('');
    setRepSearchResults([]);
  };

  const addCustomRepItem = (initialName = '') => {
    setRepItems((prev) => [
      ...prev,
      {
        productId: null,
        productName: initialName.trim(),
        unit: 'pcs',
        maxStock: null,
        isIndigenous: false,
        sellingPrice: '',
        quantity: 1,
        isUnlisted: true,
      },
    ]);
    setRepSearchQ('');
    setRepSearchResults([]);
  };

  const returnedTotal = returnRows.reduce(
    (s, r) => s + Math.min(r.maxReturnable, Math.max(0, Number(r.returnQty || 0))) * r.rate,
    0
  );
  const replacementTotal = repItems.reduce(
    (s, i) => s + Math.max(0, Number(i.quantity || 0)) * Math.max(0, Number(i.sellingPrice || 0)),
    0
  );
  const existingCredit = Number(replaceSale?.storeCreditBalance || 0);
  const totalAvailableCredit = Number((existingCredit + returnedTotal).toFixed(2));
  const extraCustomerPays = Number(Math.max(0, replacementTotal - totalAvailableCredit).toFixed(2));
  const newStoreCredit = Number(Math.max(0, totalAvailableCredit - replacementTotal).toFixed(2));

  const handleSaveReplacement = async (e) => {
    e.preventDefault();
    const chosenReturns = returnRows
      .filter((r) => Number(r.returnQty) > 0)
      .map((r) => ({
        saleItemId: r.saleItemId,
        quantity: Math.min(r.maxReturnable, Number(r.returnQty)),
        restock: r.restock,
      }));
    const chosenReps = repItems
      .filter((i) => Number(i.quantity) > 0)
      .map((i) => ({
        productId: i.productId || undefined,
        productName: i.productName,
        unit: i.unit,
        quantity: Number(i.quantity),
        sellingPrice: Number(i.sellingPrice || 0),
      }));

    if (chosenReturns.length === 0 && chosenReps.length === 0) {
      return toast.error('Select at least one returned item or replacement item.');
    }
    for (const r of chosenReps) {
      if (!r.productId && !String(r.productName || '').trim()) {
        return toast.error('Enter name for custom replacement item.');
      }
    }

    setSavingRep(true);
    try {
      const res = await axios.post(`/api/sales/${replaceSale._id}/replacement`, {
        returnedItems: chosenReturns,
        replacementItems: chosenReps,
        extraPaymentMode,
        extraCashBox: extraPaymentMode === 'Cash' && !extraPayLater ? extraCashBox : 'owner',
        extraPayLater,
        note: repNote,
      });
      const updatedSale = res.data.sale;
      const negAlerts = res.data.negativeStockAlerts || [];
      toast.success('Return & replacement saved!');
      if (negAlerts.length > 0) {
        toast.error(
          `Negative Stock Alert: ${negAlerts.map((a) => `${a.productName} (${a.newStock} ${a.unit})`).join(', ')}`,
          { duration: 7500, icon: '⚠️' }
        );
      }
      setReplaceSale(null);
      setViewSale(updatedSale);
      setPrintSale(updatedSale);
      fetchSales();
      loadProducts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save replacement.');
    } finally {
      setSavingRep(false);
    }
  };

  const filteredSales = sales.filter((sale) => {
    if (quickTab === 'credit' && !(Number(sale.storeCreditBalance) > 0)) return false;
    if (quickTab === 'replaced' && !(sale.replacements && sale.replacements.length > 0)) return false;

    if (!searchQ.trim()) return true;
    const lower = searchQ.toLowerCase();
    return (
      sale.invoiceNumber?.toLowerCase().includes(lower) ||
      sale.customerName?.toLowerCase().includes(lower) ||
      sale.customerPhone?.toLowerCase().includes(lower) ||
      sale.customerAddress?.toLowerCase().includes(lower) ||
      sale.items?.some((it) => it.productName?.toLowerCase().includes(lower))
    );
  });

  const statusBadge = (sale) => {
    if (sale.paymentStatus === 'Paid') return <span className="badge badge-green">Paid</span>;
    if (sale.paymentStatus === 'Partial') return <span className="badge badge-gold">Partial</span>;
    return <span className="badge badge-red">{sale.payLater ? 'Pay Later' : 'Pending'}</span>;
  };

  const totalRevenue = filteredSales.reduce((s, sale) => s + Number(sale.totalAmount || 0), 0);
  const totalProfit = filteredSales.reduce((s, sale) => s + Number(sale.totalProfit || 0), 0);
  const totalPayLaterDue = filteredSales.reduce((s, sale) => s + Number(sale.amountDue || 0), 0);
  const totalOpenCredit = filteredSales.reduce((s, sale) => s + Number(sale.storeCreditBalance || 0), 0);

  return (
    <div className="w-full max-w-7xl mx-auto">
      {/* Hero Header */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 18,
          background: 'linear-gradient(135deg, #ffffff 0%, #f7fee7 100%)',
          borderLeft: '5px solid #65a30d',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#4d7c0f', background: '#ecfccb', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <ShoppingCart size={12} /> Sales &amp; Exchange Register
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold" style={{ margin: 0 }}>
            Sales History
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {total} recorded bills · View complete details, print 80mm bills, process returns &amp; store credit replacements
          </p>
        </div>

        <Link to="/admin/sales/new" className="btn-primary" style={{ padding: '10px 18px', fontSize: '0.85rem' }}>
          <Plus size={16} /> New Sale
        </Link>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="glass-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>TOTAL REVENUE</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: 3 }}>{fmt(totalRevenue)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>{filteredSales.length} invoices shown</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>NET PROFIT</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#4d7c0f', marginTop: 3 }}>{fmt(totalProfit)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>After cost &amp; discounts</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px', borderLeft: totalPayLaterDue > 0 ? '4px solid #f59e0b' : undefined }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>PAY LATER DUES</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: totalPayLaterDue > 0 ? '#d97706' : 'var(--color-dark)', marginTop: 3 }}>{fmt(totalPayLaterDue)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Pending from customers</div>
        </div>

        <div className="glass-card" style={{ padding: '14px 16px', background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>OPEN STORE CREDITS</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#38bdf8', marginTop: 3 }}>{fmt(totalOpenCredit)}</div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Exchange credit on customer names</div>
        </div>
      </div>

      {/* Search + Date + Quick Filter Tabs */}
      <div className="glass-card" style={{ padding: 14, marginBottom: 16 }}>
        <div className="flex flex-col md:flex-row gap-3 mb-3">
          <div className="relative flex-1">
            <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#65a30d' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 38, paddingRight: searchQ ? 34 : 12, background: 'var(--color-surface)' }}
              placeholder="Search by bill #, customer name, mobile, address, or item..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            {searchQ && (
              <button
                type="button"
                onClick={() => setSearchQ('')}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ash)' }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0 items-center">
            {[
              { key: 'all', label: 'All Bills' },
              { key: 'Paid', label: 'Paid' },
              { key: 'Partial', label: 'Partial' },
              { key: 'Pending', label: 'Pay Later' },
              { key: 'credit', label: 'Has Store Credit' },
              { key: 'replaced', label: 'Exchanged / Returned' },
            ].map((tab) => {
              const active = quickTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setQuickTab(tab.key)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 999,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    border: active ? '1px solid var(--color-dark)' : '1px solid var(--color-border)',
                    background: active ? 'var(--color-dark)' : 'var(--color-surface)',
                    color: active ? '#ffffff' : 'var(--color-dark-muted)',
                  }}
                >
                  {tab.label}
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

      {/* MOBILE VIEW: Responsive Cards */}
      <div className="block md:hidden space-y-3">
        {loading && Array(4).fill(0).map((_, i) => <div key={i} className="skeleton" style={{ height: 150, borderRadius: 14 }} />)}

        {!loading && filteredSales.length === 0 && (
          <div className="glass-card p-8 text-center" style={{ color: 'var(--color-ash)' }}>
            <Receipt size={38} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
            No sales found.
          </div>
        )}

        {!loading && filteredSales.map((sale) => (
          <div
            key={sale._id}
            className="glass-card p-4"
            onClick={() => setViewSale(sale)}
            style={{
              cursor: 'pointer',
              borderLeft: sale.storeCreditBalance > 0
                ? '4px solid #0284c7'
                : sale.amountDue > 0
                ? '4px solid #f59e0b'
                : '4px solid #65a30d',
            }}
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 800, color: '#4d7c0f' }}>
                  {sale.invoiceNumber}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--color-dark)' }}>
                  {sale.customerName || 'Walk-in Customer'}
                </div>
                {sale.customerAddress && (
                  <div style={{ fontSize: '0.73rem', color: 'var(--color-ash)' }}>{sale.customerAddress}</div>
                )}
                <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                  {new Date(sale.saleDate).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {' · '}{sale.items?.length} item(s) · {sale.paymentMode}
                </div>
              </div>
              <div className="text-right">
                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#15803d' }}>{fmt(sale.totalAmount)}</div>
                {statusBadge(sale)}
              </div>
            </div>

            {(sale.storeCreditBalance > 0 || sale.amountDue > 0 || sale.replacements?.length > 0) && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {sale.storeCreditBalance > 0 && (
                  <span className="badge badge-blue" style={{ fontSize: '0.68rem' }}>
                    Store Credit: {fmt(sale.storeCreditBalance)}
                  </span>
                )}
                {sale.amountDue > 0 && (
                  <span className="badge badge-gold" style={{ fontSize: '0.68rem' }}>
                    Pay Later Due: {fmt(sale.amountDue)}
                  </span>
                )}
                {sale.replacements?.length > 0 && (
                  <span className="badge badge-gray" style={{ fontSize: '0.68rem' }}>
                    Exchanged ({sale.replacements.length})
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => setViewSale(sale)} className="btn-outline justify-center" style={{ padding: '7px 6px', fontSize: '0.72rem', gap: 3 }}>
                <Eye size={13} /> View
              </button>
              <button
                type="button"
                onClick={() => navigate(`/admin/sales/edit/${sale._id}`)}
                className="btn-outline justify-center"
                style={{ padding: '7px 6px', fontSize: '0.72rem', gap: 3, borderColor: '#4d7c0f55', color: '#3f6212' }}
              >
                <Pencil size={12} /> Edit
              </button>
              <button
                type="button"
                onClick={() => openReplacementModal(sale)}
                className="btn-outline justify-center"
                style={{ padding: '7px 6px', fontSize: '0.72rem', gap: 3, borderColor: '#0284c755', color: '#0369a1' }}
              >
                <ArrowLeftRight size={13} /> {sale.storeCreditBalance > 0 ? 'Redeem' : 'Replace'}
              </button>
              <button type="button" onClick={() => setPrintSale(sale)} className="btn-primary justify-center" style={{ padding: '7px 6px', fontSize: '0.72rem', gap: 3 }}>
                <Printer size={13} /> Print
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* DESKTOP VIEW: Clean Sales Table */}
      <motion.div className="glass-card hidden md:block" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total Bill</th>
                <th>Profit</th>
                <th>Payment</th>
                <th>Balances / Notes</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(9).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 14, width: '80%' }} /></td>)}</tr>
              ))}
              {!loading && filteredSales.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 60, color: 'var(--color-ash)' }}>
                    <Receipt size={40} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No sales match your filter.
                  </td>
                </tr>
              )}
              {!loading && filteredSales.map((sale) => (
                <tr key={sale._id} style={{ cursor: 'pointer' }} onClick={() => setViewSale(sale)}>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 700, color: '#4d7c0f' }}>
                      {sale.invoiceNumber}
                    </span>
                    {sale.replacements?.length > 0 && (
                      <div style={{ fontSize: '0.66rem', color: '#0369a1', fontWeight: 700, marginTop: 2 }}>
                        Exchanged ({sale.replacements.length})
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--color-dark)' }}>{sale.customerName || 'Walk-in Customer'}</div>
                    {sale.customerPhone && <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>{sale.customerPhone}</div>}
                    {sale.customerAddress && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', maxWidth: 180, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={sale.customerAddress}>
                        {sale.customerAddress}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)', whiteSpace: 'nowrap' }}>
                    {new Date(sale.saleDate).toLocaleDateString('en-IN')}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-dark-muted)' }}>
                    {sale.items?.length} item{sale.items?.length === 1 ? '' : 's'}
                  </td>
                  <td>
                    <div style={{ fontWeight: 800, color: '#15803d' }}>{fmt(sale.totalAmount)}</div>
                    {Number(sale.extraCharges?.total) > 0 && (
                      <div style={{ fontSize: '0.68rem', color: '#0369a1' }}>Extra: +{fmt(sale.extraCharges.total)}</div>
                    )}
                    {sale.discount > 0 && (
                      <div style={{ fontSize: '0.68rem', color: '#dc2626' }}>Disc: -{fmt(sale.discount)}</div>
                    )}
                  </td>
                  <td style={{ fontWeight: 700, color: sale.totalProfit >= 0 ? '#4d7c0f' : '#dc2626' }}>
                    {fmt(sale.totalProfit)}
                  </td>
                  <td>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>{sale.paymentMode}</div>
                    <div style={{ marginTop: 2 }}>{statusBadge(sale)}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {sale.amountDue > 0 && (
                        <span className="badge badge-gold" style={{ fontSize: '0.65rem', width: 'fit-content' }}>
                          Pay Later: {fmt(sale.amountDue)}
                        </span>
                      )}
                      {sale.storeCreditBalance > 0 && (
                        <span className="badge badge-blue" style={{ fontSize: '0.65rem', width: 'fit-content' }}>
                          Store Credit: {fmt(sale.storeCreditBalance)}
                        </span>
                      )}
                      {sale.amountPayableToCustomer > 0 && (
                        <span className="badge badge-gray" style={{ fontSize: '0.65rem', width: 'fit-content' }}>
                          We Owe: {fmt(sale.amountPayableToCustomer)}
                        </span>
                      )}
                      {!sale.amountDue && !sale.storeCreditBalance && !sale.amountPayableToCustomer && (
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-ash)' }}>—</span>
                      )}
                    </div>
                  </td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setViewSale(sale)}
                        className="btn-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                        title="View Full Bill Details"
                      >
                        <Eye size={13} /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/sales/edit/${sale._id}`)}
                        className="btn-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4, borderColor: '#4d7c0f55', color: '#3f6212' }}
                        title="Edit Sale & Items"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openReplacementModal(sale)}
                        className="btn-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4, borderColor: '#0284c755', color: '#0369a1' }}
                        title="Return / Exchange / Redeem Store Credit"
                      >
                        <ArrowLeftRight size={13} /> {sale.storeCreditBalance > 0 ? 'Redeem' : 'Replace'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintSale(sale)}
                        className="btn-primary"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                        title="Print 80mm Bill"
                      >
                        <Printer size={13} /> Print
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* FULL "VIEW SALE" MODAL */}
      <AnimatePresence>
        {viewSale && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 820, maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
            >
              {/* Modal Top Bar */}
              <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--color-border)', background: 'linear-gradient(135deg, #ffffff 0%, #f7fee7 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '1.05rem', fontWeight: 800, color: '#4d7c0f' }}>
                      {viewSale.invoiceNumber}
                    </span>
                    {statusBadge(viewSale)}
                    {viewSale.storeCreditBalance > 0 && (
                      <span className="badge badge-blue">Store Credit: {fmt(viewSale.storeCreditBalance)}</span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', marginTop: 3 }}>
                    {new Date(viewSale.saleDate || viewSale.createdAt).toLocaleString('en-IN', {
                      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                    })}
                  </div>
                </div>

                <button type="button" onClick={() => setViewSale(null)} className="btn-ghost" style={{ padding: 7 }}>
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Customer & Highlight Banners */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>Customer</div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <User size={14} color="#65a30d" /> {viewSale.customerName || 'Walk-in Customer'}
                    </div>
                    {viewSale.customerPhone && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                        <Phone size={12} /> {viewSale.customerPhone}
                      </div>
                    )}
                    {viewSale.customerAddress && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                        <MapPin size={12} /> {viewSale.customerAddress}
                      </div>
                    )}
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>Payment Mode &amp; Paid</div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', marginTop: 3 }}>
                      {viewSale.paymentMode}
                      {viewSale.paymentMode === 'Cash' && viewSale.cashBox === 'manager' ? ' (Manager Box)' : ''}
                      {' · '}Paid {fmt(viewSale.amountPaid)}
                    </div>
                    {Number(viewSale.cashGiven) > 0 && (
                      <div style={{ fontSize: '0.73rem', color: 'var(--color-dark-muted)', marginTop: 2 }}>
                        Gave {fmt(viewSale.cashGiven)}{Number(viewSale.changeReturned) > 0 ? ` − Returned ${fmt(viewSale.changeReturned)}` : ''} = <b>{fmt(viewSale.amountPaid)}</b>
                      </div>
                    )}
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', marginTop: 2 }}>
                      Net Bill: <b style={{ color: '#15803d' }}>{fmt(viewSale.totalAmount)}</b> · Profit: <b style={{ color: '#4d7c0f' }}>{fmt(viewSale.totalProfit)}</b>
                    </div>
                  </div>
                </div>

                {/* Highlighted Store Credit / Pay Later / Shop Owes Alerts */}
                {Number(viewSale.storeCreditBalance) > 0 && (
                  <div style={{ padding: '12px 16px', borderRadius: 10, background: '#eff6ff', border: '1.5px solid #60a5fa', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800, color: '#1e40af', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Coins size={16} /> Store Credit Available on {viewSale.customerName}&apos;s Name: {fmt(viewSale.storeCreditBalance)}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#1d4ed8', marginTop: 2 }}>
                        Customer can show this bill anytime to take other items worth {fmt(viewSale.storeCreditBalance)} (No cash refund).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewSale;
                        setViewSale(null);
                        openReplacementModal(target);
                      }}
                      className="btn-primary"
                      style={{ padding: '7px 14px', fontSize: '0.78rem', background: '#2563eb', color: '#ffffff' }}
                    >
                      Redeem Credit Now
                    </button>
                  </div>
                )}

                {Number(viewSale.amountDue) > 0 && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: '0.84rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Clock size={15} /> Pay Later — Customer Will Pay Remaining Balance</span>
                    <span>{fmt(viewSale.amountDue)}</span>
                  </div>
                )}

                {Number(viewSale.amountPayableToCustomer) > 0 && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: '#f0f9ff', border: '1px solid #7dd3fc', color: '#0369a1', fontSize: '0.84rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                    <span>We Need to Pay Customer (Change / Return Due)</span>
                    <span>{fmt(viewSale.amountPayableToCustomer)}</span>
                  </div>
                )}

                {/* Items Table */}
                <div style={{ border: '1px solid var(--color-border)', borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', background: 'var(--color-surface)', borderBottom: '1px solid var(--color-border)', fontWeight: 700, fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-dark-muted)' }}>
                    Items Sold &amp; Replaced ({viewSale.items?.length || 0})
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Item Name</th>
                          <th>Qty</th>
                          <th>Rate</th>
                          <th>Total</th>
                          <th>Profit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(viewSale.items || []).map((item, idx) => (
                          <tr key={item._id || idx} style={{ background: item.isReplacement ? '#f0f9ff' : undefined }}>
                            <td style={{ fontSize: '0.78rem', color: 'var(--color-ash)' }}>{idx + 1}</td>
                            <td>
                              <div style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <span>{item.productName}</span>
                                {item.dimensionNote && <span className="badge badge-gray" style={{ fontSize: '0.64rem' }}>{item.dimensionNote}</span>}
                                {item.isReplacement && <span className="badge badge-blue" style={{ fontSize: '0.64rem' }}>Replacement Item</span>}
                                {Number(item.returnedQuantity) > 0 && (
                                  <span className="badge badge-red" style={{ fontSize: '0.64rem' }}>
                                    Returned: {item.returnedQuantity} {item.unit || ''}
                                  </span>
                                )}
                                {item.gstIncluded && item.gstRate > 0 && (
                                  <span className="badge badge-blue" style={{ fontSize: '0.64rem' }}>Incl. {item.gstRate}% GST</span>
                                )}
                                {item.isUnlisted && !item.isRecordedInInventory && (
                                  <span className="badge badge-gold" style={{ fontSize: '0.64rem' }}>! Not in Inventory</span>
                                )}
                              </div>
                            </td>
                            <td style={{ fontWeight: 600 }}>{item.quantity} {item.unit || ''}</td>
                            <td>{fmt(item.sellingPrice)}</td>
                            <td style={{ fontWeight: 700 }}>{fmt(item.totalRevenue)}</td>
                            <td style={{ fontWeight: 700, color: item.profit >= 0 ? '#15803d' : '#dc2626' }}>{fmt(item.profit)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Totals & Tax Summary */}
                <div style={{ padding: 14, borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, fontSize: '0.82rem' }}>
                  <div className="space-y-1">
                    <div className="flex justify-between"><span>Items Subtotal:</span><b>{fmt(viewSale.subtotal)}</b></div>
                    {Number(viewSale.extraCharges?.packing?.amount) > 0 && (
                      <div className="flex justify-between" style={{ color: '#0369a1' }}>
                        <span>Packing Charge:</span><b>+{fmt(viewSale.extraCharges.packing.amount)}</b>
                      </div>
                    )}
                    {Number(viewSale.extraCharges?.delivery?.amount) > 0 && (
                      <div className="flex justify-between" style={{ color: '#0369a1' }}>
                        <span>Delivery Charge:</span><b>+{fmt(viewSale.extraCharges.delivery.amount)}</b>
                      </div>
                    )}
                    {Number(viewSale.extraCharges?.other?.amount) > 0 && (
                      <div className="flex justify-between" style={{ color: '#0369a1' }}>
                        <span>{viewSale.extraCharges.other.label || 'Other'}:</span><b>+{fmt(viewSale.extraCharges.other.amount)}</b>
                      </div>
                    )}
                    {Number(viewSale.discount) > 0 && (
                      <div className="flex justify-between" style={{ color: '#dc2626' }}><span>Discount:</span><b>-{fmt(viewSale.discount)}</b></div>
                    )}
                    {Number(viewSale.roundOff) !== 0 && (
                      <div className="flex justify-between" style={{ color: 'var(--color-dark-muted)' }}>
                        <span>Round Off:</span>
                        <b>{Number(viewSale.roundOff) > 0 ? `+${fmt(viewSale.roundOff)}` : `-${fmt(Math.abs(viewSale.roundOff))}`}</b>
                      </div>
                    )}
                    {Number(viewSale.appliedStoreCredit) > 0 && (
                      <div className="flex justify-between" style={{ color: '#2563eb' }}><span>Credit Used ({viewSale.appliedCreditInvoice}):</span><b>-{fmt(viewSale.appliedStoreCredit)}</b></div>
                    )}
                    <div className="flex justify-between" style={{ fontSize: '0.95rem', paddingTop: 4, borderTop: '1px solid var(--color-border)' }}>
                      <b>Net Bill Total:</b><b style={{ color: '#15803d' }}>{fmt(viewSale.totalAmount)}</b>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {Number(viewSale.totalGstAmount) > 0 ? (
                      <>
                        <div className="flex justify-between"><span>Taxable Value:</span><b>₹{Number(viewSale.totalTaxableAmount || 0).toFixed(2)}</b></div>
                        <div className="flex justify-between" style={{ color: '#1d4ed8' }}>
                          <span>CGST + SGST (Incl.):</span>
                          <b>₹{(Number(viewSale.totalGstAmount) / 2).toFixed(2)} + ₹{(Number(viewSale.totalGstAmount) - Number((Number(viewSale.totalGstAmount) / 2).toFixed(2))).toFixed(2)}</b>
                        </div>
                      </>
                    ) : (
                      <div style={{ color: 'var(--color-ash)' }}>No inclusive GST on this bill.</div>
                    )}
                    {viewSale.customerBalanceNote && <div><b>Balance Note:</b> {viewSale.customerBalanceNote}</div>}
                    {viewSale.note && <div><b>Bill Note:</b> {viewSale.note}</div>}
                  </div>
                </div>

                {/* Exchange / Replacement Audit History */}
                {Array.isArray(viewSale.replacements) && viewSale.replacements.length > 0 && (
                  <div style={{ border: '1px solid #bae6fd', borderRadius: 10, padding: 14, background: '#f8fafc' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.78rem', textTransform: 'uppercase', color: '#0369a1', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ArrowLeftRight size={14} /> Return &amp; Replacement History ({viewSale.replacements.length})
                    </div>
                    <div className="space-y-2.5">
                      {viewSale.replacements.map((rep, idx) => (
                        <div key={rep._id || idx} style={{ padding: '10px 12px', borderRadius: 8, background: '#ffffff', border: '1px solid var(--color-border)', fontSize: '0.78rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontWeight: 700 }}>
                            <span>Exchange #{idx + 1}</span>
                            <span style={{ color: 'var(--color-ash)' }}>{new Date(rep.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          {rep.returnedItems?.length > 0 && (
                            <div style={{ color: '#b91c1c' }}>
                              Returned: {rep.returnedItems.map((r) => `${r.quantity} ${r.unit} ${r.productName} (${fmt(r.amount)})`).join(', ')}
                            </div>
                          )}
                          {rep.replacementItems?.length > 0 && (
                            <div style={{ color: '#0369a1' }}>
                              Replaced With: {rep.replacementItems.map((r) => `${r.quantity} ${r.unit} ${r.productName} (${fmt(r.amount)})`).join(', ')}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4, fontWeight: 700 }}>
                            {rep.extraPaid > 0 && <span style={{ color: '#15803d' }}>Extra Paid ({rep.extraPaymentMode}): {fmt(rep.extraPaid)}</span>}
                            {rep.creditIssued > 0 && <span style={{ color: '#1d4ed8' }}>Credit Added to Customer Name: +{fmt(rep.creditIssued)}</span>}
                            {rep.creditRedeemed > 0 && <span style={{ color: '#6d28d9' }}>Credit Redeemed: {fmt(rep.creditRedeemed)}</span>}
                          </div>
                          {rep.note && <div style={{ color: 'var(--color-ash)', marginTop: 2 }}>Note: {rep.note}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer Actions */}
              <div style={{ padding: '14px 22px', borderTop: '1px solid var(--color-border)', background: '#ffffff', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = viewSale._id;
                      setViewSale(null);
                      navigate(`/admin/sales/edit/${targetId}`);
                    }}
                    className="btn-outline"
                    style={{ gap: 6, borderColor: '#4d7c0f66', color: '#3f6212', fontSize: '0.84rem', padding: '9px 16px' }}
                  >
                    <Pencil size={14} /> Edit Sale
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewSale;
                      setViewSale(null);
                      openReplacementModal(target);
                    }}
                    className="btn-outline"
                    style={{ gap: 6, borderColor: '#0284c766', color: '#0369a1', fontSize: '0.84rem', padding: '9px 16px' }}
                  >
                    <ArrowLeftRight size={15} /> {viewSale.storeCreditBalance > 0 ? 'Return / Redeem Credit' : 'Return & Replace Items'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setPrintSale(viewSale)}
                    className="btn-primary"
                    style={{ gap: 6, fontSize: '0.84rem', padding: '9px 18px' }}
                  >
                    <Printer size={15} /> Print 80mm Bill
                  </button>
                  <button type="button" onClick={() => setViewSale(null)} className="btn-ghost">
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RETURN / REPLACEMENT / STORE CREDIT MODAL */}
      <AnimatePresence>
        {replaceSale && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', zIndex: 95, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 780, maxHeight: '94vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
            >
              <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--color-border)', background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                    No-Cash-Refund Exchange &amp; Store Credit
                  </div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: '2px 0 0' }}>
                    Return &amp; Replace · {replaceSale.invoiceNumber} ({replaceSale.customerName || 'Walk-in'})
                  </h2>
                </div>
                <button type="button" onClick={() => setReplaceSale(null)} className="btn-ghost" style={{ padding: 6 }}>
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveReplacement} style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {existingCredit > 0 && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: '#dbeafe', color: '#1e40af', fontSize: '0.84rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Existing Store Credit on Customer&apos;s Name:</span>
                    <span style={{ fontSize: '1rem' }}>{fmt(existingCredit)}</span>
                  </div>
                )}

                {/* Step 1: Returned Items */}
                <div style={{ border: '1px solid var(--color-border)', borderRadius: 12, padding: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 10, color: '#b91c1c' }}>
                    1. Items Returned by Customer (Optional if redeeming existing credit)
                  </div>
                  {returnRows.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>All items on this bill have already been returned.</div>
                  ) : (
                    <div className="space-y-2">
                      {returnRows.map((row, idx) => (
                        <div key={row.saleItemId} style={{ display: 'grid', gridTemplateColumns: '1.6fr 110px 130px', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{row.productName}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                              Rate: {fmt(row.rate)}/{row.unit} · Max returnable: {row.maxReturnable} {row.unit}
                            </div>
                          </div>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.68rem', marginBottom: 2 }}>Return Qty</label>
                            <input
                              className="input-field"
                              type="number"
                              min="0"
                              max={row.maxReturnable}
                              step="any"
                              placeholder="0"
                              value={row.returnQty}
                              onChange={(e) => {
                                const val = e.target.value;
                                setReturnRows((prev) => prev.map((r, i) => (i === idx ? { ...r, returnQty: val } : r)));
                              }}
                              style={{ padding: '5px 8px', fontSize: '0.82rem' }}
                            />
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={row.restock}
                              onChange={(e) => setReturnRows((prev) => prev.map((r, i) => (i === idx ? { ...r, restock: e.target.checked } : r)))}
                            />
                            Add back to stock
                          </label>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Step 2: Replacement Goods */}
                <div style={{ border: '1px solid var(--color-border)', borderRadius: 12, padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0369a1' }}>
                      2. Replacement Items Given to Customer (Leave empty to save full credit for later)
                    </span>
                    <button type="button" onClick={() => addCustomRepItem('')} className="btn-outline" style={{ padding: '4px 10px', fontSize: '0.72rem' }}>
                      + Custom Item
                    </button>
                  </div>

                  <div style={{ position: 'relative', marginBottom: 10 }}>
                    <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#2563eb' }} />
                    <input
                      className="input-field"
                      style={{ paddingLeft: 36, background: 'var(--color-surface)' }}
                      placeholder="Search replacement product from Inventory..."
                      value={repSearchQ}
                      onChange={(e) => handleRepSearch(e.target.value)}
                    />
                    {repSearchQ.trim() && (
                      <div className="glass-card" style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 40, padding: 6, maxHeight: 220, overflowY: 'auto' }}>
                        {repSearchResults.map((p) => (
                          <button
                            key={p._id}
                            type="button"
                            onClick={() => addRepItem(p)}
                            style={{ width: '100%', padding: '8px 10px', border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', borderRadius: 6 }}
                          >
                            <span style={{ fontWeight: 600, fontSize: '0.82rem' }}>{p.name} ({p.isIndigenous ? 'No Limit' : `${p.totalStock} ${p.unit}`})</span>
                            <strong style={{ color: '#4d7c0f', fontSize: '0.82rem' }}>{fmt(p.sellingPrice)}</strong>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => addCustomRepItem(repSearchQ)}
                          style={{ width: '100%', padding: '8px 10px', border: '1px dashed #f59e0b', background: '#fffbeb', textAlign: 'left', cursor: 'pointer', borderRadius: 6, fontSize: '0.8rem', fontWeight: 700, color: '#92400e', marginTop: 4 }}
                        >
                          <AlertCircle size={13} style={{ display: 'inline', marginRight: 5 }} /> Add Custom "{repSearchQ}"
                        </button>
                      </div>
                    )}
                  </div>

                  {repItems.length > 0 && (
                    <div className="space-y-2">
                      {repItems.map((item, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: item.isUnlisted ? '1.3fr 80px 85px 95px auto' : '1.5fr 85px 95px auto', gap: 8, alignItems: 'center', padding: '8px 10px', borderRadius: 8, background: '#f0f9ff', border: '1px solid #bae6fd' }}>
                          {item.isUnlisted ? (
                            <>
                              <input
                                className="input-field"
                                placeholder="Custom item name *"
                                value={item.productName}
                                onChange={(e) => setRepItems((prev) => prev.map((it, i) => (i === idx ? { ...it, productName: e.target.value } : it)))}
                                style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                              />
                              <select
                                className="input-field"
                                value={item.unit}
                                onChange={(e) => setRepItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))}
                                style={{ padding: '5px 6px', fontSize: '0.78rem' }}
                              >
                                {PRODUCT_UNITS.map((u) => <option key={u.value} value={u.value}>{u.value}</option>)}
                              </select>
                            </>
                          ) : (
                            <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>
                              {item.productName}
                              <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 400 }}>
                                {item.isIndigenous ? 'No limit' : `Avail: ${item.maxStock} ${item.unit}`}
                              </div>
                            </div>
                          )}

                          <input
                            className="input-field"
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.quantity}
                            onChange={(e) => setRepItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
                            style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                            title="Quantity"
                          />
                          <input
                            className="input-field"
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.sellingPrice}
                            onChange={(e) => setRepItems((prev) => prev.map((it, i) => (i === idx ? { ...it, sellingPrice: e.target.value } : it)))}
                            style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                            title="Rate"
                          />
                          <button type="button" onClick={() => setRepItems((prev) => prev.filter((_, i) => i !== idx))} className="btn-ghost" style={{ padding: 5, color: '#ef4444' }}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Exchange Balance Outcome */}
                <div style={{ padding: 14, borderRadius: 12, background: '#0f172a', color: '#ffffff' }}>
                  <div className="grid grid-cols-3 gap-2 text-center mb-3" style={{ fontSize: '0.78rem' }}>
                    <div style={{ padding: 8, borderRadius: 8, background: '#1e293b' }}>
                      <div style={{ color: '#94a3b8' }}>Total Available Credit</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#7dd3fc' }}>{fmt(totalAvailableCredit)}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, background: '#1e293b' }}>
                      <div style={{ color: '#94a3b8' }}>Replacement Goods</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#bef264' }}>{fmt(replacementTotal)}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, background: '#1e293b' }}>
                      <div style={{ color: '#94a3b8' }}>
                        {extraCustomerPays > 0 ? 'Customer Pays Extra' : newStoreCredit > 0 ? 'Saved as Store Credit' : 'Difference'}
                      </div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: extraCustomerPays > 0 ? '#fcd34d' : '#38bdf8' }}>
                        {extraCustomerPays > 0 ? fmt(extraCustomerPays) : newStoreCredit > 0 ? fmt(newStoreCredit) : '₹0 (Even)'}
                      </div>
                    </div>
                  </div>

                  {extraCustomerPays > 0 && (
                    <div style={{ paddingTop: 10, borderTop: '1px solid #334155', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>Extra payment mode for {fmt(extraCustomerPays)}:</span>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {['Cash', 'UPI'].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => { setExtraPaymentMode(m); setExtraPayLater(false); }}
                              style={{
                                padding: '4px 12px',
                                borderRadius: 6,
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 700,
                                background: !extraPayLater && extraPaymentMode === m ? '#a3e635' : '#334155',
                                color: !extraPayLater && extraPaymentMode === m ? '#0f172a' : '#e2e8f0',
                              }}
                            >
                              {m}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setExtraPayLater((v) => !v)}
                            style={{
                              padding: '4px 12px',
                              borderRadius: 6,
                              border: 'none',
                              cursor: 'pointer',
                              fontWeight: 700,
                              background: extraPayLater ? '#f59e0b' : '#334155',
                              color: extraPayLater ? '#0f172a' : '#e2e8f0',
                            }}
                          >
                            Pay Later
                          </button>
                        </div>
                      </div>
                      {!extraPayLater && extraPaymentMode === 'Cash' && (
                        <div style={{ background: '#ffffff', padding: 8, borderRadius: 8, color: 'var(--color-dark)' }}>
                          <CashBoxSelector
                            value={extraCashBox}
                            onChange={setExtraCashBox}
                            label="Extra Cash Received In"
                            compact
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {newStoreCredit > 0 && (
                    <div style={{ paddingTop: 8, borderTop: '1px solid #334155', fontSize: '0.78rem', color: '#7dd3fc' }}>
                      No cash refund: <b>{fmt(newStoreCredit)}</b> will be saved as Store Credit on <b>{replaceSale.customerName || 'Walk-in Customer'}</b>&apos;s bill so they can show this bill and take other items later.
                    </div>
                  )}
                </div>

                <div>
                  <label className="input-label" style={{ fontSize: '0.75rem' }}>Exchange / Replacement Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="e.g. Size didn't fit, replaced with bigger model..."
                    value={repNote}
                    onChange={(e) => setRepNote(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="submit"
                    disabled={savingRep}
                    className="btn-primary"
                    style={{ flex: 1, justifyContent: 'center', padding: '12px 20px' }}
                  >
                    <CheckCircle2 size={16} />
                    <span>{savingRep ? 'Saving Exchange...' : 'Confirm Return / Replacement & Print Bill'}</span>
                  </button>
                  <button type="button" onClick={() => setReplaceSale(null)} className="btn-ghost">
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ThermalPrintModal
        isOpen={!!printSale}
        onClose={() => setPrintSale(null)}
        type="sale"
        data={printSale}
      />
    </div>
  );
}
