import express from 'express';
import Cashflow from '../models/model.cashflow.js';
import Sale from '../models/model.sale.js';
import Purchase from '../models/model.purchase.js';
import Debt from '../models/model.debt.js';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();
router.use(authMiddleware);

const normalizeCashBox = (val) => (val === 'manager' ? 'manager' : 'owner');

function buildDateRange(dateStr, startDate, endDate, showAll) {
  if (showAll === 'true') return null;

  if (startDate || endDate) {
    const range = {};
    if (startDate) {
      const s = new Date(startDate);
      s.setHours(0, 0, 0, 0);
      range.$gte = s;
    }
    if (endDate) {
      const e = new Date(endDate);
      e.setHours(23, 59, 59, 999);
      range.$lte = e;
    }
    return range;
  }

  // Single day (defaults to today)
  const target = dateStr ? new Date(dateStr) : new Date();
  const start = new Date(target);
  start.setHours(0, 0, 0, 0);
  const end = new Date(target);
  end.setHours(23, 59, 59, 999);
  return { $gte: start, $lte: end };
}

function getDisplayType({ rawType, cashBox, direction }) {
  if (rawType === 'Cash Adjustment') return 'Adjustment';
  if (cashBox === 'manager') {
    return direction === 'out' ? 'Manager Cash Out' : 'Manager Cash In';
  }
  return direction === 'out' ? 'Owner Cash Out' : 'Owner Cash In';
}

async function collectCashflowEntries(range) {
  const cashflowQuery = range ? { entryDate: range } : {};
  const saleQuery = range ? { saleDate: range } : {};
  const purchaseQuery = range ? { purchaseDate: range } : {};

  const [manualEntries, sales, purchases, debts] = await Promise.all([
    Cashflow.find(cashflowQuery).sort({ entryDate: -1, createdAt: -1 }).lean(),
    Sale.find(saleQuery).select('invoiceNumber customerName amountPaid paymentMode cashBox saleDate createdAt').sort({ saleDate: -1 }).lean(),
    Purchase.find(purchaseQuery).select('purchaseNumber supplierName amountPaid paymentMode cashBox purchaseDate createdAt').sort({ purchaseDate: -1 }).lean(),
    Debt.find({ 'history.0': { $exists: true } }).select('customerName description history updatedAt').lean(),
  ]);

  const entries = [];

  // 1. Manual entries (Owner/Manager Cash In & Out, Adjustments, plus legacy Cash Deposit/Withdraw mapped to Owner)
  for (const m of manualEntries) {
    const cashBox = normalizeCashBox(m.cashBox);
    const isAdjustment = m.type === 'Cash Adjustment';
    entries.push({
      _id: m._id,
      source: isAdjustment ? 'adjustment' : 'manual',
      rawType: m.type,
      type: getDisplayType({ rawType: m.type, cashBox, direction: m.direction }),
      cashBox,
      direction: m.direction,
      isAdjustment,
      previousBalance: m.previousBalance ?? null,
      countedBalance: m.countedBalance ?? null,
      amount: Number(m.amount || 0),
      title: m.title || m.type,
      category: m.category || 'general',
      workerName: m.workerName || '',
      attendanceType: m.attendanceType || '',
      note: m.note || '',
      date: m.entryDate || m.createdAt,
      isManual: true,
    });
  }

  // 2. Auto Cash Sales -> Cash In to selected box (track UPI/non-cash separately)
  let nonCashSales = 0;
  for (const s of sales) {
    const paid = Number(s.amountPaid || 0);
    if (paid <= 0) continue;

    if (s.paymentMode === 'Cash') {
      const cashBox = normalizeCashBox(s.cashBox);
      entries.push({
        _id: `sale-${s._id}`,
        source: 'sale',
        refId: s._id,
        refNumber: s.invoiceNumber,
        rawType: 'Cash In',
        type: cashBox === 'manager' ? 'Manager Cash In' : 'Owner Cash In',
        cashBox,
        direction: 'in',
        isAdjustment: false,
        amount: paid,
        title: `Cash Sale (${s.invoiceNumber})`,
        note: s.customerName ? `Customer: ${s.customerName}` : 'Walk-in Customer',
        date: s.saleDate || s.createdAt,
        isManual: false,
      });
    } else {
      nonCashSales += paid;
    }
  }

  // 3. Auto Cash Purchases -> Cash Out from selected box
  for (const p of purchases) {
    const paid = Number(p.amountPaid || 0);
    if (paid <= 0) continue;

    if (p.paymentMode === 'Cash') {
      const cashBox = normalizeCashBox(p.cashBox);
      entries.push({
        _id: `purchase-${p._id}`,
        source: 'purchase',
        refId: p._id,
        refNumber: p.purchaseNumber,
        rawType: 'Cash Out',
        type: cashBox === 'manager' ? 'Manager Cash Out' : 'Owner Cash Out',
        cashBox,
        direction: 'out',
        isAdjustment: false,
        amount: paid,
        title: `Cash Purchase (${p.purchaseNumber})`,
        note: p.supplierName ? `Supplier: ${p.supplierName}` : '',
        date: p.purchaseDate || p.createdAt,
        isManual: false,
      });
    }
  }

  // 4. Auto Cash Debt Collections -> Cash In to selected box
  for (const d of debts) {
    for (const h of d.history || []) {
      const amt = Number(h.amountPaid || 0);
      if (amt <= 0) continue;
      const hDate = new Date(h.date || d.updatedAt);
      if (range) {
        if (range.$gte && hDate < range.$gte) continue;
        if (range.$lte && hDate > range.$lte) continue;
      }
      if (h.paymentMode && h.paymentMode !== 'Cash') continue;
      if (!h.paymentMode && /upi|bank|neft|rtgs|imps|cheque|online|gpay|phonepe|paytm/i.test(h.note || '')) {
        continue;
      }
      const cashBox = normalizeCashBox(h.cashBox);
      entries.push({
        _id: `debt-${d._id}-${h._id || hDate.getTime()}`,
        source: 'ledger',
        refId: d._id,
        rawType: 'Cash In',
        type: cashBox === 'manager' ? 'Manager Cash In' : 'Owner Cash In',
        cashBox,
        direction: 'in',
        isAdjustment: false,
        amount: amt,
        title: `Ledger Recovery (${d.customerName})`,
        note: h.note || d.description || '',
        date: hDate,
        isManual: false,
      });
    }
  }

  entries.sort((a, b) => new Date(b.date) - new Date(a.date));
  return { entries, nonCashSales };
}

