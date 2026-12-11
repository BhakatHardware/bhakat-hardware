import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Wallet, ArrowDownLeft, ArrowUpRight, SlidersHorizontal,
  Plus, Trash2, Printer, X, RefreshCw, UserCheck, Users, Sun, Clock, CheckCircle2, Edit3, Crown
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import CashBoxSelector from '../../components/common/CashBoxSelector';
import DateRangeFilter, { getDatePresetRange } from '../../components/common/DateRangeFilter';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const getTodayInputValue = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const QUICK_ACTION_TYPES = {
  'Owner Cash In': {
    cashBox: 'owner',
    color: '#16a34a',
    bg: '#dcfce7',
    defaultDir: 'in',
    icon: ArrowDownLeft,
    hint: 'Add cash to Owner box',
    presets: ['Opening Cash Float', 'Owner Cash Added', 'Counter Cash In', 'Other Cash In'],
  },
  'Owner Cash Out': {
    cashBox: 'owner',
    color: '#dc2626',
    bg: '#fee2e2',
    defaultDir: 'out',
    icon: ArrowUpRight,
    hint: 'Expense / Owner withdrawal',
    presets: ['Owner Cash Withdraw', 'Tea & Snacks', 'Labor / Unloading', 'Bank Deposit', 'Home Expense'],
  },
  'Manager Cash In': {
    cashBox: 'manager',
    color: '#2563eb',
    bg: '#dbeafe',
    defaultDir: 'in',
    icon: ArrowDownLeft,
    hint: 'Add cash to Manager box',
    presets: ['Manager Opening Float', 'Received From Owner', 'Counter Cash In', 'Misc Cash In'],
  },
  'Manager Cash Out': {
    cashBox: 'manager',
    color: '#d97706',
    bg: '#fef3c7',
    defaultDir: 'out',
    icon: ArrowUpRight,
    hint: 'Manager expense / handover',
    presets: ['Shop Expense', 'Tempo / Auto Fare', 'Labor / Unloading', 'Handover to Owner'],
  },
};

