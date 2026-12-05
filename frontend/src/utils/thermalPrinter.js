import axios from 'axios';

/**
 * USB-Only Direct Thermal Receipt Printer Utility
 * Built for: ATPOS HL-300 80mm (3-Inch) USB Thermal Receipt Printer (ESC/POS + Auto Cutter)
 *
 * Prints raw ESC/POS bytes directly to USB with ZERO browser print dialog (no A4 dialog):
 * 1. Primary: Local Windows USB Spooler (POST /api/printer/usb -> Win32 RAW write)
 * 2. Fallback: Chrome WebUSB (navigator.usb -> USB Printer OUT endpoint)
 */

const SETTINGS_KEY = 'bh_printer_settings_usb_v4';
const LEGACY_KEYS = ['bh_printer_settings_usb_v3', 'bh_printer_settings_usb_v2'];

export const DEFAULT_PRINTER_SETTINGS = {
  shopName: 'BHAKAT HARDWARE',
  tagline: 'Hardware & Building Materials',
  address: 'Jamunabali, Abash, Midnapore - 721102',
  phone: '+91 91537 60277',
  gstin: '19AMNPB6339A1Z7',
  footer: 'Thank you for your business! Visit Again.',
  paperWidth: '79mm', // '79mm' (44 chars default) | '75mm' (42 chars) | '80mm' (46 chars) | '58mm' (32 chars)
  usbPrinterName: 'auto', // 'auto' or exact Windows USB printer name
  usbMode: 'windows', // 'windows' (Windows USB Driver RAW) | 'webusb' (Chrome WebUSB)
  localBridgeUrl: 'http://localhost:5000', // Local PC print bridge when opening deployed Vercel app
  autoCut: true,
};