function summarizeEntries(entries, nonCashSales = 0) {
  const summary = {
    ownerIn: 0,
    ownerOut: 0,
    ownerAdjustmentNet: 0,
    ownerNet: 0,
    managerIn: 0,
    managerOut: 0,
    managerAdjustmentNet: 0,
    managerNet: 0,
    cashIn: 0,
    cashOut: 0,
    totalIn: 0,
    totalOut: 0,
    netBalance: 0,
    nonCashSales,
    workerWages: 0,
    permanentPaid: [],
    counts: {
      all: entries.length,
      'Owner Cash In': 0,
      'Owner Cash Out': 0,
      'Manager Cash In': 0,
      'Manager Cash Out': 0,
      'Adjustment': 0,
      'Worker Wages': 0,
    },
  };

  for (const item of entries) {
    const signed = item.direction === 'in' ? item.amount : -item.amount;

    if (item.isAdjustment) {
      if (item.cashBox === 'manager') {
        summary.managerAdjustmentNet += signed;
      } else {
        summary.ownerAdjustmentNet += signed;
      }
    } else if (item.cashBox === 'manager') {
      if (item.direction === 'in') summary.managerIn += item.amount;
      else summary.managerOut += item.amount;
    } else {
      if (item.direction === 'in') summary.ownerIn += item.amount;
      else summary.ownerOut += item.amount;
    }

    if (item.direction === 'in') summary.totalIn += item.amount;
    else summary.totalOut += item.amount;

    if (item.category === 'worker_permanent' || item.category === 'worker_temporary') {
      summary.workerWages += item.amount;
      summary.counts['Worker Wages']++;
    }
    if (item.category === 'worker_permanent') {
      summary.permanentPaid.push({
        _id: item._id,
        attendanceType: item.attendanceType || 'Full Day',
        amount: item.amount,
        workerName: item.workerName || 'Permanent Worker',
        cashBox: item.cashBox,
      });
    }

    if (summary.counts[item.type] !== undefined) {
      summary.counts[item.type]++;
    }
  }

  summary.ownerIn = Number(summary.ownerIn.toFixed(2));
  summary.ownerOut = Number(summary.ownerOut.toFixed(2));
  summary.ownerAdjustmentNet = Number(summary.ownerAdjustmentNet.toFixed(2));
  summary.ownerNet = Number((summary.ownerIn - summary.ownerOut + summary.ownerAdjustmentNet).toFixed(2));

  summary.managerIn = Number(summary.managerIn.toFixed(2));
  summary.managerOut = Number(summary.managerOut.toFixed(2));
  summary.managerAdjustmentNet = Number(summary.managerAdjustmentNet.toFixed(2));
  summary.managerNet = Number((summary.managerIn - summary.managerOut + summary.managerAdjustmentNet).toFixed(2));

  summary.totalIn = Number(summary.totalIn.toFixed(2));
  summary.totalOut = Number(summary.totalOut.toFixed(2));
  summary.netBalance = Number((summary.ownerNet + summary.managerNet).toFixed(2));
  summary.cashIn = Number((summary.ownerIn + summary.managerIn).toFixed(2));
  summary.cashOut = Number((summary.ownerOut + summary.managerOut).toFixed(2));

  return summary;
}

