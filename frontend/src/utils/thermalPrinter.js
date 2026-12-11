import axios from 'axios';

/**
 * USB-Only Direct Thermal Receipt Printer Utility
 * Built for: ATPOS HL-300 80mm (3-Inch) USB Thermal Receipt Printer (ESC/POS + Auto Cutter)
 *
 * Prints raw ESC/POS bytes directly to USB with ZERO browser print dialog (no A4 dialog):
 * 1. Primary: Local Windows USB Spooler (POST /api/printer/usb -> Win32 RAW write)
 * 2. Fallback: Chrome WebUSB (navigator.usb -> USB Printer OUT endpoint)
 */

const SETTINGS_KEY = 'bh_printer_settings_usb_v5';
const LEGACY_KEYS = ['bh_printer_settings_usb_v4', 'bh_printer_settings_usb_v3', 'bh_printer_settings_usb_v2'];

export const DEFAULT_PRINTER_SETTINGS = {
  shopName: 'BHAKAT HARDWARE',
  tagline: 'Hardware & Building Materials',
  address: 'Jamunabali, Abash, Midnapore - 721102',
  phone: '+91 91537 60277',
  gstin: '19AMNPB6339A1Z7',
  footer: 'Thank you for your business! Visit Again.',
  paperWidth: '80mm', // '80mm' (46 chars default) | '79mm' (44 chars) | '75mm' (42 chars) | '58mm' (32 chars)
  usbPrinterName: 'auto', // 'auto' or exact Windows USB printer name
  usbMode: 'windows', // 'windows' (Windows USB Driver RAW) | 'webusb' (Chrome WebUSB)
  localBridgeUrl: 'http://localhost:5010', // Local PC print bridge when opening deployed Vercel app
  autoCut: true,
};

export const getPrinterSettings = () => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.localBridgeUrl === 'http://localhost:5000') {
        parsed.localBridgeUrl = 'http://localhost:5010';
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_PRINTER_SETTINGS, ...parsed }));
      }
      return { ...DEFAULT_PRINTER_SETTINGS, ...parsed };
    }

    // One-time migration from older settings -> carry over shop info/printer, default paper to 80mm
    for (const k of LEGACY_KEYS) {
      const legacyRaw = localStorage.getItem(k);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        const migrated = {
          ...DEFAULT_PRINTER_SETTINGS,
          ...legacy,
          localBridgeUrl:
            legacy.localBridgeUrl === 'http://localhost:5000' || !legacy.localBridgeUrl
              ? 'http://localhost:5010'
              : legacy.localBridgeUrl,
          paperWidth: legacy.paperWidth === '58mm' ? '58mm' : '80mm',
        };
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_PRINTER_SETTINGS };
};

export const savePrinterSettings = (settings) => {
  const merged = { ...DEFAULT_PRINTER_SETTINGS, ...settings };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
};

