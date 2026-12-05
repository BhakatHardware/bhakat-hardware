import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Wallet, ArrowDownLeft, ArrowUpRight, Landmark, Banknote,
  Plus, Trash2, Printer, Calendar, X, RefreshCw, UserCheck, Users, Sun, Clock, CheckCircle2, Edit3
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const getTodayInputValue = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getYesterdayInputValue = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const TYPE_META = {
  'Cash In': {
    color: '#16a34a',
    bg: '#dcfce7',
    defaultDir: 'in',
    icon: ArrowDownLeft,
    hint: 'Money received into counter',
    presets: ['Counter Cash Received', 'Scrap / Misc Income', 'Customer Advance', 'Other Cash In'],
  },
  'Cash Out': {
    color: '#dc2626',
    bg: '#fee2e2',
    defaultDir: 'out',
    icon: ArrowUpRight,
    hint: 'Shop expenses & cash paid out',
    presets: ['Tea & Snacks', 'Labor / Unloading', 'Transport / Auto', 'Electricity / Recharge', 'Shop Supplies'],
  },
  'Cash Deposit': {
    color: '#2563eb',
    bg: '#dbeafe',
    defaultDir: 'in',
    icon: Banknote,
    hint: 'Cash added to counter drawer (or bank deposit)',
    presets: ['Opening Cash Float', 'Owner Cash Added', 'Change / Coins Added', 'Bank Deposit'],
  },
  'Cash Withdraw': {
    color: '#d97706',
    bg: '#fef3c7',
    defaultDir: 'out',
    icon: Landmark,
    hint: 'Cash taken out by owner / to bank',
    presets: ['Owner Cash Withdraw', 'Bank Deposit Transfer', 'Home Expense', 'Safe Locker Transfer'],
  },
};

const WORKER_CONFIG_KEY = 'bhakat_worker_config';
const TEMP_WORKERS_KEY = 'bhakat_temp_workers';

const loadWorkerConfig = () => {
  try {
    const raw = localStorage.getItem(WORKER_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: parsed.name || 'Permanent Worker',
        fullDayRate: Number(parsed.fullDayRate) || 300,
        halfDayRate: Number(parsed.halfDayRate) || 250,
      };
    }
  } catch { /* ignore */ }
  return { name: 'Permanent Worker', fullDayRate: 300, halfDayRate: 250 };
};

