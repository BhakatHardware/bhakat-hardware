import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Plus, Check, NotebookTabs, X, Printer, Search,
  ArrowDownLeft, ArrowUpRight, Coins, Receipt, User, Phone, MapPin
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import CashBoxSelector from '../../components/common/CashBoxSelector';
import DateRangeFilter, { isDateInRange } from '../../components/common/DateRangeFilter';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function ManageDebts() {
  const [debts, setDebts] = useState([]);
  const [saleLedgers, setSaleLedgers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterTab, setFilterTab] = useState('open'); // 'open' | 'debit' | 'credit' | 'settled' | 'all'

  // Modals
  const [paymentModal, setPaymentModal] = useState(null); // { kind: 'debt'|'sale_due'|'sale_payable', row }
  const [printModal, setPrintModal] = useState({ open: false, type: 'ledger', data: null });

  const [form, setForm] = useState({ customerName: '', contactNumber: '', amountDue: '', description: '' });
  const [paymentForm, setPaymentForm] = useState({ amountPaid: '', paymentMode: 'Cash', cashBox: 'owner', note: '' });

  const fetchLedger = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/debts/overview');
      setDebts(res.data?.debts || []);
      setSaleLedgers(res.data?.sales || []);
    } catch {
      toast.error('Failed to load customer ledger.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLedger();
  }, []);

  const handleAddDebt = async (e) => {
    e.preventDefault();
    try {
      await axios.post('/api/debts', form);
      toast.success('Debt record added.');
      setShowForm(false);
      setForm({ customerName: '', contactNumber: '', amountDue: '', description: '' });
      fetchLedger();
    } catch {
      toast.error('Failed to add record.');
    }
  };

  const openPaymentModal = (kind, row) => {
    const defaultAmt =
      kind === 'debt'
        ? row.amountDue
        : kind === 'sale_due'
        ? row.debitRemaining
        : row.shopPayable;
    setPaymentForm({ amountPaid: String(defaultAmt || ''), paymentMode: 'Cash', cashBox: 'owner', note: '' });
    setPaymentModal({ kind, row });
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentModal) return;
    try {
      if (paymentModal.kind === 'debt') {
        const res = await axios.put(`/api/debts/${paymentModal.row._id}`, {
          amountPaid: Number(paymentForm.amountPaid),
          paymentMode: paymentForm.paymentMode,
          cashBox: paymentForm.paymentMode === 'Cash' ? (paymentForm.cashBox || 'owner') : 'owner',
          note: paymentForm.note,
        });
        toast.success('Payment recorded!');
        setPaymentModal(null);
        fetchLedger();
        if (res.data) {
          setPrintModal({ open: true, type: 'ledger', data: res.data });
        }
      } else {
        const action = paymentModal.kind === 'sale_due' ? 'collect_due' : 'pay_customer';
        const res = await axios.post(`/api/sales/${paymentModal.row._id}/settle`, {
          action,
          amount: Number(paymentForm.amountPaid),
          paymentMode: paymentForm.paymentMode,
          cashBox: paymentForm.paymentMode === 'Cash' ? (paymentForm.cashBox || 'owner') : 'owner',
          note: paymentForm.note,
        });
        toast.success(res.data?.message || 'Settled!');
        setPaymentModal(null);
        fetchLedger();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record settlement.');
    }
  };

  // Combine manual debts + sale records into unified ledger rows with explicit Debit Remaining & Credit Remaining
  const unifiedRows = [
    ...debts.map((d) => ({
      key: `debt-${d._id}`,
      _id: d._id,
      kind: 'debt',
      date: d.createdAt,
      customerName: d.customerName || 'Customer',
      contactNumber: d.contactNumber || '',
      reference: 'Manual Ledger',
      details: d.description || 'Manual debt entry',
      debitRemaining: Number(d.amountDue || 0),
      storeCreditRemaining: 0,
      shopPayable: 0,
      creditRemaining: 0,
      status: d.status || (Number(d.amountDue || 0) <= 0 ? 'Paid' : 'Pending'),
      raw: d,
    })),
    ...saleLedgers.map((s) => {
      const debit = Number(s.amountDue || 0);
      const storeCred = Number(s.storeCreditBalance || 0);
      const payable = Number(s.amountPayableToCustomer || 0);
      const creditTotal = Number((storeCred + payable).toFixed(2));
      return {
        key: `sale-${s._id}`,
        _id: s._id,
        kind: 'sale',
        date: s.saleDate || s.createdAt,
        customerName: s.customerName || 'Walk-in Customer',
        contactNumber: s.customerPhone || '',
        customerAddress: s.customerAddress || '',
        reference: s.invoiceNumber,
        details:
          s.customerBalanceNote ||
          (storeCred > 0 && debit > 0
            ? 'Pay Later & Store Credit on bill'
            : storeCred > 0
            ? 'Exchange / Return Store Credit'
            : payable > 0
            ? 'Change / Refund owed to customer'
            : `Bill Pay Later (${s.paymentMode})`),
        debitRemaining: debit,
        storeCreditRemaining: storeCred,
        shopPayable: payable,
        creditRemaining: creditTotal,
        status: debit > 0 ? (s.paymentStatus === 'Partial' ? 'Partial' : 'Pay Later') : creditTotal > 0 ? 'Open Credit' : 'Settled',
        raw: s,
      };
    }),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  const filteredRows = unifiedRows.filter((row) => {
    const hasDebit = row.debitRemaining > 0;
    const hasCredit = row.creditRemaining > 0;

    if (filterTab === 'open' && !hasDebit && !hasCredit) return false;
    if (filterTab === 'debit' && !hasDebit) return false;
    if (filterTab === 'credit' && !hasCredit) return false;
    if (filterTab === 'settled' && (hasDebit || hasCredit)) return false;

    if (!isDateInRange(row.date, startDate, endDate)) return false;

    if (!searchQ.trim()) return true;
    const lower = searchQ.toLowerCase();
    return (
      row.customerName?.toLowerCase().includes(lower) ||
      row.contactNumber?.toLowerCase().includes(lower) ||
      row.customerAddress?.toLowerCase().includes(lower) ||
      row.reference?.toLowerCase().includes(lower) ||
      row.details?.toLowerCase().includes(lower)
    );
  });

  const totalDebitRemaining = unifiedRows.reduce((s, r) => s + r.debitRemaining, 0);
  const totalCreditRemaining = unifiedRows.reduce((s, r) => s + r.creditRemaining, 0);
  const netMarketBalance = totalDebitRemaining - totalCreditRemaining;

  // Build printable lists for both open Debit Remaining & open Credit Remaining
  const openDebitRows = unifiedRows
    .filter((r) => r.debitRemaining > 0)
    .map((r) => ({
      _id: r.key,
      customerName: r.customerName,
      contactNumber: r.contactNumber,
      reference: r.reference,
      details: r.details,
      date: r.date,
      amountDue: r.debitRemaining,
    }));

  const openCreditRows = unifiedRows
    .filter((r) => r.creditRemaining > 0)
    .map((r) => ({
      _id: r.key,
      customerName: r.customerName,
      contactNumber: r.contactNumber,
      reference: r.reference,
      details: r.details,
      date: r.date,
      creditType:
        r.storeCreditRemaining > 0 && r.shopPayable > 0
          ? 'Store Credit + Change Payable'
          : r.storeCreditRemaining > 0
          ? 'Store Credit (Exchange)'
          : 'Change / Refund Payable',
      creditAmount: r.creditRemaining,
    }));

  return (
    <div className="w-full max-w-7xl mx-auto">
      {/* Header */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 18,
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          borderLeft: '5px solid #0f172a',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#0369a1', background: '#e0f2fe', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <NotebookTabs size={12} /> Credit &amp; Debit Register
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold" style={{ margin: 0 }}>
            Customer Ledger
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            Track every customer&apos;s Debit Remaining (owes shop) and Credit Remaining (store credit / shop payable) together.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() =>
              setPrintModal({
                open: true,
                type: 'ledger_all',
                data: { debits: openDebitRows, credits: openCreditRows },
              })
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '10px 18px',
              borderRadius: 9,
              border: 'none',
              background: '#0284c7',
              color: '#ffffff',
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(2, 132, 199, 0.25)',
            }}
          >
            <Printer size={15} /> Print Dues &amp; Credits List
          </button>
          <button className="btn-primary" style={{ gap: 6 }} onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> New Debit Entry
          </button>
        </div>
      </div>

      {/* 3 Summary Cards: Debit Remaining | Credit Remaining | Net Market Position */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-5">
        <div className="glass-card" style={{ padding: '16px 20px', borderLeft: '4px solid #ef4444' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>
            <ArrowDownLeft size={14} color="#dc2626" /> Debit Remaining (Customer Owes Us)
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>{fmt(totalDebitRemaining)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
            {unifiedRows.filter((r) => r.debitRemaining > 0).length} account(s) pending in market
          </div>
        </div>

        <div className="glass-card" style={{ padding: '16px 20px', borderLeft: '4px solid #0284c7' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--color-ash)', fontWeight: 700, textTransform: 'uppercase' }}>
            <ArrowUpRight size={14} color="#0284c7" /> Credit Remaining (On Customer Name)
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, color: '#0369a1', marginTop: 4 }}>{fmt(totalCreditRemaining)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
            {unifiedRows.filter((r) => r.creditRemaining > 0).length} customer(s) holding exchange credit / change due
          </div>
        </div>

        <div className="glass-card" style={{ padding: '16px 20px', background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>
            <Coins size={14} color="#bef264" /> Net Market Position
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, color: netMarketBalance >= 0 ? '#bef264' : '#7dd3fc', marginTop: 4 }}>
            {fmt(Math.abs(netMarketBalance))}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            {netMarketBalance >= 0 ? 'Net receivable from market' : 'Net credit held by customers'}
          </div>
        </div>
      </div>

      {/* Add Manual Debt Form */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            className="glass-card"
            style={{ padding: 24, marginBottom: 18, border: '1px solid rgba(101,163,13,0.25)' }}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <span style={{ fontWeight: 700 }}>Record Manual Customer Debit / Unpaid Delivery</span>
              <button onClick={() => setShowForm(false)} className="btn-ghost" style={{ padding: 6 }}><X size={16} /></button>
            </div>
            <form onSubmit={handleAddDebt}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                <div>
                  <label className="input-label">Customer Name *</label>
                  <input className="input-field" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} required />
                </div>
                <div>
                  <label className="input-label">Contact Number</label>
                  <input className="input-field" value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} />
                </div>
                <div>
                  <label className="input-label">Debit Amount Due (₹) *</label>
                  <input className="input-field" type="number" value={form.amountDue} onChange={(e) => setForm({ ...form, amountDue: e.target.value })} required />
                </div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label className="input-label">Items Delivered / Note</label>
                  <input className="input-field" placeholder="e.g. 50 bags cement, TMT bars" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
              </div>
              <div style={{ marginTop: 18, display: 'flex', gap: 12 }}>
                <button type="submit" className="btn-primary">Save Record</button>
                <button type="button" className="btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search & Filter Bar */}
      <div className="glass-card" style={{ padding: 14, marginBottom: 16 }}>
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center mb-3">
          <div className="relative flex-1">
            <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#65a30d' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 38, paddingRight: searchQ ? 34 : 12, background: 'var(--color-surface)' }}
              placeholder="Search by customer name, phone, bill #, or item details..."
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

          <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {[
              { key: 'open', label: 'All Open Balances' },
              { key: 'debit', label: 'Debit Remaining (Owes Us)' },
              { key: 'credit', label: 'Credit Remaining (Customer Credit)' },
              { key: 'settled', label: 'Settled' },
              { key: 'all', label: 'Everything' },
            ].map((tab) => {
              const active = filterTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterTab(tab.key)}
                  style={{
                    padding: '6px 12px',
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

      {/* MOBILE VIEW: Ledger Cards */}
      <div className="block md:hidden space-y-3">
        {!loading && filteredRows.length === 0 && (
          <div className="glass-card p-8 text-center" style={{ color: 'var(--color-ash)' }}>
            <NotebookTabs size={36} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
            No customer credit or debit entries match this filter.
          </div>
        )}

        {!loading && filteredRows.map((row) => (
          <div
            key={row.key}
            className="glass-card p-4"
            style={{
              borderLeft: row.creditRemaining > 0 ? '4px solid #0284c7' : row.debitRemaining > 0 ? '4px solid #ef4444' : '4px solid #22c55e',
            }}
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <User size={14} color="#65a30d" /> {row.customerName}
                </div>
                {row.contactNumber && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Phone size={11} /> {row.contactNumber}
                  </div>
                )}
                {row.customerAddress && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <MapPin size={11} /> {row.customerAddress}
                  </div>
                )}
                <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)', marginTop: 2 }}>
                  <span style={{ fontFamily: row.kind === 'sale' ? 'monospace' : 'inherit', fontWeight: 700 }}>{row.reference}</span> · {new Date(row.date).toLocaleDateString('en-IN')}
                </div>
              </div>
              <span className={`badge ${row.creditRemaining > 0 ? 'badge-blue' : row.debitRemaining > 0 ? 'badge-red' : 'badge-green'}`}>
                {row.status}
              </span>
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--color-dark-muted)', marginBottom: 10 }}>{row.details}</div>

            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl mb-3" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
              <div>
                <div style={{ fontSize: '0.64rem', fontWeight: 700, color: 'var(--color-ash)' }}>DEBIT REMAINING</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 800, color: row.debitRemaining > 0 ? '#dc2626' : 'var(--color-ash)' }}>
                  {row.debitRemaining > 0 ? fmt(row.debitRemaining) : '—'}
                </div>
              </div>
              <div className="text-right">
                <div style={{ fontSize: '0.64rem', fontWeight: 700, color: 'var(--color-ash)' }}>CREDIT REMAINING</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 800, color: row.creditRemaining > 0 ? '#0369a1' : 'var(--color-ash)' }}>
                  {row.creditRemaining > 0 ? fmt(row.creditRemaining) : '—'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {row.kind === 'debt' && row.debitRemaining > 0 && (
                <button type="button" onClick={() => openPaymentModal('debt', row)} className="btn-primary flex-1 justify-center" style={{ padding: '7px 10px', fontSize: '0.76rem' }}>
                  Collect Payment
                </button>
              )}
              {row.kind === 'sale' && row.debitRemaining > 0 && (
                <button type="button" onClick={() => openPaymentModal('sale_due', row)} className="btn-primary flex-1 justify-center" style={{ padding: '7px 10px', fontSize: '0.76rem' }}>
                  Collect Due
                </button>
              )}
              {row.kind === 'sale' && row.storeCreditRemaining > 0 && (
                <Link to={`/admin/sales/new?creditSaleId=${row._id}`} className="btn-primary flex-1 justify-center" style={{ padding: '7px 10px', fontSize: '0.76rem', background: '#0284c7', color: '#ffffff' }}>
                  Redeem Credit
                </Link>
              )}
              {row.kind === 'sale' && row.shopPayable > 0 && (
                <button type="button" onClick={() => openPaymentModal('sale_payable', row)} className="btn-outline flex-1 justify-center" style={{ padding: '7px 10px', fontSize: '0.76rem' }}>
                  Pay Customer
                </button>
              )}
              <button
                type="button"
                onClick={() => setPrintModal({ open: true, type: row.kind === 'debt' ? 'ledger' : 'sale', data: row.raw })}
                className="btn-outline"
                style={{ padding: '7px 12px', fontSize: '0.76rem', gap: 4 }}
              >
                <Printer size={13} /> Print
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* DESKTOP VIEW: Combined Credit & Debit Table */}
      <motion.div className="glass-card hidden md:block" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer Name</th>
                <th>Source / Bill #</th>
                <th>Details</th>
                <th>Debit Remaining</th>
                <th>Credit Remaining</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!loading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 60, color: 'var(--color-ash)' }}>
                    <NotebookTabs size={36} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No customer credit or debit balances found.
                  </td>
                </tr>
              )}
              {!loading && filteredRows.map((row) => {
                const isSettled = row.debitRemaining <= 0 && row.creditRemaining <= 0;
                return (
                  <tr key={row.key} style={{ opacity: isSettled ? 0.6 : 1 }}>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)', whiteSpace: 'nowrap' }}>
                      {new Date(row.date).toLocaleDateString('en-IN')}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--color-dark)' }}>{row.customerName}</div>
                      {row.contactNumber && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>{row.contactNumber}</div>
                      )}
                      {row.customerAddress && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', maxWidth: 180, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={row.customerAddress}>
                          {row.customerAddress}
                        </div>
                      )}
                    </td>
                    <td>
                      {row.kind === 'sale' ? (
                        <span className="badge badge-blue" style={{ fontFamily: 'monospace', fontSize: '0.72rem', gap: 4 }}>
                          <Receipt size={11} /> {row.reference}
                        </span>
                      ) : (
                        <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>Manual Ledger</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--color-dark-muted)', maxWidth: 220 }}>{row.details}</td>
                    <td>
                      {row.debitRemaining > 0 ? (
                        <span style={{ fontWeight: 800, color: '#dc2626', fontSize: '0.95rem' }}>
                          {fmt(row.debitRemaining)}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-ash)' }}>—</span>
                      )}
                    </td>
                    <td>
                      {row.creditRemaining > 0 ? (
                        <div>
                          <span style={{ fontWeight: 800, color: '#0369a1', fontSize: '0.95rem' }}>
                            {fmt(row.creditRemaining)}
                          </span>
                          {row.storeCreditRemaining > 0 && row.shopPayable > 0 && (
                            <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)' }}>
                              Store: {fmt(row.storeCreditRemaining)} · Cash Due: {fmt(row.shopPayable)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--color-ash)' }}>—</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${row.creditRemaining > 0 ? 'badge-blue' : row.debitRemaining > 0 ? 'badge-red' : 'badge-green'}`}>
                        {row.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {row.kind === 'debt' && row.debitRemaining > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal('debt', row)}
                            className="btn-primary"
                            style={{ padding: '5px 11px', fontSize: '0.74rem', background: '#2563eb', color: '#fff' }}
                          >
                            Collect Due
                          </button>
                        )}
                        {row.kind === 'sale' && row.debitRemaining > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal('sale_due', row)}
                            className="btn-primary"
                            style={{ padding: '5px 11px', fontSize: '0.74rem', background: '#2563eb', color: '#fff' }}
                          >
                            Collect Due
                          </button>
                        )}
                        {row.kind === 'sale' && row.storeCreditRemaining > 0 && (
                          <Link
                            to={`/admin/sales/new?creditSaleId=${row._id}`}
                            className="btn-primary"
                            style={{ padding: '5px 11px', fontSize: '0.74rem', background: '#0284c7', color: '#fff' }}
                          >
                            Redeem Credit
                          </Link>
                        )}
                        {row.kind === 'sale' && row.shopPayable > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal('sale_payable', row)}
                            className="btn-outline"
                            style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                          >
                            Pay Customer
                          </button>
                        )}
                        {isSettled && (
                          <span style={{ fontSize: '0.76rem', color: '#15803d', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Check size={13} /> Settled
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintModal({ open: true, type: row.kind === 'debt' ? 'ledger' : 'sale', data: row.raw })}
                          className="btn-outline"
                          style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                          title="Print 80mm Slip / Bill"
                        >
                          <Printer size={13} /> Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Settlement / Collect Payment Modal */}
      {paymentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 420, padding: 26 }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: 6 }}>
              {paymentModal.kind === 'sale_payable' ? 'Pay Customer Balance' : 'Collect Customer Debit'}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--color-ash)', marginBottom: 18 }}>
              Customer: <strong>{paymentModal.row.customerName}</strong> ({paymentModal.row.reference})
              <br />
              Remaining Balance:{' '}
              <strong style={{ color: paymentModal.kind === 'sale_payable' ? '#0369a1' : '#dc2626' }}>
                {fmt(
                  paymentModal.kind === 'debt'
                    ? paymentModal.row.debitRemaining
                    : paymentModal.kind === 'sale_due'
                    ? paymentModal.row.debitRemaining
                    : paymentModal.row.shopPayable
                )}
              </strong>
            </p>
            <form onSubmit={handleRecordPayment}>
              <div style={{ marginBottom: 12 }}>
                <label className="input-label">Amount (₹) *</label>
                <input
                  className="input-field"
                  type="number"
                  min="1"
                  step="0.01"
                  max={
                    paymentModal.kind === 'debt'
                      ? paymentModal.row.debitRemaining
                      : paymentModal.kind === 'sale_due'
                      ? paymentModal.row.debitRemaining
                      : paymentModal.row.shopPayable
                  }
                  value={paymentForm.amountPaid}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amountPaid: e.target.value })}
                  required
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label className="input-label">Payment Mode</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {['Cash', 'UPI'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentForm((f) => ({ ...f, paymentMode: m }))}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        border: paymentForm.paymentMode === m ? '1.5px solid var(--color-dark)' : '1px solid var(--color-border)',
                        background: paymentForm.paymentMode === m ? 'var(--color-dark)' : 'var(--color-surface)',
                        color: paymentForm.paymentMode === m ? '#ffffff' : 'var(--color-dark-muted)',
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {paymentForm.paymentMode === 'Cash' && (
                <div style={{ marginBottom: 12 }}>
                  <CashBoxSelector
                    value={paymentForm.cashBox || 'owner'}
                    onChange={(box) => setPaymentForm((f) => ({ ...f, cashBox: box }))}
                    label={paymentModal.kind === 'sale_payable' ? 'Pay Cash From' : 'Cash Received In'}
                  />
                </div>
              )}

              <div style={{ marginBottom: 18 }}>
                <label className="input-label">Note (Optional)</label>
                <input
                  className="input-field"
                  placeholder="e.g. Paid via UPI / Cash"
                  value={paymentForm.note}
                  onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn-primary" style={{ flex: 1, justifyContent: 'center' }}>Confirm</button>
                <button type="button" className="btn-ghost" onClick={() => setPaymentModal(null)} style={{ flex: 1 }}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Modal */}
      <ThermalPrintModal
        isOpen={printModal.open}
        onClose={() => setPrintModal({ open: false, type: 'ledger', data: null })}
        type={printModal.type}
        data={printModal.data}
      />
    </div>
  );
}