export const fmtRs = (n) => {
  const num = Number(n || 0);
  return `Rs.${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtQty = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 4 });

const fmtDate = (d) => {
  const dt = d ? new Date(d) : new Date();
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const toAscii = (str) =>
  String(str ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[•·]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ');

const padRight = (str, len) => {
  const s = toAscii(str);
  return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
};

const padLeft = (str, len) => {
  const s = toAscii(str);
  return s.length >= len ? s.slice(0, len) : ' '.repeat(len - s.length) + s;
};

// ESC/POS constants
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

class EscPosBuilder {
  constructor(charsPerLine = 48, autoCut = true) {
    this.charsPerLine = charsPerLine;
    this.autoCut = autoCut;
    this.bytes = [ESC, 0x40, ESC, 0x33, 48]; // ESC @ Init + generous 48-dot line spacing (24-dot Font A + 24-dot gap)
  }

  raw(arr) {
    for (const b of arr) this.bytes.push(b);
    return this;
  }

  align(mode) {
    const map = { left: 0, center: 1, right: 2 };
    return this.raw([ESC, 0x61, map[mode] ?? 0]);
  }

  bold(on) {
    return this.raw([ESC, 0x45, on ? 1 : 0]);
  }

  size(scale = 'normal') {
    const map = { normal: 0x00, tall: 0x01, wide: 0x10, large: 0x11 };
    // Tall/Large chars are 48 dots high; scale ESC 3 spacing so consecutive lines never touch or overlap
    const spacingMap = { normal: 48, tall: 72, wide: 48, large: 76 };
    return this.raw([
      GS, 0x21, map[scale] ?? 0x00,
      ESC, 0x33, spacingMap[scale] ?? 48,
    ]);
  }

  text(str) {
    const clean = toAscii(str);
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i));
    }
    return this;
  }

  line(str = '') {
    return this.text(str).raw([LF]);
  }

  hr(char = '-') {
    return this.line(char.repeat(this.charsPerLine));
  }

  section(title) {
    return this.line().bold(true).wrapText(title).bold(false);
  }

  row(left, right) {
    const l = toAscii(left).trim();
    const r = toAscii(right).trim();
    if (l.length + 1 + r.length <= this.charsPerLine) {
      const spaces = this.charsPerLine - l.length - r.length;
      return this.line(`${l}${' '.repeat(spaces)}${r}`);
    }

    const words = l.split(/\s+/);
    let current = '';
    const wrapped = [];
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (candidate.length <= this.charsPerLine) {
        current = candidate;
      } else {
        if (current) wrapped.push(current);
        current = w.length > this.charsPerLine ? w.slice(0, this.charsPerLine) : w;
      }
    }
    if (current) wrapped.push(current);

    for (let i = 0; i < wrapped.length - 1; i++) {
      this.line(wrapped[i]);
    }
    const last = wrapped[wrapped.length - 1] || '';
    if (last.length + 1 + r.length <= this.charsPerLine) {
      const spaces = this.charsPerLine - last.length - r.length;
      return this.line(`${last}${' '.repeat(spaces)}${r}`);
    }
    if (last) this.line(last);
    return this.line(`${' '.repeat(Math.max(0, this.charsPerLine - r.length))}${r}`);
  }

  tableRow(name, qty, rate, amt) {
    if (this.charsPerLine < 40) {
      this.wrapText(name);
      return this.row(`  ${qty} x ${rate}`, amt);
    }

    // 75mm (42 chars): 16 + 1 + 7 + 1 + 7 + 1 + 9 = 42
    // 79mm (44 chars): 17 + 1 + 8 + 1 + 7 + 1 + 9 = 44
    // 80mm (46 chars): 18 + 1 + 8 + 1 + 8 + 1 + 9 = 46
    const nameW = this.charsPerLine >= 46 ? 18 : this.charsPerLine >= 44 ? 17 : 16;
    const qtyW = this.charsPerLine >= 44 ? 8 : 7;
    const rateW = this.charsPerLine >= 46 ? 8 : 7;
    const amtW = 9;

    const cleanName = toAscii(name).trim();
    let splitAt = nameW;
    if (cleanName.length > nameW) {
      const lastSpace = cleanName.lastIndexOf(' ', nameW);
      if (lastSpace > 5) splitAt = lastSpace;
    }

    const firstChunk = cleanName.slice(0, splitAt).trimEnd();
    const line1 =
      padRight(firstChunk, nameW) +
      ' ' +
      padLeft(qty, qtyW) +
      ' ' +
      padLeft(rate, rateW) +
      ' ' +
      padLeft(amt, amtW);
    this.line(line1);

    if (cleanName.length > splitAt) {
      const wrapWidth = this.charsPerLine - 3;
      let rest = cleanName.slice(splitAt).trim();
      while (rest.length > 0) {
        let cut = wrapWidth;
        if (rest.length > wrapWidth) {
          const sp = rest.lastIndexOf(' ', wrapWidth);
          if (sp > 4) cut = sp;
        }
        this.line('   ' + rest.slice(0, cut).trimEnd());
        rest = rest.slice(cut).trim();
      }
    }
    return this;
  }

  subLine(text) {
    const clean = toAscii(text).trim();
    if (!clean) return this;
    const wrapWidth = this.charsPerLine - 3;
    let rest = clean;
    while (rest.length > 0) {
      let cut = wrapWidth;
      if (rest.length > wrapWidth) {
        const sp = rest.lastIndexOf(' ', wrapWidth);
        if (sp > 4) cut = sp;
      }
      this.line('   ' + rest.slice(0, cut).trimEnd());
      rest = rest.slice(cut).trim();
    }
    return this;
  }

  wrapText(str) {
    const clean = toAscii(str).trim();
    if (!clean) return this;
    const words = clean.split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + (current ? ' ' : '') + word).length <= this.charsPerLine) {
        current += (current ? ' ' : '') + word;
      } else {
        if (current) this.line(current);
        current = word.length > this.charsPerLine ? word.slice(0, this.charsPerLine) : word;
      }
    }
    if (current) this.line(current);
    return this;
  }

  feed(lines = 4) {
    return this.raw([ESC, 0x64, lines]);
  }

  cut() {
    if (!this.autoCut) return this;
    return this.raw([GS, 0x56, 0x42, 0x03]); // Feed & Auto-Cut (ATPOS HL-300)
  }

  build() {
    return new Uint8Array(this.bytes);
  }
}

const getChars = (settings) => {
  if (settings?.paperWidth === '58mm') return 32;
  if (settings?.paperWidth === '75mm') return 42;
  if (settings?.paperWidth === '79mm') return 44;
  return 46; // '80mm' default
};

function appendStoreHeader(b, settings) {
  b.align('center')
    .bold(true)
    .size('large')
    .line(settings.shopName || 'BHAKAT HARDWARE')
    .size('normal')
    .bold(false);
  if (settings.tagline) b.wrapText(settings.tagline);
  if (settings.address) b.wrapText(settings.address);
  if (settings.phone) b.line(`Ph: ${settings.phone}`);
  if (settings.gstin) b.bold(true).line(`GSTIN: ${String(settings.gstin).toUpperCase()}`).bold(false);
  b.hr('=');
}

export function buildSaleEscPosBytes(sale, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  const hasGst =
    Number(sale.totalGstAmount) > 0 ||
    (sale.items || []).some((it) => it.gstIncluded && Number(it.gstRate) > 0);
  b.align('center')
    .bold(true)
    .line(hasGst ? 'TAX INVOICE / CASH MEMO' : 'RETAIL BILL / CASH MEMO')
    .bold(false);

  b.align('left');
  if (b.charsPerLine < 40) {
    b.line(`Bill No : ${sale.invoiceNumber || 'N/A'}`);
    b.line(`Date    : ${fmtDate(sale.saleDate || sale.createdAt)}`);
  } else {
    b.row(`Bill No: ${sale.invoiceNumber || 'N/A'}`, fmtDate(sale.saleDate || sale.createdAt));
  }
  b.bold(true).line(`Customer: ${toAscii(sale.customerName || 'Walk-in Customer')}`).bold(false);
  if (sale.customerPhone) b.line(`Mobile  : ${toAscii(sale.customerPhone)}`);
  if (sale.customerAddress) b.wrapText(`Address : ${toAscii(sale.customerAddress)}`);
  b.line();

  b.bold(true).tableRow('Item Description', 'Qty', 'Rate', 'Amount').bold(false);
  b.hr('-');

  let totalQty = 0;
  let totalTaxable = 0;
  let totalGst = 0;

  (sale.items || []).forEach((item, idx) => {
    const qty = Number(item.quantity || 0);
    totalQty += qty;
    const rate = Number(item.sellingPrice || 0);
    const total = Number(item.totalRevenue ?? qty * rate);
    const gstRate = item.gstIncluded ? Number(item.gstRate || 0) : 0;

    let itemTaxable = total;
    let itemGst = 0;
    if (gstRate > 0) {
      itemTaxable =
        item.taxableAmount !== undefined
          ? Number(item.taxableAmount)
          : Number((total / (1 + gstRate / 100)).toFixed(2));
      itemGst =
        item.gstAmount !== undefined
          ? Number(item.gstAmount)
          : Number((total - itemTaxable).toFixed(2));
      totalTaxable += itemTaxable;
      totalGst += itemGst;
    } else {
      totalTaxable += total;
    }

    const qtyLabel = item.unit ? `${fmtQty(qty)} ${item.unit}` : fmtQty(qty);
    b.tableRow(`${idx + 1}. ${item.productName}`, qtyLabel, fmtNum(rate), fmtNum(total));

    if (item.dimensionNote) {
      b.subLine(`Size/Spec: ${item.dimensionNote}`);
    }
    if (gstRate > 0) {
      if (b.charsPerLine < 40) {
        b.row(`   GST ${gstRate}%:${fmtNum(itemTaxable)}`, `Tax:${fmtNum(itemGst)}`);
      } else {
        b.row(`   GST ${gstRate}% Base:${fmtNum(itemTaxable)}`, `Tax:${fmtNum(itemGst)}`);
      }
    }
    if (item.isReplacement) {
      b.subLine('Replacement Item (Issued in Exchange)');
    }
    if (Number(item.returnedQuantity) > 0) {
      const retQty = Number(item.returnedQuantity);
      const retVal = Number((retQty * rate).toFixed(2));
      b.subLine(
        `Returned Qty: ${fmtQty(retQty)} ${item.unit || ''}`.trim() + ` (Val: ${fmtRs(retVal)})`
      );
    }
  });

  const finalGst = Number((sale.totalGstAmount ?? totalGst).toFixed(2));
  const finalTaxable = Number((sale.totalTaxableAmount && finalGst > 0 ? sale.totalTaxableAmount : totalTaxable).toFixed(2));
  const extraCharges = sale.extraCharges || {};
  const packingAmt = Number(extraCharges.packing?.amount || 0);
  const deliveryAmt = Number(extraCharges.delivery?.amount || 0);
  const otherAmt = Number(extraCharges.other?.amount || 0);
  const extraTotalAmt = Number(extraCharges.total ?? Number((packingAmt + deliveryAmt + otherAmt).toFixed(2)));
  const grossSubtotal = Number(sale.subtotal ?? Number(sale.totalAmount || 0) + Number(sale.discount || 0) - extraTotalAmt);
  const discountAmt = Number(sale.discount || 0);
  const roundOffAmt = Number(sale.roundOff || 0);
  const billTotal = Number(sale.totalAmount || 0);
  const appliedCredit = Number(sale.appliedStoreCredit || 0);
  const netPayable = Number(Math.max(0, billTotal - appliedCredit).toFixed(2));

  b.hr('-');
  b.row(`Total Items: ${(sale.items || []).length}`, `Total Qty: ${fmtQty(totalQty)}`);

  if (extraTotalAmt > 0 || discountAmt > 0 || roundOffAmt !== 0 || appliedCredit > 0 || finalGst > 0) {
    b.row('Items Subtotal:', fmtRs(grossSubtotal));
  }
  if (packingAmt > 0) {
    b.row('Packing Charge:', `+${fmtRs(packingAmt)}`);
  }
  if (deliveryAmt > 0) {
    b.row('Delivery Charge:', `+${fmtRs(deliveryAmt)}`);
  }
  if (otherAmt > 0) {
    b.row(`${toAscii(extraCharges.other?.label || 'Other Charge')}:`, `+${fmtRs(otherAmt)}`);
  }
  if (discountAmt > 0) {
    b.row('Less Discount:', `-${fmtRs(discountAmt)}`);
  }
  if (roundOffAmt !== 0) {
    b.row('Round Off:', roundOffAmt > 0 ? `+${fmtRs(roundOffAmt)}` : `-${fmtRs(Math.abs(roundOffAmt))}`);
  }

  if (finalGst > 0) {
    const cgst = Number((finalGst / 2).toFixed(2));
    const sgst = Number((finalGst - cgst).toFixed(2));
    b.section('GST TAX BREAKUP (INCL. IN RATE)');
    b.row('Taxable Value:', fmtRs(finalTaxable));
    b.row('CGST (Included):', fmtRs(cgst));
    b.row('SGST (Included):', fmtRs(sgst));
    b.row('Total GST Included:', fmtRs(finalGst));
  }

  if (appliedCredit > 0) {
    b.line();
    b.row('Bill Total:', fmtRs(billTotal));
    b.row(`Less Credit (${sale.appliedCreditInvoice || 'Old Bill'}):`, `-${fmtRs(appliedCredit)}`);
    b.bold(true).size('tall');
    b.row('NET PAYABLE:', fmtRs(netPayable));
    b.size('normal').bold(false);
  } else {
    b.line();
    b.bold(true).size('tall');
    b.row(finalGst > 0 ? 'TOTAL (INCL. GST):' : 'GRAND TOTAL:', fmtRs(billTotal));
    b.size('normal').bold(false);
  }
  b.hr('=');

  const dueAmt = Number(sale.amountDue || 0);
  const payableCust = Number(sale.amountPayableToCustomer || 0);
  const storeCredit = Number(sale.storeCreditBalance || 0);
  const isPayLater = Boolean(sale.payLater) || sale.paymentStatus === 'Pending' || dueAmt > 0;
  const statusDesc =
    sale.paymentStatus === 'Pending' && isPayLater
      ? 'Pay Later (Pending)'
      : sale.paymentStatus === 'Partial'
      ? 'Partial Payment'
      : sale.paymentStatus || 'Paid in Full';
  const paidAmt =
    sale.amountPaid !== undefined
      ? Number(sale.amountPaid)
      : sale.paymentStatus === 'Pending'
      ? 0
      : netPayable;

  b.bold(true).line('PAYMENT & BALANCE DETAILS').bold(false);
  b.row('Payment Mode:', sale.paymentMode || 'Cash');
  b.row('Payment Status:', statusDesc);
  if (Number(sale.cashGiven) > 0) {
    b.row('Customer Gave:', fmtRs(sale.cashGiven));
    if (Number(sale.changeReturned) > 0) {
      b.row('Change Returned Now:', `-${fmtRs(sale.changeReturned)}`);
    }
    b.row('Net Paid (Cash Kept):', fmtRs(paidAmt));
  } else {
    b.row('Amount Paid:', fmtRs(paidAmt));
  }

  if (dueAmt > 0) {
    b.bold(true).row('Customer Due (Pay Later):', fmtRs(dueAmt)).bold(false);
    b.subLine('Remaining due on customer account. Please settle later.');
  } else if (sale.payLater && sale.paymentStatus === 'Pending') {
    b.bold(true).row('Customer Due (Pay Later):', fmtRs(netPayable)).bold(false);
    b.subLine('Full bill amount pending on customer account.');
  }
  if (payableCust > 0) {
    b.bold(true).row('Payable to Customer:', fmtRs(payableCust)).bold(false);
    b.subLine('Change / balance owed by shop to customer.');
  }
  if (storeCredit > 0) {
    b.bold(true).row('Store Credit Balance:', fmtRs(storeCredit)).bold(false);
    b.subLine(
      `Credit held in ${sale.customerName || 'Customer'}'s name (No cash refund). Show this bill on next purchase to redeem.`
    );
  }

  if (Array.isArray(sale.replacements) && sale.replacements.length > 0) {
    b.section(`RETURN & EXCHANGE LOG (${sale.replacements.length})`);
    sale.replacements.forEach((rep, rIdx) => {
      if (sale.replacements.length > 1) {
        b.bold(true).line(`Exchange #${rIdx + 1} (${fmtDate(rep.date)})`).bold(false);
      } else if (rep.date) {
        b.line(`Date: ${fmtDate(rep.date)}`);
      }
      if (Array.isArray(rep.returnedItems)) {
        rep.returnedItems.forEach((ri) => {
          b.row(
            `Returned: ${fmtNum(ri.quantity)} ${ri.unit || ''} ${ri.productName}`.trim(),
            fmtRs(ri.amount)
          );
        });
      }
      if (Array.isArray(rep.replacementItems)) {
        rep.replacementItems.forEach((ni) => {
          b.row(
            `Replaced: ${fmtNum(ni.quantity)} ${ni.unit || ''} ${ni.productName}`.trim(),
            fmtRs(ni.amount)
          );
        });
      }
      if (Number(rep.returnedValue) > 0) b.row('Total Returned Value:', fmtRs(rep.returnedValue));
      if (Number(rep.replacementValue) > 0) b.row('Replacement Value:', fmtRs(rep.replacementValue));
      if (Number(rep.extraPaid) > 0) {
        b.row(`Extra Paid (${rep.extraPaymentMode || 'Cash'}):`, fmtRs(rep.extraPaid));
      }
      if (Number(rep.creditIssued) > 0) b.row('Store Credit Issued:', fmtRs(rep.creditIssued));
      if (Number(rep.creditRedeemed) > 0) b.row('Store Credit Redeemed:', fmtRs(rep.creditRedeemed));
      if (rep.note) b.subLine(`Note: ${rep.note}`);
    });
  }

  if (sale.customerBalanceNote) {
    b.line().wrapText(`Balance Note: ${sale.customerBalanceNote}`);
  }
  if (sale.note) {
    b.line().wrapText(`Bill Note: ${sale.note}`);
  }

  b.hr('-');
  b.align('center');
  if (settings.footer) b.wrapText(settings.footer);
  b.bold(true).line(`For ${settings.shopName || 'BHAKAT HARDWARE'}`).bold(false);
  b.feed(4).cut();

  return b.build();
}