export const getPrinterSettings = () => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_PRINTER_SETTINGS, ...JSON.parse(raw) };

    // One-time migration from v2/v3 settings -> carry over shop info/printer, default paper to 79mm
    for (const k of LEGACY_KEYS) {
      const legacyRaw = localStorage.getItem(k);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        const migrated = {
          ...DEFAULT_PRINTER_SETTINGS,
          ...legacy,
          paperWidth: legacy.paperWidth === '58mm' ? '58mm' : '79mm',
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
    this.bytes = [ESC, 0x40]; // ESC @ -> Initialize printer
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
    return this.raw([GS, 0x21, map[scale] ?? 0x00]);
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

  row(left, right) {
    const l = toAscii(left);
    const r = toAscii(right);
    const maxLeft = Math.max(4, this.charsPerLine - r.length - 1);
    const trimmedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
    const spaces = Math.max(1, this.charsPerLine - trimmedLeft.length - r.length);
    return this.line(`${trimmedLeft}${' '.repeat(spaces)}${r}`);
  }

  tableRow(name, qty, rate, amt) {
    if (this.charsPerLine < 40) {
      this.wrapText(name);
      return this.row(`  ${qty} x ${rate}`, amt);
    }

    // 75mm (42 chars): 17 + 1 + 6 + 1 + 7 + 1 + 9 = 42
    // 79mm (44 chars): 19 + 1 + 6 + 1 + 7 + 1 + 9 = 44
    // 80mm (46 chars): 20 + 1 + 6 + 1 + 8 + 1 + 9 = 46
    const nameW = this.charsPerLine >= 46 ? 20 : this.charsPerLine >= 44 ? 19 : 17;
    const rateW = this.charsPerLine >= 46 ? 8 : 7;
    const qtyW = 6;
    const amtW = 9;

    const cleanName = toAscii(name).trim();
    const firstChunk = cleanName.slice(0, nameW);
    const line1 =
      padRight(firstChunk, nameW) +
      ' ' +
      padLeft(qty, qtyW) +
      ' ' +
      padLeft(rate, rateW) +
      ' ' +
      padLeft(amt, amtW);
    this.line(line1);
    if (cleanName.length > nameW) {
      const wrapWidth = this.charsPerLine - 2;
      let rest = cleanName.slice(nameW).trim();
      while (rest.length > 0) {
        this.line('  ' + rest.slice(0, wrapWidth));
        rest = rest.slice(wrapWidth).trim();
      }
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
  if (settings?.paperWidth === '80mm') return 46;
  return 44; // '79mm' default (slight inset margin for 79mm roll)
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

  b.align('center').bold(true).line('RETAIL BILL / CASH MEMO').bold(false);
  b.hr('-');

  b.align('left');
  if (b.charsPerLine < 40) {
    b.line(`Bill#: ${sale.invoiceNumber || 'N/A'}`);
    b.line(`Date : ${fmtDate(sale.saleDate || sale.createdAt)}`);
  } else {
    b.row(`Bill#: ${sale.invoiceNumber || 'N/A'}`, fmtDate(sale.saleDate || sale.createdAt));
  }
  b.line(`Customer: ${toAscii(sale.customerName || 'Walk-in Customer')}`);
  if (sale.customerPhone) b.line(`Mobile  : ${toAscii(sale.customerPhone)}`);
  b.hr('-');

  b.bold(true).tableRow('Item', 'Qty', 'Rate', 'Amount').bold(false);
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

    if (gstRate > 0) {
      const taxable = item.taxableAmount !== undefined ? Number(item.taxableAmount) : Number((total / (1 + gstRate / 100)).toFixed(2));
      const gst = item.gstAmount !== undefined ? Number(item.gstAmount) : Number((total - taxable).toFixed(2));
      totalTaxable += taxable;
      totalGst += gst;
    } else {
      totalTaxable += total;
    }

    const parts = [`${idx + 1}. ${item.productName}`];
    if (item.dimensionNote) parts.push(`(${item.dimensionNote})`);
    if (gstRate > 0) parts.push(`[${gstRate}% GST]`);
    const label = parts.join(' ');
    const qtyLabel = item.unit ? `${fmtNum(qty)} ${item.unit}` : fmtNum(qty);
    b.tableRow(label, qtyLabel, fmtNum(rate), fmtNum(total));
  });

  const finalGst = Number((sale.totalGstAmount ?? totalGst).toFixed(2));
  const finalTaxable = Number((sale.totalTaxableAmount && finalGst > 0 ? sale.totalTaxableAmount : totalTaxable).toFixed(2));

  b.hr('-');
  b.row(`Items: ${(sale.items || []).length}`, `Total Qty: ${fmtNum(totalQty)}`);

  if (finalGst > 0) {
    const cgst = Number((finalGst / 2).toFixed(2));
    const sgst = Number((finalGst - cgst).toFixed(2));
    b.hr('-');
    b.bold(true).line('GST BREAKUP (INCLUDED IN RATE)').bold(false);
    b.row('Taxable Value:', fmtRs(finalTaxable));
    b.row('CGST (Incl.):', fmtRs(cgst));
    b.row('SGST (Incl.):', fmtRs(sgst));
    b.row('Total GST Included:', fmtRs(finalGst));
  }

  b.hr('=');
  b.bold(true).size('tall');
  b.row(finalGst > 0 ? 'TOTAL (INCL GST):' : 'GRAND TOTAL:', fmtRs(sale.totalAmount));
  b.size('normal').bold(false);
  b.hr('=');

  b.row('Payment Mode:', `${sale.paymentMode || 'Cash'} (${sale.paymentStatus || 'Paid'})`);
  if (Number(sale.amountPaid) > 0 && Number(sale.amountDue) > 0) {
    b.row('Amount Paid:', fmtRs(sale.amountPaid));
  }
  if (Number(sale.amountDue) > 0) {
    b.bold(true).row('BALANCE DUE:', fmtRs(sale.amountDue)).bold(false);
  }
  if (sale.note) {
    b.hr('-').wrapText(`Note: ${sale.note}`);
  }

  b.hr('-');
  b.align('center');
  if (settings.footer) b.wrapText(settings.footer);
  b.line('Bhakat Hardware POS');
  b.feed(4).cut();

  return b.build();
}

export function buildLedgerEscPosBytes(debt, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  b.align('center').bold(true).line('CUSTOMER LEDGER STATEMENT').bold(false);
  b.hr('-');

  b.align('left');
  b.line(`Customer: ${toAscii(debt.customerName)}`);
  if (debt.contactNumber) b.line(`Mobile  : ${toAscii(debt.contactNumber)}`);
  b.row('Date:', fmtDate(debt.updatedAt || debt.createdAt));
  b.row('Status:', debt.status || 'Pending');

  if (debt.description) {
    b.hr('-');
    b.bold(true).line('Items / Particulars:').bold(false);
    b.wrapText(debt.description);
  }

  const paidHistory = debt.history || [];
  const totalPaid = paidHistory.reduce((s, h) => s + Number(h.amountPaid || 0), 0);
  const originalTotal = Number(debt.amountDue || 0) + totalPaid;

  if (paidHistory.length > 0) {
    b.hr('-');
    b.bold(true).line('Payment History:').bold(false);
    paidHistory.forEach((h) => {
      const dt = h.date ? new Date(h.date).toLocaleDateString('en-IN') : '';
      b.row(`${dt}${h.note ? ' - ' + toAscii(h.note) : ''}`, fmtRs(h.amountPaid));
    });
  }

  b.hr('=');
  if (totalPaid > 0) {
    b.row('Total Billed:', fmtRs(originalTotal));
    b.row('Total Paid:', fmtRs(totalPaid));
  }
  b.bold(true).size('tall');
  b.row('BALANCE DUE:', fmtRs(debt.amountDue || 0));
  b.size('normal').bold(false);

  b.hr('=');
  b.align('center');
  b.wrapText(debt.amountDue > 0 ? 'Please clear remaining balance at your earliest.' : 'Account Settled. Thank you!');
  if (settings.footer) b.wrapText(settings.footer);
  b.feed(4).cut();

  return b.build();
}

export function buildAllLedgerSummaryEscPosBytes(debts, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  const pending = (debts || []).filter((d) => Number(d.amountDue) > 0);
  const grandTotal = pending.reduce((s, d) => s + Number(d.amountDue || 0), 0);

  b.align('center').bold(true).line('PENDING MARKET DUES LEDGER').bold(false);
  b.line(fmtDate(new Date()));
  b.hr('-');

  b.align('left');
  pending.forEach((d, i) => {
    b.row(`${i + 1}. ${d.customerName}`, fmtRs(d.amountDue));
    if (d.contactNumber) b.line(`   Ph: ${d.contactNumber}`);
  });

  b.hr('=');
  b.bold(true).size('tall');
  b.row('TOTAL MARKET DUE:', fmtRs(grandTotal));
  b.size('normal').bold(false);
  b.row('Pending Customers:', String(pending.length));
  b.hr('=');
  b.feed(4).cut();

  return b.build();
}

export function buildPurchaseEscPosBytes(purchase, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  b.align('center').bold(true).line('SUPPLIER PURCHASE VOUCHER').bold(false);
  b.hr('-');

  b.align('left');
  b.row(`Pur No: ${purchase.purchaseNumber || 'N/A'}`, fmtDate(purchase.purchaseDate || purchase.createdAt));
  b.line(`Supplier: ${toAscii(purchase.supplierName || 'Walk-in Supplier')}`);
  if (purchase.supplierInvoiceNo) b.line(`Bill No : ${toAscii(purchase.supplierInvoiceNo)}`);
  b.hr('-');

  b.bold(true).tableRow('Item', 'Qty', 'Cost', 'Total').bold(false);
  b.hr('-');

  (purchase.items || []).forEach((item, idx) => {
    const qty = Number(item.quantity || 0);
    const rate = Number(item.purchasePrice || 0);
    const total = Number(item.totalCost ?? qty * rate);
    b.tableRow(`${idx + 1}. ${item.productName}`, String(qty), fmtNum(rate), fmtNum(total));
  });

  b.hr('=');
  b.bold(true).size('tall').row('TOTAL COST:', fmtRs(purchase.totalAmount)).size('normal').bold(false);
  b.row('Payment:', `${purchase.paymentMode || 'Cash'} (${purchase.paymentStatus || 'Paid'})`);
  if (Number(purchase.amountDue) > 0) {
    b.row('Balance Due:', fmtRs(purchase.amountDue));
  }
  b.hr('=');
  b.feed(4).cut();

  return b.build();
}

export function buildCashflowEscPosBytes(cashflowData, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  const summary = cashflowData?.summary || {};
  const entries = cashflowData?.entries || [];
  const dateLabel = cashflowData?.dateLabel || fmtDate(new Date());

  b.align('center').bold(true).line('DAILY CASHFLOW SUMMARY').bold(false);
  b.line(toAscii(dateLabel));
  b.hr('-');

  b.align('left');
  b.row('Cash In (+):', fmtRs(summary.cashIn || 0));
  b.row('Cash Deposit (+):', fmtRs(summary.cashDeposit || 0));
  b.row('Cash Out (-):', fmtRs(summary.cashOut || 0));
  b.row('Cash Withdraw (-):', fmtRs(summary.cashWithdraw || 0));
  b.hr('=');

  b.bold(true).size('tall');
  b.row('NET CASH BAL:', fmtRs(summary.netBalance || 0));
  b.size('normal').bold(false);

  if (Number(summary.nonCashSales) > 0) {
    b.row('UPI / Non-Cash Sales:', fmtRs(summary.nonCashSales));
  }

  if (entries.length > 0) {
    b.hr('-');
    b.bold(true).line('Entries:').bold(false);
    entries.slice(0, 30).forEach((e) => {
      const sign = e.direction === 'in' ? '+' : '-';
      b.row(`[${e.type}] ${e.title}`, `${sign}${fmtRs(e.amount)}`);
    });
  }

  b.hr('=');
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
  const cleanBridge = String(localBridgeUrl || 'http://localhost:5000').replace(/\/+$/, '');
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

/**
 * Exact-width Thermal Browser Print (75mm / 80mm / 58mm @page receipt styling — works on Vercel cloud without localhost)
 */
export function printThermalReceiptIframe(receiptElement, settings = getPrinterSettings()) {
  if (!receiptElement) return;
  const widthMm = settings.paperWidth === '58mm' ? '58mm' : settings.paperWidth === '75mm' ? '75mm' : settings.paperWidth === '80mm' ? '80mm' : '79mm';
  const innerWidthMm = settings.paperWidth === '58mm' ? '52mm' : settings.paperWidth === '75mm' ? '68mm' : settings.paperWidth === '80mm' ? '74mm' : '72mm';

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
    font-family: 'Courier New', Courier, monospace;
    font-size: ${settings.paperWidth === '58mm' ? '10.5px' : '11px'};
    line-height: 1.35;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .small { font-size: 10px; }
  .hr-dashed { border-top: 1px dashed #000; margin: 5px 0; }
  .hr-solid { border-top: 1.5px solid #000; margin: 5px 0; }
  .flex-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
  .item-table { width: 100%; border-collapse: collapse; margin: 2px 0; }
  .item-table th { font-size: 10px; text-align: left; padding-bottom: 3px; border-bottom: 1px dashed #000; }
  .item-table td { padding: 3px 0; vertical-align: top; font-size: 10.5px; }
  .item-table .num { text-align: right; white-space: nowrap; }
  .item-name { font-weight: 600; word-break: break-word; padding-right: 4px; }
  .grand-total { font-size: 13.5px; font-weight: 800; padding: 3px 0; }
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