const loadTempWorkerNames = () => {
  try {
    const raw = localStorage.getItem(TEMP_WORKERS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch { /* ignore */ }
  return ['Loading Helper', 'Unloading Labor'];
};

export default function DailyCashflow() {
  const [selectedDate, setSelectedDate] = useState(getTodayInputValue);
  const [showAllDays, setShowAllDays] = useState(false);
  const [activeTab, setActiveTab] = useState('All');
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState({
    cashIn: 0,
    cashOut: 0,
    cashDeposit: 0,
    cashWithdraw: 0,
    totalIn: 0,
    totalOut: 0,
    netBalance: 0,
    nonCashSales: 0,
    workerWages: 0,
    permanentPaid: [],
    counts: { all: 0, 'Cash In': 0, 'Cash Out': 0, 'Cash Deposit': 0, 'Cash Withdraw': 0, 'Worker Wages': 0 },
  });
  const [loading, setLoading] = useState(true);

  // Worker Wages State
  const [workerConfig, setWorkerConfig] = useState(loadWorkerConfig);
  const [editingWorker, setEditingWorker] = useState(false);
  const [payingWorker, setPayingWorker] = useState(false);
  const [tempWorkersList, setTempWorkersList] = useState(loadTempWorkerNames);
  const [tempForm, setTempForm] = useState({ workerName: '', amount: '', note: '' });
  const [savingTemp, setSavingTemp] = useState(false);

  // Add Entry Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    type: 'Cash In',
    direction: 'in',
    amount: '',
    title: '',
    note: '',
    entryDate: getTodayInputValue(),
  });

  // Print Modal
  const [printOpen, setPrintOpen] = useState(false);

  const fetchCashflow = async () => {
    setLoading(true);
    try {
      const params = {};
      if (showAllDays) {
        params.all = 'true';
      } else if (selectedDate) {
        params.date = selectedDate;
      }
      if (activeTab !== 'All') {
        params.type = activeTab;
      }
      const res = await axios.get('/api/cashflow', { params });
      setEntries(res.data.entries || []);
      if (res.data.summary) setSummary(res.data.summary);
    } catch {
      toast.error('Failed to load daily cashflow.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCashflow();
  }, [selectedDate, showAllDays, activeTab]);

  const openEntryModal = (type) => {
    const meta = TYPE_META[type];
    setForm({
      type,
      direction: meta.defaultDir,
      amount: '',
      title: '',
      note: '',
      entryDate: showAllDays ? getTodayInputValue() : selectedDate,
    });
    setModalOpen(true);
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) {
      return toast.error('Enter an amount greater than 0.');
    }
    setSaving(true);
    try {
      await axios.post('/api/cashflow', {
        type: form.type,
        direction: form.direction,
        amount: Number(form.amount),
        title: form.title || form.type,
        note: form.note,
        entryDate: form.entryDate ? new Date(`${form.entryDate}T12:00:00`).toISOString() : new Date().toISOString(),
      });
      toast.success(`${form.type} saved!`);
      setModalOpen(false);
      fetchCashflow();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entry) => {
    if (!entry.isManual) return;
    if (!window.confirm(`Delete "${entry.title}" (${fmt(entry.amount)})?`)) return;
    try {
      await axios.delete(`/api/cashflow/${entry._id}`);
      toast.success('Entry deleted.');
      fetchCashflow();
    } catch {
      toast.error('Failed to delete entry.');
    }
  };

  const targetWageDateIso = () => {
    const d = showAllDays ? getTodayInputValue() : selectedDate;
    return d ? new Date(`${d}T12:00:00`).toISOString() : new Date().toISOString();
  };

  const handleSaveWorkerConfig = (e) => {
    e.preventDefault();
    const next = {
      name: workerConfig.name?.trim() || 'Permanent Worker',
      fullDayRate: Number(workerConfig.fullDayRate) || 300,
      halfDayRate: Number(workerConfig.halfDayRate) || 250,
    };
    setWorkerConfig(next);
    try {
      localStorage.setItem(WORKER_CONFIG_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
    setEditingWorker(false);
    toast.success('Permanent worker settings saved!');
  };

  const handlePayPermanentWorker = async (attendanceType) => {
    const rate = attendanceType === 'Full Day' ? Number(workerConfig.fullDayRate || 300) : Number(workerConfig.halfDayRate || 250);
    const workerName = workerConfig.name?.trim() || 'Permanent Worker';

    const existingList = summary.permanentPaid || [];
    if (!showAllDays && existingList.length > 0) {
      const prev = existingList[0];
      const ok = window.confirm(
        `${workerName} is already marked paid (${prev.attendanceType} · ${fmt(prev.amount)}) for this date.\nRecord another ${attendanceType} (${fmt(rate)}) payment?`
      );
      if (!ok) return;
    }

    setPayingWorker(true);
    try {
      await axios.post('/api/cashflow', {
        type: 'Cash Out',
        direction: 'out',
        amount: rate,
        title: `${workerName} (${attendanceType})`,
        category: 'worker_permanent',
        workerName,
        attendanceType,
        note: `Permanent worker daily wage - ${attendanceType}`,
        entryDate: targetWageDateIso(),
      });
      toast.success(`Paid ${workerName} (${attendanceType}: ${fmt(rate)})`);
      fetchCashflow();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record worker payment.');
    } finally {
      setPayingWorker(false);
    }
  };

  const handlePayTempWorker = async (e) => {
    e.preventDefault();
    const wName = tempForm.workerName.trim();
    const amt = Number(tempForm.amount);
    if (!wName) return toast.error('Enter temporary worker name.');
    if (!amt || amt <= 0) return toast.error('Enter a valid amount paid.');

    setSavingTemp(true);
    try {
      await axios.post('/api/cashflow', {
        type: 'Cash Out',
        direction: 'out',
        amount: amt,
        title: `Temp Worker: ${wName}`,
        category: 'worker_temporary',
        workerName: wName,
        attendanceType: 'Temporary',
        note: tempForm.note.trim() || 'Temporary worker wage',
        entryDate: targetWageDateIso(),
      });
      // Remember this temporary worker name for quick 1-tap selection next time
      const updated = [wName, ...tempWorkersList.filter((n) => n.toLowerCase() !== wName.toLowerCase())].slice(0, 6);
      setTempWorkersList(updated);
      try {
        localStorage.setItem(TEMP_WORKERS_KEY, JSON.stringify(updated));
      } catch { /* ignore */ }

      toast.success(`Paid temp worker ${wName} (${fmt(amt)})`);
      setTempForm({ workerName: '', amount: '', note: '' });
      fetchCashflow();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record temporary worker payout.');
    } finally {
      setSavingTemp(false);
    }
  };

  const dateLabel = showAllDays
    ? 'All Time Cashflow'
    : selectedDate === getTodayInputValue()
    ? `Today (${new Date(selectedDate).toLocaleDateString('en-IN')})`
    : new Date(selectedDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const currentMeta = TYPE_META[form.type] || TYPE_META['Cash In'];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-lime-dark)', background: 'rgba(101,163,13,0.1)', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
            <Wallet size={13} /> Counter Cash Register
          </div>
          <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 4 }}>Daily Cashflow</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>
            Track Cash In, Cash Out, Cash Deposit & Cash Withdraw — synced with Cash Sales, Purchases & Ledger.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" onClick={fetchCashflow} className="btn-ghost" style={{ gap: 6 }} title="Refresh">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="btn-outline"
            style={{ gap: 6 }}
          >
            <Printer size={15} /> Print Cashflow (USB)
          </button>
        </div>
      </div>

      {/* 4 Quick Action Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 16 }}>
        {Object.entries(TYPE_META).map(([typeName, meta]) => {
          const Icon = meta.icon;
          return (
            <button
              key={typeName}
              type="button"
              onClick={() => openEntryModal(typeName)}
              className="glass-card"
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                textAlign: 'left',
                border: `1px solid ${meta.color}33`,
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              }}
              onMouseOver={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = '0 8px 20px rgba(15,23,42,0.08)';
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <div style={{ width: 40, height: 40, borderRadius: 10, background: meta.bg, color: meta.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-dark)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Plus size={14} color={meta.color} /> {typeName}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>{meta.hint}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 14, marginBottom: 20 }}>
        <div className="glass-card" style={{ padding: '16px 18px', borderLeft: `4px solid ${summary.netBalance >= 0 ? '#16a34a' : '#dc2626'}` }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', fontWeight: 600 }}>Net Cash Balance</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: summary.netBalance >= 0 ? '#16a34a' : '#dc2626', marginTop: 4 }}>
            {fmt(summary.netBalance)}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', marginTop: 2 }}>Cash in Drawer ({dateLabel})</div>
        </div>

        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', fontWeight: 600 }}>Cash In (+)</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#16a34a', marginTop: 4 }}>{fmt(summary.cashIn)}</div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', marginTop: 2 }}>{summary.counts['Cash In']} entries</div>
        </div>

        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', fontWeight: 600 }}>Cash Out (-)</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>{fmt(summary.cashOut)}</div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', marginTop: 2 }}>{summary.counts['Cash Out']} entries</div>
        </div>

        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', fontWeight: 600 }}>Cash Deposit</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', marginTop: 4 }}>{fmt(summary.cashDeposit)}</div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', marginTop: 2 }}>{summary.counts['Cash Deposit']} entries</div>
        </div>

        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', fontWeight: 600 }}>Cash Withdraw</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>{fmt(summary.cashWithdraw)}</div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', marginTop: 2 }}>{summary.counts['Cash Withdraw']} entries</div>
        </div>
      </div>

      {/* Worker Daily Wages Section (Permanent + Temporary Workers) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginBottom: 20 }}>
        {/* Permanent Worker Quick Wage */}
        <div className="glass-card" style={{ padding: '16px 18px', borderLeft: '4px solid #7c3aed' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 36, height: 36, borderRadius: 9, background: '#ede9fe', color: '#6d28d9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <UserCheck size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--color-dark)' }}>
                  {workerConfig.name}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                  Permanent Daily Wage · Deducts from Cash Out
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingWorker((v) => !v)}
              className="btn-ghost"
              style={{ padding: '4px 8px', fontSize: '0.72rem', gap: 4 }}
              title="Edit worker name or rates"
            >
              <Edit3 size={12} /> {editingWorker ? 'Close' : 'Edit'}
            </button>
          </div>

          {editingWorker ? (
            <form onSubmit={handleSaveWorkerConfig} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', marginBottom: 10 }}>
              <div style={{ flex: '1 1 130px' }}>
                <label className="input-label" style={{ fontSize: '0.7rem' }}>Name</label>
                <input
                  className="input-field"
                  value={workerConfig.name}
                  onChange={(e) => setWorkerConfig((c) => ({ ...c, name: e.target.value }))}
                  style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                />
              </div>
              <div style={{ flex: '1 1 80px' }}>
                <label className="input-label" style={{ fontSize: '0.7rem' }}>Full (₹)</label>
                <input
                  className="input-field"
                  type="number"
                  min="1"
                  value={workerConfig.fullDayRate}
                  onChange={(e) => setWorkerConfig((c) => ({ ...c, fullDayRate: e.target.value }))}
                  style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                />
              </div>
              <div style={{ flex: '1 1 80px' }}>
                <label className="input-label" style={{ fontSize: '0.7rem' }}>Half (₹)</label>
                <input
                  className="input-field"
                  type="number"
                  min="1"
                  value={workerConfig.halfDayRate}
                  onChange={(e) => setWorkerConfig((c) => ({ ...c, halfDayRate: e.target.value }))}
                  style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                />
              </div>
              <button type="submit" className="btn-primary" style={{ padding: '7px 14px', fontSize: '0.78rem' }}>
                Save
              </button>
            </form>
          ) : (
            <>
              {!showAllDays && (summary.permanentPaid || []).length > 0 && (
                <div style={{
                  marginBottom: 10,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  color: '#15803d',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}>
                  <CheckCircle2 size={14} />
                  <span>
                    Paid for {selectedDate === getTodayInputValue() ? 'today' : selectedDate}:{' '}
                    {(summary.permanentPaid || []).map((p) => `${p.attendanceType} (${fmt(p.amount)})`).join(' + ')}
                  </span>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  disabled={payingWorker}
                  onClick={() => handlePayPermanentWorker('Full Day')}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1.5px solid #16a34a44',
                    background: '#f0fdf4',
                    color: '#15803d',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Sun size={15} /> Full Day · {fmt(workerConfig.fullDayRate)}
                </button>
                <button
                  type="button"
                  disabled={payingWorker}
                  onClick={() => handlePayPermanentWorker('Half Day')}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1.5px solid #d9770644',
                    background: '#fffbeb',
                    color: '#b45309',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Clock size={15} /> Half Day · {fmt(workerConfig.halfDayRate)}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Temporary / Casual Workers Quick Payout */}
        <div className="glass-card" style={{ padding: '16px 18px', borderLeft: '4px solid #0d9488' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 36, height: 36, borderRadius: 9, background: '#ccfbf1', color: '#0f766e', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Users size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--color-dark)' }}>
                  Temporary Workers
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                  Called as needed · Quick Cash Out entry
                </div>
              </div>
            </div>
            {summary.workerWages > 0 && (
              <span className="badge" style={{ background: '#ede9fe', color: '#6d28d9', fontSize: '0.72rem', fontWeight: 700 }}>
                Total Wages: {fmt(summary.workerWages)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {tempWorkersList.map((nameChip) => (
              <button
                key={nameChip}
                type="button"
                onClick={() => setTempForm((f) => ({ ...f, workerName: nameChip }))}
                style={{
                  padding: '2px 9px',
                  borderRadius: 999,
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  border: '1px solid var(--color-border)',
                  background: tempForm.workerName === nameChip ? '#ccfbf1' : 'var(--color-surface)',
                  color: tempForm.workerName === nameChip ? '#0f766e' : 'var(--color-dark-muted)',
                  cursor: 'pointer',
                }}
              >
                {nameChip}
              </button>
            ))}
          </div>

          <form onSubmit={handlePayTempWorker} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              className="input-field"
              placeholder="Worker name *"
              value={tempForm.workerName}
              onChange={(e) => setTempForm((f) => ({ ...f, workerName: e.target.value }))}
              style={{ flex: '1.3 1 130px', padding: '7px 10px', fontSize: '0.82rem' }}
            />
            <input
              className="input-field"
              type="number"
              min="1"
              step="1"
              placeholder="₹ Paid *"
              value={tempForm.amount}
              onChange={(e) => setTempForm((f) => ({ ...f, amount: e.target.value }))}
              style={{ flex: '0.8 1 85px', padding: '7px 10px', fontSize: '0.82rem' }}
            />
            <input
              className="input-field"
              placeholder="Work note"
              value={tempForm.note}
              onChange={(e) => setTempForm((f) => ({ ...f, note: e.target.value }))}
              style={{ flex: '1 1 110px', padding: '7px 10px', fontSize: '0.82rem' }}
            />
            <button
              type="submit"
              disabled={savingTemp}
              className="btn-primary"
              style={{ padding: '8px 16px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
            >
              {savingTemp ? '...' : 'Pay'}
            </button>
          </form>
        </div>
      </div>

      {/* Date Filter + Type Filter Tabs */}
      <div className="glass-card" style={{ padding: 16, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        {/* Type Filter Pills */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['All', 'Cash In', 'Cash Out', 'Cash Deposit', 'Cash Withdraw', 'Worker Wages'].map((tab) => {
            const active = activeTab === tab;
            const count = tab === 'All' ? summary.counts.all : summary.counts[tab];
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '6px 13px',
                  borderRadius: 999,
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active ? '1px solid var(--color-dark)' : '1px solid var(--color-border)',
                  background: active ? 'var(--color-dark)' : '#ffffff',
                  color: active ? '#ffffff' : 'var(--color-dark-muted)',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab} ({count ?? 0})
              </button>
            );
          })}
        </div>

        {/* Date Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { setShowAllDays(false); setSelectedDate(getTodayInputValue()); }}
            className={!showAllDays && selectedDate === getTodayInputValue() ? 'btn-primary' : 'btn-outline'}
            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => { setShowAllDays(false); setSelectedDate(getYesterdayInputValue()); }}
            className={!showAllDays && selectedDate === getYesterdayInputValue() ? 'btn-primary' : 'btn-outline'}
            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
          >
            Yesterday
          </button>
          <button
            type="button"
            onClick={() => setShowAllDays((v) => !v)}
            className={showAllDays ? 'btn-primary' : 'btn-outline'}
            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
          >
            All Days
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={15} color="var(--color-ash)" />
            <input
              type="date"
              className="input-field"
              value={selectedDate}
              onChange={(e) => { setShowAllDays(false); setSelectedDate(e.target.value); }}
              style={{ width: 'auto', padding: '5px 10px', fontSize: '0.8rem' }}
            />
          </div>
        </div>
      </div>

      {/* Non-cash UPI sales info strip */}
      {summary.nonCashSales > 0 && (
        <div style={{ marginBottom: 14, padding: '8px 14px', borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.8rem', color: '#1e40af', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>Note: Online / UPI / Non-Cash sales for {dateLabel} are tracked separately and not added to physical drawer cash.</span>
          <strong>UPI / Non-Cash Sales: {fmt(summary.nonCashSales)}</strong>
        </div>
      )}

      {/* Listed Cashflow Table */}
      <motion.div className="glass-card" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Time / Date</th>
                <th>Type</th>
                <th>Source</th>
                <th>Particulars & Note</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && Array(4).fill(0).map((_, i) => (
                <tr key={i}>{Array(6).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 14, width: '80%' }} /></td>)}</tr>
              ))}
              {!loading && entries.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 56, color: 'var(--color-ash)' }}>
                    <Wallet size={38} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No cashflow entries found for {dateLabel}. Use the buttons above to record Cash In, Cash Out, Deposit or Withdraw.
                  </td>
                </tr>
              )}
              {!loading && entries.map((entry) => {
                const meta = TYPE_META[entry.type] || TYPE_META['Cash In'];
                const isIn = entry.direction === 'in';
                return (
                  <tr key={entry._id}>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)', whiteSpace: 'nowrap' }}>
                      {new Date(entry.date).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: meta.bg,
                          color: meta.color,
                          fontWeight: 700,
                          fontSize: '0.72rem',
                        }}
                      >
                        {entry.type}
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>
                        {entry.source === 'sale'
                          ? 'Auto · Sale'
                          : entry.source === 'purchase'
                          ? 'Auto · Purchase'
                          : entry.source === 'ledger'
                          ? 'Auto · Ledger'
                          : 'Manual'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <span style={{ fontWeight: 600, color: 'var(--color-dark)', fontSize: '0.875rem' }}>{entry.title}</span>
                        {entry.category === 'worker_permanent' && (
                          <span className="badge" style={{ background: '#ede9fe', color: '#6d28d9', fontSize: '0.66rem', fontWeight: 700 }}>
                            Permanent · {entry.attendanceType || 'Wage'}
                          </span>
                        )}
                        {entry.category === 'worker_temporary' && (
                          <span className="badge" style={{ background: '#ccfbf1', color: '#0f766e', fontSize: '0.66rem', fontWeight: 700 }}>
                            Temp Worker
                          </span>
                        )}
                      </div>
                      {entry.note && <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>{entry.note}</div>}
                    </td>
                    <td style={{ fontWeight: 800, fontSize: '0.95rem', color: isIn ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                      {isIn ? '+' : '-'}{fmt(entry.amount)}
                    </td>
                    <td>
                      {entry.isManual ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry)}
                          className="btn-ghost"
                          style={{ padding: 6, color: '#ef4444' }}
                          title="Delete manual entry"
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Auto-synced</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Add Cashflow Entry Modal */}
      <AnimatePresence>
        {modalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 480, padding: 26 }}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: currentMeta.color }}>
                    Record {form.type}
                  </h2>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>{currentMeta.hint}</div>
                </div>
                <button type="button" onClick={() => setModalOpen(false)} className="btn-ghost" style={{ padding: 6 }}>
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveEntry}>
                {/* Type switcher */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 14 }}>
                  {Object.keys(TYPE_META).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, type: t, direction: TYPE_META[t].defaultDir }))}
                      style={{
                        padding: '7px 6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        borderRadius: 8,
                        cursor: 'pointer',
                        border: form.type === t ? `1.5px solid ${TYPE_META[t].color}` : '1px solid var(--color-border)',
                        background: form.type === t ? TYPE_META[t].bg : '#ffffff',
                        color: form.type === t ? TYPE_META[t].color : 'var(--color-ash)',
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* Quick presets */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                  {currentMeta.presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, title: preset }))}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontSize: '0.72rem',
                        border: '1px solid var(--color-border)',
                        background: form.title === preset ? 'var(--color-lime-light)' : 'var(--color-surface)',
                        color: 'var(--color-dark)',
                        cursor: 'pointer',
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label className="input-label">Amount (₹) *</label>
                    <input
                      className="input-field"
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="0.00"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      required
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="input-label">Date</label>
                    <input
                      className="input-field"
                      type="date"
                      value={form.entryDate}
                      onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label className="input-label">Title / Particulars</label>
                  <input
                    className="input-field"
                    placeholder={`e.g. ${currentMeta.presets[0]}`}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label className="input-label">Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="Additional details..."
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
                </div>

                {/* Cash drawer balance effect selector */}
                <div style={{ marginBottom: 18, padding: '8px 12px', background: 'var(--color-surface)', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--color-ash)', fontWeight: 600 }}>Cash Drawer Effect:</span>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', color: '#16a34a', fontWeight: 700 }}>
                      <input type="radio" checked={form.direction === 'in'} onChange={() => setForm({ ...form, direction: 'in' })} />
                      + Adds Cash
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', color: '#dc2626', fontWeight: 700 }}>
                      <input type="radio" checked={form.direction === 'out'} onChange={() => setForm({ ...form, direction: 'out' })} />
                      - Deducts Cash
                    </label>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" disabled={saving} className="btn-primary" style={{ flex: 1 }}>
                    {saving ? 'Saving...' : `Save ${form.type}`}
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setModalOpen(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Print Daily Cashflow Modal (ATPOS HL-300 80mm USB) */}
      <ThermalPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        type="cashflow"
        data={{ summary, entries, dateLabel }}
      />
    </div>
  );
}