export function buildLedgerEscPosBytes(debt, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  b.align('center').bold(true).line('CUSTOMER LEDGER STATEMENT').bold(false);

  b.align('left');
  b.bold(true).line(`Customer: ${toAscii(debt.customerName)}`).bold(false);
  if (debt.contactNumber) b.line(`Mobile  : ${toAscii(debt.contactNumber)}`);
  b.row('Record Date:', fmtDate(debt.date || debt.createdAt));
  if (debt.updatedAt && debt.updatedAt !== debt.createdAt) {
    b.row('Last Updated:', fmtDate(debt.updatedAt));
  }
  b.row('Account Status:', debt.status || 'Pending');

  if (debt.description) {
    b.section('PARTICULARS / ITEMS TAKEN');
    b.wrapText(debt.description);
  }

  const paidHistory = debt.history || [];
  const totalPaid = paidHistory.reduce((s, h) => s + Number(h.amountPaid || 0), 0);
  const originalTotal = Number(debt.amountDue || 0) + totalPaid;

  if (paidHistory.length > 0) {
    b.section(`PAYMENT HISTORY (${paidHistory.length})`);
    paidHistory.forEach((h, i) => {
      const dt = h.date ? new Date(h.date).toLocaleDateString('en-IN') : '-';
      b.row(`${i + 1}. ${dt}${h.note ? ' - ' + toAscii(h.note) : ''}`, fmtRs(h.amountPaid));
    });
  }

  b.hr('=');
  b.row('Total Billed / Principal:', fmtRs(originalTotal));
  b.row('Total Paid Till Date:', fmtRs(totalPaid));
  b.bold(true).size('tall');
  b.row('BALANCE DUE:', fmtRs(debt.amountDue || 0));
  b.size('normal').bold(false);

  b.hr('-');
  b.align('center');
  b.wrapText(debt.amountDue > 0 ? 'Please clear remaining balance at your earliest.' : 'Account Settled. Thank you!');
  if (settings.footer) b.wrapText(settings.footer);
  b.bold(true).line(`For ${settings.shopName || 'BHAKAT HARDWARE'}`).bold(false);
  b.feed(4).cut();

  return b.build();
}