// GET /api/cashflow — Get daily (or range) cashflow for Owner & Manager cashboxes
router.get('/', async (req, res) => {
  try {
    const { date, startDate, endDate, all, type, cashBox } = req.query;
    const range = buildDateRange(date, startDate, endDate, all);

    const [{ entries, nonCashSales }, cumulativeData] = await Promise.all([
      collectCashflowEntries(range),
      range ? collectCashflowEntries(null) : Promise.resolve(null),
    ]);

    const summary = summarizeEntries(entries, nonCashSales);
    const cumSummary = cumulativeData ? summarizeEntries(cumulativeData.entries, cumulativeData.nonCashSales) : summary;

    summary.cumulative = {
      ownerBalance: cumSummary.ownerNet,
      managerBalance: cumSummary.managerNet,
      totalBalance: cumSummary.netBalance,
    };

    let filteredEntries = entries;
    if (cashBox === 'owner' || cashBox === 'manager') {
      filteredEntries = filteredEntries.filter((e) => e.cashBox === cashBox);
    }

    if (type === 'Worker Wages') {
      filteredEntries = filteredEntries.filter(
        (e) => e.category === 'worker_permanent' || e.category === 'worker_temporary'
      );
    } else if (type === 'Adjustment' || type === 'Cash Adjustment') {
      filteredEntries = filteredEntries.filter((e) => e.isAdjustment);
    } else if (type && type !== 'All') {
      filteredEntries = filteredEntries.filter((e) => e.type === type);
    }

    res.json({ entries: filteredEntries, summary });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load cashflow', error: err.message });
  }
});