const DISPLAY_BADGES = {
  ...QUICK_ACTION_TYPES,
  Adjustment: {
    color: '#6d28d9',
    bg: '#ede9fe',
    defaultDir: 'in',
    icon: SlidersHorizontal,
    hint: 'Cash balance reconciliation',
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
  const initialToday = getDatePresetRange('today');
  const [startDate, setStartDate] = useState(initialToday.startDate);
  const [endDate, setEndDate] = useState(initialToday.endDate);
  const [boxFilter, setBoxFilter] = useState('all'); // 'all' | 'owner' | 'manager'
  const [activeTab, setActiveTab] = useState('All');
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState({
    ownerIn: 0,
    ownerOut: 0,
    ownerAdjustmentNet: 0,
    ownerNet: 0,
    managerIn: 0,
    managerOut: 0,
    managerAdjustmentNet: 0,
    managerNet: 0,
    totalIn: 0,
    totalOut: 0,
    netBalance: 0,
    nonCashSales: 0,
    workerWages: 0,
    permanentPaid: [],
    cumulative: { ownerBalance: 0, managerBalance: 0, totalBalance: 0 },
    counts: {
      all: 0,
      'Owner Cash In': 0,
      'Owner Cash Out': 0,
      'Manager Cash In': 0,
      'Manager Cash Out': 0,
      Adjustment: 0,
      'Worker Wages': 0,
    },
  });
  const [loading, setLoading] = useState(true);

  // Worker Wages State
  const [workerCashBox, setWorkerCashBox] = useState('owner');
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
    type: 'Owner Cash In',
    cashBox: 'owner',
    direction: 'in',
    amount: '',
    title: '',
    note: '',
    entryDate: getTodayInputValue(),
  });

  // Cash Balance Adjustment Modal
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustBox, setAdjustBox] = useState('owner');
  const [adjustScope, setAdjustScope] = useState('cumulative'); // 'cumulative' | 'period'
  const [countedCash, setCountedCash] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustDate, setAdjustDate] = useState(getTodayInputValue());
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Print Modal
  const [printOpen, setPrintOpen] = useState(false);

  const fetchCashflow = async () => {
    setLoading(true);
    try {
      const params = {};
      if (!startDate && !endDate) {
        params.all = 'true';
      } else {
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
      }
      if (boxFilter !== 'all') {
        params.cashBox = boxFilter;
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
  }, [startDate, endDate, activeTab, boxFilter]);

  const openEntryModal = (type) => {
    const meta = QUICK_ACTION_TYPES[type] || QUICK_ACTION_TYPES['Owner Cash In'];
    setForm({
      type,
      cashBox: meta.cashBox,
      direction: meta.defaultDir,
      amount: '',
      title: '',
      note: '',
      entryDate: startDate && startDate === endDate ? startDate : getTodayInputValue(),
    });
    setModalOpen(true);
  };

  const openAdjustModal = (targetBox = 'owner') => {
    setAdjustBox(targetBox === 'manager' ? 'manager' : 'owner');
    setAdjustScope('cumulative');
    setCountedCash('');
    setAdjustNote('');
    setAdjustDate(startDate && startDate === endDate ? startDate : getTodayInputValue());
    setAdjustOpen(true);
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
        cashBox: form.cashBox,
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

  const adjustCumBalance =
    adjustBox === 'manager'
      ? Number(summary.cumulative?.managerBalance ?? summary.managerNet ?? 0)
      : Number(summary.cumulative?.ownerBalance ?? summary.ownerNet ?? 0);
  const adjustPeriodBalance =
    adjustBox === 'manager' ? Number(summary.managerNet ?? 0) : Number(summary.ownerNet ?? 0);
  const showScopeToggle =
    Boolean(startDate || endDate) && Math.abs(adjustCumBalance - adjustPeriodBalance) > 0.009;
  const activeSystemBalance = adjustScope === 'period' && showScopeToggle ? adjustPeriodBalance : adjustCumBalance;
  const countedNum = countedCash !== '' && !isNaN(Number(countedCash)) ? Number(countedCash) : null;
  const adjustDiff = countedNum !== null ? Number((countedNum - activeSystemBalance).toFixed(2)) : null;

  const handleSaveAdjustment = async (e) => {
    e.preventDefault();
    if (countedCash === '' || isNaN(Number(countedCash)) || Number(countedCash) < 0) {
      return toast.error('Enter a valid counted cash amount (0 or higher).');
    }
    if (adjustDiff === null || Math.abs(adjustDiff) < 0.01) {
      return toast.error('System balance already matches the counted cash amount.');
    }
    setSavingAdjust(true);
    try {
      const res = await axios.post('/api/cashflow/adjust', {
        cashBox: adjustBox,
        countedAmount: Number(countedCash),
        scope: showScopeToggle ? adjustScope : 'cumulative',
        startDate: showScopeToggle && adjustScope === 'period' ? startDate : undefined,
        endDate: showScopeToggle && adjustScope === 'period' ? endDate : undefined,
        entryDate: adjustDate ? new Date(`${adjustDate}T12:00:00`).toISOString() : new Date().toISOString(),
        note: adjustNote,
      });
      toast.success(res.data?.message || 'Cash balance adjusted!');
      setAdjustOpen(false);
      fetchCashflow();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to adjust cash balance.');
    } finally {
      setSavingAdjust(false);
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

  const isSingleDaySelected = Boolean(startDate && startDate === endDate);

  const targetWageDateIso = () => {
    const d = isSingleDaySelected ? startDate : getTodayInputValue();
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
    if (isSingleDaySelected && existingList.length > 0) {
      const prev = existingList[0];
      const ok = window.confirm(
        `${workerName} is already marked paid (${prev.attendanceType} · ${fmt(prev.amount)}) for this date.\nRecord another ${attendanceType} (${fmt(rate)}) payment?`
      );
      if (!ok) return;
    }

    setPayingWorker(true);
    try {
      await axios.post('/api/cashflow', {
        type: workerCashBox === 'manager' ? 'Manager Cash Out' : 'Owner Cash Out',
        cashBox: workerCashBox,
        direction: 'out',
        amount: rate,
        title: `${workerName} (${attendanceType})`,
        category: 'worker_permanent',
        workerName,
        attendanceType,
        note: `Permanent worker daily wage (${workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'})`,
        entryDate: targetWageDateIso(),
      });
      toast.success(`Paid ${workerName} from ${workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'} (${fmt(rate)})`);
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
        type: workerCashBox === 'manager' ? 'Manager Cash Out' : 'Owner Cash Out',
        cashBox: workerCashBox,
        direction: 'out',
        amount: amt,
        title: `Temp Worker: ${wName}`,
        category: 'worker_temporary',
        workerName: wName,
        attendanceType: 'Temporary',
        note: tempForm.note.trim() || `Temporary worker wage (${workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'})`,
        entryDate: targetWageDateIso(),
      });
      const updated = [wName, ...tempWorkersList.filter((n) => n.toLowerCase() !== wName.toLowerCase())].slice(0, 6);
      setTempWorkersList(updated);
      try {
        localStorage.setItem(TEMP_WORKERS_KEY, JSON.stringify(updated));
      } catch { /* ignore */ }

      toast.success(`Paid temp worker ${wName} from ${workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'} (${fmt(amt)})`);
      setTempForm({ workerName: '', amount: '', note: '' });
      fetchCashflow();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record temporary worker payout.');
    } finally {
      setSavingTemp(false);
    }
  };

  const dateLabel =
    !startDate && !endDate
      ? 'All Time Cashflow'
      : startDate === endDate && startDate === getTodayInputValue()
      ? `Today (${new Date(startDate).toLocaleDateString('en-IN')})`
      : startDate === endDate
      ? new Date(startDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : `${startDate ? new Date(startDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Start'} - ${endDate ? new Date(endDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Now'}`;

  const currentMeta = QUICK_ACTION_TYPES[form.type] || QUICK_ACTION_TYPES['Owner Cash In'];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-lime-dark)', background: 'rgba(101,163,13,0.1)', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
            <Wallet size={13} /> Dual Counter Cash Register
          </div>
          <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 4 }}>Daily Cashflow</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>
            Track Owner &amp; Manager Cashboxes separately — synced with Cash Sales, Purchases, Ledger &amp; Cash Adjustments.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => openAdjustModal('owner')}
            className="btn-outline"
            style={{ gap: 6, borderColor: '#7c3aed55', color: '#6d28d9', background: '#f5f3ff' }}
            title="Count cash physically & permanently update Owner or Manager cash balance"
          >
            <SlidersHorizontal size={14} /> Adjust Cash
          </button>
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

      {/* 4 Quick Action Buttons + Small Adjust Cash Action */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16, alignItems: 'stretch' }}>
        <div style={{ flex: '1 1 680px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
          {Object.entries(QUICK_ACTION_TYPES).map(([typeName, meta]) => {
            const Icon = meta.icon;
            return (
              <button
                key={typeName}
                type="button"
                onClick={() => openEntryModal(typeName)}
                className="glass-card"
                style={{
                  padding: '13px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 11,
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
                <div style={{ width: 38, height: 38, borderRadius: 10, background: meta.bg, color: meta.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon size={19} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-dark)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Plus size={13} color={meta.color} /> {typeName}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)' }}>{meta.hint}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Small Cash Adjustment Button alongside the 4 Quick Actions */}
        <button
          type="button"
          onClick={() => openAdjustModal('owner')}
          className="glass-card"
          style={{
            flex: '0 0 auto',
            minWidth: 138,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            cursor: 'pointer',
            background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)',
            border: '1.5px solid #c4b5fd',
            color: '#5b21b6',
          }}
          title="Enter counted physical cash to adjust Owner or Manager box permanently"
        >
          <SlidersHorizontal size={18} />
          <span style={{ fontWeight: 800, fontSize: '0.78rem' }}>Adjust Cash</span>
          <span style={{ fontSize: '0.65rem', color: '#6d28d9' }}>Count &amp; Set</span>
        </button>
      </div>

      {/* Cashbox Summary Cards: Owner Box, Manager Box, Total Shop Cash */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14, marginBottom: 20 }}>
        {/* Owner Cashbox */}
        <div className="glass-card" style={{ padding: '16px 18px', borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5, textTransform: 'uppercase' }}>
              <Crown size={13} /> Owner Cashbox Balance
            </span>
            <button
              type="button"
              onClick={() => openAdjustModal('owner')}
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                border: '1px solid #c4b5fd',
                background: '#f5f3ff',
                color: '#6d28d9',
                fontSize: '0.67rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Adjust
            </button>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: (summary.cumulative?.ownerBalance ?? summary.ownerNet) >= 0 ? '#15803d' : '#dc2626', marginTop: 4 }}>
            {fmt(summary.cumulative?.ownerBalance ?? summary.ownerNet)}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)', marginTop: 3 }}>
            {dateLabel}: <b style={{ color: '#16a34a' }}>+{fmt(summary.ownerIn)}</b> in ·{' '}
            <b style={{ color: '#dc2626' }}>-{fmt(summary.ownerOut)}</b> out
            {summary.ownerAdjustmentNet !== 0 && (
              <> · Adj <b style={{ color: '#6d28d9' }}>{summary.ownerAdjustmentNet > 0 ? '+' : '-'}{fmt(Math.abs(summary.ownerAdjustmentNet))}</b></>
            )}
          </div>
        </div>

        {/* Manager Cashbox */}
        <div className="glass-card" style={{ padding: '16px 18px', borderLeft: '4px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.75rem', color: '#1d4ed8', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5, textTransform: 'uppercase' }}>
              <UserCheck size={13} /> Manager Cashbox Balance
            </span>
            <button
              type="button"
              onClick={() => openAdjustModal('manager')}
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                border: '1px solid #c4b5fd',
                background: '#f5f3ff',
                color: '#6d28d9',
                fontSize: '0.67rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Adjust
            </button>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: (summary.cumulative?.managerBalance ?? summary.managerNet) >= 0 ? '#1d4ed8' : '#dc2626', marginTop: 4 }}>
            {fmt(summary.cumulative?.managerBalance ?? summary.managerNet)}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)', marginTop: 3 }}>
            {dateLabel}: <b style={{ color: '#2563eb' }}>+{fmt(summary.managerIn)}</b> in ·{' '}
            <b style={{ color: '#d97706' }}>-{fmt(summary.managerOut)}</b> out
            {summary.managerAdjustmentNet !== 0 && (
              <> · Adj <b style={{ color: '#6d28d9' }}>{summary.managerAdjustmentNet > 0 ? '+' : '-'}{fmt(Math.abs(summary.managerAdjustmentNet))}</b></>
            )}
          </div>
        </div>

        {/* Combined Total Balance */}
        <div className="glass-card" style={{ padding: '16px 18px', background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>
            Total Shop Cash (Owner + Manager)
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#bef264', marginTop: 4 }}>
            {fmt(summary.cumulative?.totalBalance ?? summary.netBalance)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#cbd5e1', marginTop: 3 }}>
            Period Net ({dateLabel}): <b>{fmt(summary.netBalance)}</b> (Owner {fmt(summary.ownerNet)} · Mgr {fmt(summary.managerNet)})
          </div>
        </div>
      </div>

      {/* Worker Daily Wages Section (with Owner / Manager Cashbox Selector) */}
      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-dark)' }}>
          Pay Worker Wages From Cashbox:
        </div>
        <div style={{ minWidth: 230 }}>
          <CashBoxSelector value={workerCashBox} onChange={setWorkerCashBox} label="" compact />
        </div>
      </div>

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
                  Permanent Daily Wage · Deducts from {workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'}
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
              {isSingleDaySelected && (summary.permanentPaid || []).length > 0 && (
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
                    Paid for {startDate === getTodayInputValue() ? 'today' : startDate}:{' '}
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
                  Called as needed · Deducts from {workerCashBox === 'manager' ? 'Manager Box' : 'Owner Box'}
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

      {/* Date Filter + Cashbox & Type Filter Tabs */}
      <div className="glass-card" style={{ padding: 14, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Cashbox switcher + Type pills */}
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: 'All Boxes' },
              { id: 'owner', label: 'Owner Box Only' },
              { id: 'manager', label: 'Manager Box Only' },
            ].map((b) => {
              const active = boxFilter === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBoxFilter(b.id)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 8,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: active ? '1.5px solid #2563eb' : '1px solid var(--color-border)',
                    background: active ? '#eff6ff' : 'var(--color-surface)',
                    color: active ? '#1d4ed8' : 'var(--color-dark-muted)',
                  }}
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['All', 'Owner Cash In', 'Owner Cash Out', 'Manager Cash In', 'Manager Cash Out', 'Adjustment', 'Worker Wages'].map((tab) => {
              const active = activeTab === tab;
              const count = tab === 'All' ? summary.counts?.all : summary.counts?.[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: '0.76rem',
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

      {/* Non-cash UPI sales info strip */}
      {summary.nonCashSales > 0 && (
        <div style={{ marginBottom: 14, padding: '8px 14px', borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.8rem', color: '#1e40af', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>Note: Online / UPI / Non-Cash sales for {dateLabel} are tracked separately and not added to physical cashboxes.</span>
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
                <th>Cashbox</th>
                <th>Type</th>
                <th>Source</th>
                <th>Particulars &amp; Note</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && Array(4).fill(0).map((_, i) => (
                <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 14, width: '80%' }} /></td>)}</tr>
              ))}
              {!loading && entries.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 56, color: 'var(--color-ash)' }}>
                    <Wallet size={38} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No cashflow entries found for {dateLabel}. Use the buttons above to record Owner/Manager Cash In, Cash Out, or Adjust Cash.
                  </td>
                </tr>
              )}
              {!loading && entries.map((entry) => {
                const meta = DISPLAY_BADGES[entry.type] || DISPLAY_BADGES['Owner Cash In'];
                const isIn = entry.direction === 'in';
                const isManager = entry.cashBox === 'manager';
                return (
                  <tr key={entry._id} style={entry.isAdjustment ? { background: '#faf5ff' } : undefined}>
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
                          background: isManager ? '#dbeafe' : '#dcfce7',
                          color: isManager ? '#1d4ed8' : '#15803d',
                          fontWeight: 700,
                          fontSize: '0.7rem',
                        }}
                      >
                        {isManager ? 'Manager Box' : 'Owner Box'}
                      </span>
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
                          : entry.source === 'adjustment'
                          ? 'Adjustment'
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

      {/* Add Cashflow Entry Modal (Owner / Manager Cash In & Out) */}
      <AnimatePresence>
        {modalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 500, padding: 26 }}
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
                {/* 4 Action Type Switcher */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, marginBottom: 14 }}>
                  {Object.keys(QUICK_ACTION_TYPES).map((t) => {
                    const meta = QUICK_ACTION_TYPES[t];
                    const active = form.type === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            type: t,
                            cashBox: meta.cashBox,
                            direction: meta.defaultDir,
                          }))
                        }
                        style={{
                          padding: '8px 8px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          borderRadius: 8,
                          cursor: 'pointer',
                          border: active ? `1.5px solid ${meta.color}` : '1px solid var(--color-border)',
                          background: active ? meta.bg : '#ffffff',
                          color: active ? meta.color : 'var(--color-ash)',
                        }}
                      >
                        {t}
                      </button>
                    );
                  })}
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

                <div style={{ marginBottom: 16 }}>
                  <label className="input-label">Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="Additional details..."
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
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

      {/* Cash Balance Manual Adjustment Modal */}
      <AnimatePresence>
        {adjustOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', zIndex: 105, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <motion.div
              className="glass-card"
              style={{ width: '100%', maxWidth: 460, padding: 26 }}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#5b21b6', display: 'flex', alignItems: 'center', gap: 7 }}>
                    <SlidersHorizontal size={18} /> Adjust Cash Balance
                  </h2>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                    Enter the actual cash you counted — difference saves as an Adjustment transaction.
                  </div>
                </div>
                <button type="button" onClick={() => setAdjustOpen(false)} className="btn-ghost" style={{ padding: 6 }}>
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveAdjustment}>
                <div style={{ marginBottom: 12 }}>
                  <CashBoxSelector value={adjustBox} onChange={setAdjustBox} label="Select Cashbox to Adjust" />
                </div>

                {showScopeToggle && (
                  <div style={{ marginBottom: 12 }}>
                    <label className="input-label" style={{ fontSize: '0.72rem' }}>Balance Reference</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setAdjustScope('cumulative')}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 8,
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: adjustScope === 'cumulative' ? '1.5px solid #6d28d9' : '1px solid var(--color-border)',
                          background: adjustScope === 'cumulative' ? '#f5f3ff' : 'var(--color-surface)',
                          color: adjustScope === 'cumulative' ? '#5b21b6' : 'var(--color-dark-muted)',
                        }}
                      >
                        Total Box ({fmt(adjustCumBalance)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustScope('period')}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 8,
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: adjustScope === 'period' ? '1.5px solid #6d28d9' : '1px solid var(--color-border)',
                          background: adjustScope === 'period' ? '#f5f3ff' : 'var(--color-surface)',
                          color: adjustScope === 'period' ? '#5b21b6' : 'var(--color-dark-muted)',
                        }}
                      >
                        Selected Period ({fmt(adjustPeriodBalance)})
                      </button>
                    </div>
                  </div>
                )}

                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-dark-muted)' }}>
                    System {adjustBox === 'manager' ? 'Manager' : 'Owner'} Balance:
                  </span>
                  <strong style={{ fontSize: '1.08rem', color: 'var(--color-dark)' }}>{fmt(activeSystemBalance)}</strong>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label className="input-label">Actual Counted Cash (₹) *</label>
                    <input
                      className="input-field"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder={String(activeSystemBalance)}
                      value={countedCash}
                      onChange={(e) => setCountedCash(e.target.value)}
                      required
                      autoFocus
                      style={{ fontWeight: 800, fontSize: '1rem' }}
                    />
                  </div>
                  <div>
                    <label className="input-label">Adjustment Date</label>
                    <input
                      className="input-field"
                      type="date"
                      value={adjustDate}
                      onChange={(e) => setAdjustDate(e.target.value)}
                    />
                  </div>
                </div>

                {adjustDiff !== null && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      marginBottom: 12,
                      background: adjustDiff > 0 ? '#f0fdf4' : adjustDiff < 0 ? '#fef2f2' : '#f8fafc',
                      border: adjustDiff > 0 ? '1px solid #86efac' : adjustDiff < 0 ? '1px solid #fecaca' : '1px solid var(--color-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: adjustDiff > 0 ? '#15803d' : adjustDiff < 0 ? '#dc2626' : 'var(--color-ash)' }}>
                      {adjustDiff > 0
                        ? 'Excess Cash (Adds Adjustment)'
                        : adjustDiff < 0
                        ? 'Short Cash (Deducts Adjustment)'
                        : 'Matches System Balance'}
                    </span>
                    <strong style={{ fontSize: '1.08rem', color: adjustDiff > 0 ? '#15803d' : adjustDiff < 0 ? '#dc2626' : 'var(--color-dark)' }}>
                      {adjustDiff > 0 ? `+${fmt(adjustDiff)}` : adjustDiff < 0 ? `-${fmt(Math.abs(adjustDiff))}` : '₹0'}
                    </strong>
                  </div>
                )}

                <div style={{ marginBottom: 16 }}>
                  <label className="input-label">Reason / Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="e.g. Evening physical cash count"
                    value={adjustNote}
                    onChange={(e) => setAdjustNote(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="submit"
                    disabled={savingAdjust || adjustDiff === null || Math.abs(adjustDiff) < 0.01}
                    className="btn-primary"
                    style={{ flex: 1, background: '#6d28d9', color: '#ffffff' }}
                  >
                    {savingAdjust ? 'Updating...' : 'Update Cash Permanently'}
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setAdjustOpen(false)}>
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