export function buildAllLedgerSummaryEscPosBytes(debts, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  const debitList = Array.isArray(debts) ? debts : (debts?.debits || []);
  const creditList = Array.isArray(debts) ? [] : (debts?.credits || []);
  const pending = debitList.filter((d) => Number(d.amountDue) > 0);
  const credits = creditList.filter((c) => Number(c.creditAmount) > 0);
  const grandTotalDebit = pending.reduce((s, d) => s + Number(d.amountDue || 0), 0);
  const grandTotalCredit = credits.reduce((s, c) => s + Number(c.creditAmount || 0), 0);

  b.align('center').bold(true).line('CUSTOMER DUES & CREDITS SUMMARY').bold(false);
  b.line(`Printed: ${fmtDate(new Date())}`);
  b.line();

  b.align('left');
  b.bold(true).wrapText(`DEBIT REMAINING - OWES SHOP (${pending.length})`).bold(false);
  if (pending.length === 0) {
    b.line('No pending customer debits.');
  } else {
    pending.forEach((d, i) => {
      b.row(`${i + 1}. ${d.customerName}`, fmtRs(d.amountDue));
      const info = [];
      if (d.contactNumber) info.push(`Ph: ${d.contactNumber}`);
      if (d.reference) info.push(d.reference);
      if (info.length > 0) b.subLine(info.join(' | '));
      if (d.details) b.subLine(d.details);
    });
  }
  b.line();
  b.bold(true).row(`TOTAL DEBIT DUE (${pending.length}):`, fmtRs(grandTotalDebit)).bold(false);

  if (credits.length > 0) {
    b.hr('-');
    b.bold(true).wrapText(`CREDIT REMAINING - CUST CREDIT (${credits.length})`).bold(false);
    credits.forEach((c, i) => {
      b.row(`${i + 1}. ${c.customerName}`, fmtRs(c.creditAmount));
      const info = [];
      if (c.contactNumber) info.push(`Ph: ${c.contactNumber}`);
      if (c.reference) info.push(c.reference);
      if (c.creditType) info.push(c.creditType);
      if (info.length > 0) b.subLine(info.join(' | '));
      if (c.details) b.subLine(c.details);
    });
    b.line();
    b.bold(true).row(`TOTAL CREDIT HELD (${credits.length}):`, fmtRs(grandTotalCredit)).bold(false);
  }

  b.hr('=');
  b.row('Total Debit Receivable:', fmtRs(grandTotalDebit));
  b.row('Less Total Credit Held:', `-${fmtRs(grandTotalCredit)}`);
  b.bold(true).size('tall');
  b.row('NET MARKET BALANCE:', fmtRs(grandTotalDebit - grandTotalCredit));
  b.size('normal').bold(false);
  b.row(`Open Debits: ${pending.length}`, `Open Credits: ${credits.length}`);
  b.hr('-');
  b.align('center').line(`For ${settings.shopName || 'BHAKAT HARDWARE'}`);
  b.feed(4).cut();

  return b.build();
}