// POST /api/cashflow — Record a manual Owner/Manager Cash In or Cash Out entry
router.post('/', async (req, res) => {
  try {
    const { type, cashBox, direction, amount, title, note, entryDate, category, workerName, attendanceType } = req.body;

    const validTypes = [
      'Owner Cash In',
      'Owner Cash Out',
      'Manager Cash In',
      'Manager Cash Out',
      'Cash In',
      'Cash Out',
      'Cash Withdraw',
      'Cash Deposit',
    ];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ message: 'Invalid cashflow type.' });
    }

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0 || isNaN(numAmount)) {
      return res.status(400).json({ message: 'Please enter a valid amount greater than 0.' });
    }

    let resolvedBox = normalizeCashBox(cashBox);
    if (type.startsWith('Manager')) resolvedBox = 'manager';
    else if (type.startsWith('Owner')) resolvedBox = 'owner';

    const isOut = type.endsWith('Out') || type === 'Cash Withdraw';
    const resolvedDir = direction === 'in' || direction === 'out' ? direction : isOut ? 'out' : 'in';
    const storedType = resolvedDir === 'out' ? 'Cash Out' : 'Cash In';

    const validCategories = ['general', 'worker_permanent', 'worker_temporary'];
    const validAttendance = ['', 'Full Day', 'Half Day', 'Temporary'];

    const entry = new Cashflow({
      type: storedType,
      cashBox: resolvedBox,
      direction: resolvedDir,
      amount: numAmount,
      title: title?.trim() || getDisplayType({ rawType: storedType, cashBox: resolvedBox, direction: resolvedDir }),
      category: validCategories.includes(category) ? category : 'general',
      workerName: workerName?.trim() || '',
      attendanceType: validAttendance.includes(attendanceType) ? attendanceType : '',
      note: note?.trim() || '',
      entryDate: entryDate ? new Date(entryDate) : new Date(),
    });

    await entry.save();
    res.status(201).json({ message: `${getDisplayType({ rawType: storedType, cashBox: resolvedBox, direction: resolvedDir })} recorded!`, entry });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save cashflow entry', error: err.message });
  }
});

// POST /api/cashflow/adjust — Adjust Owner or Manager cash balance permanently to counted physical cash
router.post('/adjust', async (req, res) => {
  try {
    const {
      cashBox = 'owner',
      countedAmount,
      scope = 'cumulative',
      startDate,
      endDate,
      entryDate,
      note = '',
    } = req.body;

    const resolvedBox = normalizeCashBox(cashBox);
    const counted = Number(countedAmount);
    if (countedAmount === '' || countedAmount === undefined || countedAmount === null || isNaN(counted) || counted < 0) {
      return res.status(400).json({ message: 'Enter a valid counted cash amount (0 or more).' });
    }

    const range =
      scope === 'period' && (startDate || endDate)
        ? buildDateRange(null, startDate, endDate, 'false')
        : null;
    const { entries, nonCashSales } = await collectCashflowEntries(range);
    const currentSummary = summarizeEntries(entries, nonCashSales);
    const currentBalance = resolvedBox === 'manager' ? currentSummary.managerNet : currentSummary.ownerNet;

    const countedRounded = Number(counted.toFixed(2));
    const diff = Number((countedRounded - currentBalance).toFixed(2));
    if (Math.abs(diff) < 0.01) {
      return res.status(400).json({ message: 'System balance already matches the counted cash amount.' });
    }

    const direction = diff > 0 ? 'in' : 'out';
    const absDiff = Math.abs(diff);
    const boxLabel = resolvedBox === 'manager' ? 'Manager Box' : 'Owner Box';
    const diffText = `${diff > 0 ? '+' : '-'}₹${absDiff.toLocaleString('en-IN')}`;

    const entry = new Cashflow({
      type: 'Cash Adjustment',
      cashBox: resolvedBox,
      direction,
      amount: absDiff,
      previousBalance: currentBalance,
      countedBalance: countedRounded,
      title: `Cash Adjustment · ${boxLabel} (${diffText})`,
      category: 'general',
      note:
        note?.trim() ||
        `Counted ₹${countedRounded.toLocaleString('en-IN')} vs System ₹${currentBalance.toLocaleString('en-IN')}`,
      entryDate: entryDate ? new Date(entryDate) : new Date(),
    });

    await entry.save();
    res.status(201).json({
      message: `${boxLabel} adjusted by ${diffText} (New balance: ₹${countedRounded.toLocaleString('en-IN')})`,
      entry,
      diff,
      previousBalance: currentBalance,
      newBalance: countedRounded,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to adjust cash balance', error: err.message });
  }
});

// DELETE /api/cashflow/:id — Delete a manual cashflow / adjustment entry
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await Cashflow.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Cashflow entry not found.' });
    res.json({ message: 'Cashflow entry deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete entry', error: err.message });
  }
});

export default router;
