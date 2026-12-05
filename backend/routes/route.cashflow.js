import express from 'express';
import Cashflow from '../models/model.cashflow.js';
import Sale from '../models/model.sale.js';
import Purchase from '../models/model.purchase.js';
import Debt from '../models/model.debt.js';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();
router.use(authMiddleware);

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

// GET /api/cashflow — Get daily (or range) cashflow including manual + auto Cash Sales, Purchases, Ledger
router.get('/', async (req, res) => {
  try {
    const { date, startDate, endDate, all, type } = req.query;
    const range = buildDateRange(date, startDate, endDate, all);

    const cashflowQuery = range ? { entryDate: range } : {};
    const saleQuery = range ? { saleDate: range } : {};
    const purchaseQuery = range ? { purchaseDate: range } : {};

    const [manualEntries, sales, purchases, debts] = await Promise.all([
      Cashflow.find(cashflowQuery).sort({ entryDate: -1, createdAt: -1 }).lean(),
      Sale.find(saleQuery).sort({ saleDate: -1 }).lean(),
      Purchase.find(purchaseQuery).sort({ purchaseDate: -1 }).lean(),
      Debt.find({ 'history.0': { $exists: true } }).lean(),
    ]);

    const entries = [];

    // 1. Manual entries (Cash In, Cash Out, Cash Withdraw, Cash Deposit)
    for (const m of manualEntries) {
      entries.push({
        _id: m._id,
        source: 'manual',
        type: m.type,
        direction: m.direction,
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

    // 2. Auto Cash Sales -> Cash In (also track non-cash UPI/Bank sales separately)
    let nonCashSales = 0;
    for (const s of sales) {
      const paid = Number(s.amountPaid || 0);
      if (paid <= 0) continue;

      if (s.paymentMode === 'Cash') {
        entries.push({
          _id: `sale-${s._id}`,
          source: 'sale',
          refId: s._id,
          refNumber: s.invoiceNumber,
          type: 'Cash In',
          direction: 'in',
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

    // 3. Auto Cash Purchases -> Cash Out
    for (const p of purchases) {
      const paid = Number(p.amountPaid || 0);
      if (paid <= 0) continue;

      if (p.paymentMode === 'Cash') {
        entries.push({
          _id: `purchase-${p._id}`,
          source: 'purchase',
          refId: p._id,
          refNumber: p.purchaseNumber,
          type: 'Cash Out',
          direction: 'out',
          amount: paid,
          title: `Cash Purchase (${p.purchaseNumber})`,
          note: p.supplierName ? `Supplier: ${p.supplierName}` : '',
          date: p.purchaseDate || p.createdAt,
          isManual: false,
        });
      }
    }

    // 4. Auto Cash Debt Collections -> Cash In
    for (const d of debts) {
      for (const h of d.history || []) {
        const amt = Number(h.amountPaid || 0);
        if (amt <= 0) continue;
        const hDate = new Date(h.date || d.updatedAt);
        if (range) {
          if (range.$gte && hDate < range.$gte) continue;
          if (range.$lte && hDate > range.$lte) continue;
        }
        // Skip explicitly non-cash notes (UPI/Bank/Cheque)
        if (/upi|bank|neft|rtgs|imps|cheque|online|gpay|phonepe|paytm/i.test(h.note || '')) {
          continue;
        }
        entries.push({
          _id: `debt-${d._id}-${h._id || hDate.getTime()}`,
          source: 'ledger',
          refId: d._id,
          type: 'Cash In',
          direction: 'in',
          amount: amt,
          title: `Ledger Recovery (${d.customerName})`,
          note: h.note || d.description || '',
          date: hDate,
          isManual: false,
        });
      }
    }

    // Sort newest first
    entries.sort((a, b) => new Date(b.date) - new Date(a.date));

    // Calculate summary totals across ALL 4 types before type filter
    const summary = {
      cashIn: 0,
      cashOut: 0,
      cashDeposit: 0,
      cashWithdraw: 0,
      totalIn: 0,
      totalOut: 0,
      netBalance: 0,
      nonCashSales,
      workerWages: 0,
      permanentPaid: [],
      counts: {
        all: entries.length,
        'Cash In': 0,
        'Cash Out': 0,
        'Cash Deposit': 0,
        'Cash Withdraw': 0,
        'Worker Wages': 0,
      },
    };

    for (const item of entries) {
      if (item.type === 'Cash In') summary.cashIn += item.amount;
      if (item.type === 'Cash Out') summary.cashOut += item.amount;
      if (item.type === 'Cash Deposit') summary.cashDeposit += item.amount;
      if (item.type === 'Cash Withdraw') summary.cashWithdraw += item.amount;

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
        });
      }

      if (summary.counts[item.type] !== undefined) {
        summary.counts[item.type]++;
      }
    }
    summary.netBalance = summary.totalIn - summary.totalOut;

    const filteredEntries = type === 'Worker Wages'
      ? entries.filter((e) => e.category === 'worker_permanent' || e.category === 'worker_temporary')
      : type && type !== 'All'
      ? entries.filter((e) => e.type === type)
      : entries;

    res.json({ entries: filteredEntries, summary });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load cashflow', error: err.message });
  }
});

// POST /api/cashflow — Record a manual Cash In / Cash Out / Cash Withdraw / Cash Deposit entry
router.post('/', async (req, res) => {
  try {
    const { type, direction, amount, title, note, entryDate, category, workerName, attendanceType } = req.body;

    const validTypes = ['Cash In', 'Cash Out', 'Cash Withdraw', 'Cash Deposit'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ message: 'Invalid cashflow type.' });
    }

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0 || isNaN(numAmount)) {
      return res.status(400).json({ message: 'Please enter a valid amount greater than 0.' });
    }

    const defaultDir = (type === 'Cash In' || type === 'Cash Deposit') ? 'in' : 'out';
    const resolvedDir = direction === 'in' || direction === 'out' ? direction : defaultDir;
    const validCategories = ['general', 'worker_permanent', 'worker_temporary'];
    const validAttendance = ['', 'Full Day', 'Half Day', 'Temporary'];

    const entry = new Cashflow({
      type,
      direction: resolvedDir,
      amount: numAmount,
      title: title?.trim() || type,
      category: validCategories.includes(category) ? category : 'general',
      workerName: workerName?.trim() || '',
      attendanceType: validAttendance.includes(attendanceType) ? attendanceType : '',
      note: note?.trim() || '',
      entryDate: entryDate ? new Date(entryDate) : new Date(),
    });

    await entry.save();
    res.status(201).json({ message: `${type} recorded!`, entry });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save cashflow entry', error: err.message });
  }
});

// DELETE /api/cashflow/:id — Delete a manual cashflow entry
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