export function buildPurchaseEscPosBytes(purchase, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  b.align('center').bold(true).line('SUPPLIER PURCHASE VOUCHER').bold(false);

  b.align('left');
  b.row(`Pur No: ${purchase.purchaseNumber || 'N/A'}`, fmtDate(purchase.purchaseDate || purchase.createdAt));
  b.bold(true).line(`Supplier: ${toAscii(purchase.supplierName || 'Walk-in Supplier')}`).bold(false);
  if (purchase.supplierPhone) b.line(`Mobile  : ${toAscii(purchase.supplierPhone)}`);
  if (purchase.supplierInvoiceNo) b.line(`Sup Inv : ${toAscii(purchase.supplierInvoiceNo)}`);
  b.line();

  b.bold(true).tableRow('Item Description', 'Qty', 'Cost', 'Total').bold(false);
  b.hr('-');

  let totalQty = 0;
  (purchase.items || []).forEach((item, idx) => {
    const qty = Number(item.quantity || 0);
    totalQty += qty;
    const rate = Number(item.purchasePrice || 0);
    const total = Number(item.totalCost ?? qty * rate);
    const qtyLabel = item.unit ? `${fmtQty(qty)} ${item.unit}` : fmtQty(qty);
    b.tableRow(`${idx + 1}. ${item.productName}`, qtyLabel, fmtNum(rate), fmtNum(total));
    if (item.dimensionNote) {
      b.subLine(`Spec: ${item.dimensionNote}`);
    }
  });

  b.hr('-');
  b.row(`Total Items: ${(purchase.items || []).length}`, `Total Qty: ${fmtQty(totalQty)}`);
  const shipping = Number(purchase.shippingCost || 0);
  if (shipping > 0) {
    b.row('Items Subtotal:', fmtRs(purchase.subtotal ?? Number(purchase.totalAmount || 0) - shipping));
    b.row('Shipping / Freight:', fmtRs(shipping));
  }

  b.line();
  b.bold(true).size('tall').row('TOTAL COST:', fmtRs(purchase.totalAmount)).size('normal').bold(false);
  b.hr('=');

  b.row('Payment Mode:', `${purchase.paymentMode || 'Cash'} (${purchase.paymentStatus || 'Paid'})`);
  if (purchase.amountPaid !== undefined) {
    b.row('Amount Paid:', fmtRs(purchase.amountPaid));
  }
  if (Number(purchase.amountDue) > 0) {
    b.bold(true).row('Balance Due to Supplier:', fmtRs(purchase.amountDue)).bold(false);
  }
  if (purchase.note) {
    b.line().wrapText(`Note: ${purchase.note}`);
  }
  b.hr('-').align('center').line(`For ${settings.shopName || 'BHAKAT HARDWARE'}`);
  b.feed(4).cut();

  return b.build();
}

export function buildCashflowEscPosBytes(cashflowData, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  const summary = cashflowData?.summary || {};
  const entries = cashflowData?.entries || [];
  const dateLabel = cashflowData?.dateLabel || fmtDate(new Date());
  const ownerAdj = Number(summary.ownerAdjustmentNet || 0);
  const managerAdj = Number(summary.managerAdjustmentNet || 0);

  b.align('center').bold(true).line('DAILY CASHFLOW REPORT').bold(false);
  b.line(`Period : ${toAscii(dateLabel)}`);
  b.line(`Printed: ${fmtDate(new Date())}`);
  b.line();

  b.align('left');
  b.bold(true).line('OWNER CASHBOX').bold(false);
  b.row('Owner Cash In:', `+${fmtRs(summary.ownerIn || 0)}`);
  b.row('Owner Cash Out:', `-${fmtRs(summary.ownerOut || 0)}`);
  if (ownerAdj !== 0) {
    b.row('Owner Adjustment:', ownerAdj > 0 ? `+${fmtRs(ownerAdj)}` : `-${fmtRs(Math.abs(ownerAdj))}`);
  }
  b.bold(true).row('Owner Period Net:', fmtRs(summary.ownerNet || 0)).bold(false);
  if (summary.cumulative) {
    b.bold(true).row('Owner Box Balance:', fmtRs(summary.cumulative.ownerBalance || 0)).bold(false);
  }
  b.line();

  b.bold(true).line('MANAGER CASHBOX').bold(false);
  b.row('Manager Cash In:', `+${fmtRs(summary.managerIn || 0)}`);
  b.row('Manager Cash Out:', `-${fmtRs(summary.managerOut || 0)}`);
  if (managerAdj !== 0) {
    b.row('Manager Adjustment:', managerAdj > 0 ? `+${fmtRs(managerAdj)}` : `-${fmtRs(Math.abs(managerAdj))}`);
  }
  b.bold(true).row('Manager Period Net:', fmtRs(summary.managerNet || 0)).bold(false);
  if (summary.cumulative) {
    b.bold(true).row('Manager Box Balance:', fmtRs(summary.cumulative.managerBalance || 0)).bold(false);
  }
  b.hr('=');

  b.bold(true).size('tall');
  b.row('TOTAL SHOP CASH:', fmtRs(summary.cumulative?.totalBalance ?? summary.netBalance ?? 0));
  b.size('normal').bold(false);

  if (summary.cumulative && Number(summary.cumulative.totalBalance) !== Number(summary.netBalance)) {
    b.row('Period Net Total:', fmtRs(summary.netBalance || 0));
  }
  if (Number(summary.nonCashSales) > 0) {
    b.row('UPI / Non-Cash Collections:', fmtRs(summary.nonCashSales));
  }

  if (entries.length > 0) {
    b.section(`CASHFLOW ENTRIES (${entries.length})`);
    entries.slice(0, 35).forEach((e, idx) => {
      const sign = e.direction === 'in' ? '+' : '-';
      const tag = `${e.cashBox === 'manager' ? 'Manager' : 'Owner'}${e.isAdjustment ? ' Adj' : ''}`;
      b.row(`${idx + 1}. [${tag}] ${e.title}`, `${sign}${fmtRs(e.amount)}`);
      const details = [];
      if (e.entryDate || e.date || e.createdAt) details.push(fmtDate(e.entryDate || e.date || e.createdAt));
      if (e.note) details.push(e.note);
      if (details.length > 0) b.subLine(details.join(' | '));
    });
  }

  b.hr('-');
  b.align('center').line(`For ${settings.shopName || 'BHAKAT HARDWARE'}`);
  b.feed(4).cut();
  return b.build();
}

export function buildTestEscPosBytes(settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);
  b.align('center')
    .bold(true)
    .line('ATPOS HL-300 USB TEST OK!')
    .bold(false)
    .line(`Width: ${settings.paperWidth || '80mm'} (${getChars(settings)} chars/line)`)
    .line('Mode: Direct USB ESC/POS')
    .hr('-')
    .align('left')
    .bold(true)
    .tableRow('Item', 'Qty', 'Rate', 'Amt')
    .bold(false)
    .hr('-')
    .tableRow('1. AAC Block 4 inch', '10', '55', '550')
    .tableRow('2. Tile Adhesive 20kg', '2', '450', '900')
    .hr('=')
    .bold(true)
    .size('tall')
    .row('TEST TOTAL:', 'Rs.1,450')
    .size('normal')
    .bold(false)
    .hr('=')
    .align('center')
    .line('Auto Cutter Will Cut Below')
    .feed(4)
    .cut();
  return b.build();
}

function uint8ToBase64(uint8) {
  let binary = '';
  for (let i = 0; i < uint8.length; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}

/**
 * Fetch Windows USB printers from active backend, or auto-probe local shop PC bridge when running on Vercel/Render cloud
 */
export async function fetchUsbPrinters(localBridgeUrl = DEFAULT_PRINTER_SETTINGS.localBridgeUrl) {
  const res = await axios.get('/api/printer/usb-list');
  const data = res.data || {};

  if (data.platform === 'win32') {
    return {
      printers: data.printers || [],
      platform: 'win32',
      viaLocalBridge: false,
      cloudNoSpooler: false,
    };
  }

  // Hosted on cloud Linux (e.g. Render) — probe shop PC's local Windows backend if reachable
  const cleanBridge = String(localBridgeUrl || 'http://localhost:5010').replace(/\/+$/, '');
  if (cleanBridge) {
    try {
      const bridgeRes = await axios.get(`${cleanBridge}/api/printer/usb-list`, { timeout: 1500 });
      if (bridgeRes.data?.platform === 'win32') {
        return {
          printers: bridgeRes.data.printers || [],
          platform: 'win32',
          viaLocalBridge: true,
          bridgeUrl: cleanBridge,
          cloudNoSpooler: false,
        };
      }
    } catch {
      // Local shop PC bridge not running/reachable from this browser
    }
  }

  return {
    printers: [],
    platform: data.platform || 'linux',
    viaLocalBridge: false,
    cloudNoSpooler: true,
  };
}

/**
 * Direct Silent USB Print via Windows Spooler (NO browser print dialog, NO A4)
 */
export async function printViaWindowsUsb(uint8Bytes, printerName = 'auto', bridgeUrl = '') {
  const dataBase64 = uint8ToBase64(uint8Bytes);
  const url = bridgeUrl ? `${bridgeUrl.replace(/\/+$/, '')}/api/printer/usb` : '/api/printer/usb';
  const res = await axios.post(url, {
    printerName: printerName || 'auto',
    dataBase64,
  });
  return res.data;
}

/**
 * Direct Silent USB Print via Chrome WebUSB (fallback if no Windows driver installed)
 */
export async function printViaWebUsb(uint8Bytes) {
  if (!navigator.usb) {
    throw new Error('WebUSB is not supported in this browser.');
  }

  let device;
  const paired = await navigator.usb.getDevices();
  if (paired.length > 0) {
    device = paired[0];
  } else {
    device = await navigator.usb.requestDevice({ filters: [] });
  }

  await device.open();
  if (device.configuration === null) {
    await device.selectConfiguration(1);
  }

  let outEndpoint = null;
  let ifaceNumber = 0;

  for (const iface of device.configuration.interfaces) {
    for (const alt of iface.alternates) {
      const ep = alt.endpoints.find((e) => e.direction === 'out');
      if (ep) {
        outEndpoint = ep.endpointNumber;
        ifaceNumber = iface.interfaceNumber;
        break;
      }
    }
    if (outEndpoint !== null) break;
  }

  if (outEndpoint === null) {
    throw new Error('No USB OUT endpoint found on selected USB device.');
  }

  await device.claimInterface(ifaceNumber);
  await device.transferOut(outEndpoint, uint8Bytes);
  await device.releaseInterface(ifaceNumber);
}

/**
 * Unified Silent USB Print Dispatcher (Never opens Chrome's A4 browser dialog)
 */
export async function printDirectUsb(uint8Bytes, settings = getPrinterSettings(), printerEnv = null) {
  if (settings.usbMode === 'webusb') {
    return printViaWebUsb(uint8Bytes);
  }
  if (printerEnv?.cloudNoSpooler) {
    const err = new Error('Cloud server cannot access your local USB port directly. Use 75mm Browser Print or run local shop server.');
    err.code = 'CLOUD_NO_USB_SPOOLER';
    throw err;
  }
  const bridgeUrl = printerEnv?.viaLocalBridge ? (printerEnv.bridgeUrl || settings.localBridgeUrl) : '';
  return printViaWindowsUsb(uint8Bytes, settings.usbPrinterName || 'auto', bridgeUrl);
}

export const THERMAL_RECEIPT_RULES = [
  '.shop-header { text-align: center; padding-bottom: 7px; border-bottom: 1.5px solid #000; margin-bottom: 7px; }',
  '.shop-title { font-size: 16px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; line-height: 1.25; margin-bottom: 2px; }',
  '.shop-tagline { font-size: 9.5px; margin-top: 2px; line-height: 1.4; }',
  '.shop-addr { font-size: 9.5px; margin-top: 2px; line-height: 1.4; }',
  '.gst-line { margin-top: 3px; font-size: 9.5px; font-weight: 700; line-height: 1.4; }',
  '.doc-title { text-align: center; font-weight: 800; font-size: 10.5px; letter-spacing: 0.5px; padding: 3px 0 5px; line-height: 1.4; }',
  '.meta-list { margin-bottom: 8px; font-size: 10px; line-height: 1.55; }',
  '.center { text-align: center; }',
  '.bold { font-weight: 700; }',
  '.small { font-size: 9.5px; }',
  '.hr-dashed { border-top: 1px dashed #000; margin: 6px 0; }',
  '.hr-solid { border-top: 1px solid #000; margin: 6px 0; }',
  '.flex-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 1.5px 0; line-height: 1.45; }',
  '.flex-row > span:last-child { white-space: nowrap; flex-shrink: 0; }',
  '.item-table { width: 100%; border-collapse: collapse; margin: 3px 0; }',
  '.item-table th { font-size: 9.5px; font-weight: 800; text-transform: uppercase; text-align: left; padding: 4px 0 5px; border-bottom: 1px solid #000; line-height: 1.35; }',
  '.item-table th.num { text-align: right; }',
  '.item-table td { padding: 5px 0; vertical-align: top; font-size: 10px; line-height: 1.45; }',
  '.item-table tr.item-has-sub td { padding-bottom: 1px; }',
  '.item-table tr.item-sub-row td { padding: 1px 0 5px; font-size: 9px; line-height: 1.4; color: #222; }',
  '.item-table .num { text-align: right; white-space: nowrap; }',
  '.item-name { font-weight: 600; word-break: break-word; padding-right: 6px; }',
  '.item-sub { font-size: 9px; font-weight: 400; margin-top: 2px; line-height: 1.4; color: #222; }',
  '.section-block { padding-top: 7px; margin-top: 5px; font-size: 9.5px; line-height: 1.45; }',
  '.section-title { font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; margin-bottom: 3px; line-height: 1.4; }',
  '.total-block { border-bottom: 1.5px solid #000; padding: 6px 0 7px; margin: 6px 0; }',
  '.total-block-top { border-top: 1.5px solid #000; padding-top: 6px; }',
  '.grand-total { font-size: 13px; font-weight: 800; display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 3px 0; line-height: 1.4; }',
  '.notice-line { margin-top: 4px; font-size: 9.5px; line-height: 1.45; }',
  '.sign-footer { text-align: center; border-top: 1px dashed #000; margin-top: 9px; padding-top: 6px; font-size: 9.5px; line-height: 1.45; }',
];

/**
 * Exact-width Thermal Browser Print (75mm / 80mm / 58mm @page receipt styling — works on Vercel cloud without localhost)
 */
export function printThermalReceiptIframe(receiptElement, settings = getPrinterSettings()) {
  if (!receiptElement) return;
  const widthMm = settings.paperWidth === '58mm' ? '58mm' : settings.paperWidth === '75mm' ? '75mm' : settings.paperWidth === '79mm' ? '79mm' : '80mm';
  const innerWidthMm = settings.paperWidth === '58mm' ? '52mm' : settings.paperWidth === '75mm' ? '68mm' : settings.paperWidth === '79mm' ? '72mm' : '74mm';

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt - Bhakat Hardware</title>
<style>
  @page { size: ${widthMm} auto; margin: 1.5mm 2mm; }
  * { box-sizing: border-box; }
  html, body {
    width: ${innerWidthMm};
    margin: 0 auto;
    padding: 2mm 0 6mm;
    background: #fff;
    color: #000;
    font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
    font-variant-numeric: tabular-nums;
    font-size: ${settings.paperWidth === '58mm' ? '10px' : '11px'};
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  ${THERMAL_RECEIPT_RULES.join('\n  ')}
</style>
</head>
<body>${receiptElement.innerHTML}</body>
</html>`);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 500);
  };

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      cleanup();
    }
  }, 150);
}
