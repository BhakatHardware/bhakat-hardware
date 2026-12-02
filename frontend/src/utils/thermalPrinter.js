import axios from 'axios';

/**
 * Thermal Receipt Printer Utility
 * Tuned for: ATPOS HL-300 80mm (3-Inch) USB + LAN ESC/POS Thermal Printer with Auto Cutter
 * Also supports 58mm mode if needed.
 *
 * Connection Modes:
 * 1. USB Driver / System Print (80mm CSS @page via hidden iframe — triggers Auto Cutter via driver)
 * 2. LAN Network Direct Print (TCP Port 9100 via local backend -> raw ESC/POS + Auto Cutter)
 * 3. USB Direct ESC/POS (WebUSB Printer Class 0x07 / Web Serial COM port)
 */

const SETTINGS_KEY = 'bh_printer_settings_v2';

export const DEFAULT_PRINTER_SETTINGS = {
  shopName: 'BHAKAT HARDWARE',
  tagline: 'Building Materials & General Hardware',
  address: 'Midnapore, West Bengal',
  phone: '+91 91537 60277',
  footer: 'Thank you for your business! Visit Again.',
  paperWidth: '80mm', // '80mm' (48 chars - ATPOS HL-300) or '58mm' (32 chars)
  lanIp: '192.168.1.87', // Typical default LAN IP for 80mm POS printers
  lanPort: 9100,
  autoCut: true,
  baudRate: 9600,
};

export const getPrinterSettings = () => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_PRINTER_SETTINGS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_PRINTER_SETTINGS };
};

export const savePrinterSettings = (settings) => {
  const merged = { ...DEFAULT_PRINTER_SETTINGS, ...settings };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
};

// Format number cleanly for ESC/POS (ASCII safe: "Rs.1,250")
export const fmtRs = (n) => {
  const num = Number(n || 0);
  return `Rs.${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

// Compact number without Rs. for tight table columns
const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

// Format date cleanly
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

// Sanitize text for ESC/POS ASCII ROM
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

// ESC/POS byte constants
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

  // 4-column table row for 80mm (48 chars): Item(21) + Qty(6) + Rate(9) + Amt(10) + gaps(2) = 48
  tableRow(name, qty, rate, amt) {
    if (this.charsPerLine < 44) {
      // Fallback for 58mm
      this.wrapText(name);
      return this.row(`  ${qty} x ${rate}`, amt);
    }
    const cleanName = toAscii(name).trim();
    const firstChunk = cleanName.slice(0, 21);
    const line1 =
      padRight(firstChunk, 21) +
      ' ' +
      padLeft(qty, 6) +
      ' ' +
      padLeft(rate, 9) +
      padLeft(amt, 11);
    this.line(line1);
    if (cleanName.length > 21) {
      let rest = cleanName.slice(21).trim();
      while (rest.length > 0) {
        this.line('  ' + rest.slice(0, 44));
        rest = rest.slice(44).trim();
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
    // GS V 66 3 -> Feed & Auto-Cut (ATPOS HL-300 standard ESC/POS partial cut)
    return this.raw([GS, 0x56, 0x42, 0x03]);
  }

  build() {
    return new Uint8Array(this.bytes);
  }
}

const getChars = (settings) => (settings?.paperWidth === '58mm' ? 32 : 48);

function appendStoreHeader(b, settings) {
  b.align('center')
    .bold(true)
    .size('large')
    .line(settings.shopName || 'BHAKAT HARDWARE')
    .size('normal')
    .bold(false);
  if (settings.tagline) b.line(settings.tagline);
  if (settings.address) b.line(settings.address);
  if (settings.phone) b.line(`Ph: ${settings.phone}`);
  b.hr('=');
}

/**
 * Build raw ESC/POS bytes for a Sale Receipt (80mm ATPOS HL-300)
 */
export function buildSaleEscPosBytes(sale, settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);

  b.align('left');
  b.row(`Bill No: ${sale.invoiceNumber || 'N/A'}`, fmtDate(sale.saleDate || sale.createdAt));
  b.line(`Customer: ${toAscii(sale.customerName || 'Walk-in Customer')}`);
  if (sale.customerPhone) b.line(`Mobile  : ${toAscii(sale.customerPhone)}`);
  b.hr('-');

  b.bold(true).tableRow('Item', 'Qty', 'Rate', 'Amount').bold(false);
  b.hr('-');

  (sale.items || []).forEach((item, idx) => {
    const qty = Number(item.quantity || 0);
    const rate = Number(item.sellingPrice || 0);
    const total = Number(item.totalRevenue ?? qty * rate);
    b.tableRow(
      `${idx + 1}. ${item.productName}`,
      String(qty),
      fmtNum(rate),
      fmtNum(total)
    );
  });

  b.hr('-');
  b.row('Subtotal:', fmtRs(sale.subtotal ?? sale.totalAmount));
  if (Number(sale.discount) > 0) {
    b.row('Discount:', `-${fmtRs(sale.discount)}`);
  }
  b.hr('=');

  b.bold(true).size('tall');
  b.row('GRAND TOTAL:', fmtRs(sale.totalAmount));
  b.size('normal').bold(false);

  b.hr('-');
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

  b.hr('=');
  b.align('center');
  if (settings.footer) b.wrapText(settings.footer);
  b.line('Bhakat Hardware POS');
  b.feed(4).cut();

  return b.build();
}

/**
 * Build raw ESC/POS bytes for Customer Ledger (Debt / Payment Statement)
 */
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

/**
 * Build raw ESC/POS bytes for All Pending Market Dues Summary
 */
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

/**
 * Build raw ESC/POS bytes for a Purchase Voucher
 */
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

/**
 * Build Test Print Slip for ATPOS HL-300 80mm
 */
export function buildTestEscPosBytes(settings = getPrinterSettings()) {
  const b = new EscPosBuilder(getChars(settings), settings.autoCut !== false);
  appendStoreHeader(b, settings);
  b.align('center')
    .bold(true)
    .line('ATPOS HL-300 80mm TEST OK!')
    .bold(false)
    .line(`Width: ${settings.paperWidth || '80mm'} (${getChars(settings)} chars/line)`)
    .line('Protocol: ESC/POS + Auto Cutter')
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
 * 1. LAN Network Direct ESC/POS Print (ATPOS HL-300 Ethernet Port 9100)
 * Routes raw ESC/POS bytes through local Node.js backend socket.
 * Works from Shop PC AND Mobile Phones on the same Wi-Fi!
 */
export async function printViaLan(uint8Bytes, ip, port = 9100) {
  if (!ip || !ip.trim()) {
    throw new Error('Please enter your printer LAN IP address in Printer Setup.');
  }
  const dataBase64 = uint8ToBase64(uint8Bytes);
  const res = await axios.post('/api/printer/lan', {
    ip: ip.trim(),
    port: Number(port) || 9100,
    dataBase64,
  });
  return res.data;
}

/**
 * 2. Direct USB ESC/POS via Chrome WebUSB (for USB Printer Class 0x07 devices like ATPOS HL-300)
 * Note: On Windows, if the OS printer driver owns the USB interface, use "Print 80mm (USB Driver)" instead.
 */
export async function printViaWebUsb(uint8Bytes) {
  if (!navigator.usb) {
    throw new Error('WebUSB is not supported in this browser. Use Chrome/Edge or Print 80mm (USB Driver).');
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
    throw new Error('No USB OUT endpoint found on selected device.');
  }

  try {
    await device.claimInterface(ifaceNumber);
  } catch (err) {
    throw new Error(
      'Windows USB Printer driver is already managing this printer. Please use the green "Print 80mm (USB Driver)" button instead!'
    );
  }

  await device.transferOut(outEndpoint, uint8Bytes);
  await device.releaseInterface(ifaceNumber);
}

/**
 * 3. Direct USB/COM Serial ESC/POS (for Virtual COM mode)
 */
export async function printViaWebSerial(uint8Bytes, baudRate = 9600) {
  if (!navigator.serial) {
    throw new Error('Web Serial is not supported in this browser. Use "Print 80mm (USB Driver)".');
  }

  const ports = await navigator.serial.getPorts();
  const port = ports.length > 0 ? ports[0] : await navigator.serial.requestPort();

  if (!port.readable && !port.writable) {
    await port.open({ baudRate: Number(baudRate) || 9600 });
  }

  const writer = port.writable.getWriter();
  try {
    await writer.write(uint8Bytes);
  } finally {
    writer.releaseLock();
  }
}

/**
 * 4. Standard Browser / USB Driver Print (ATPOS HL-300 Windows POS-80 Driver)
 * Formats exactly for 80mm (3 inch, 72mm printable width) and triggers printer's Auto Cutter.
 */
export function printHtmlReceipt(receiptElementHtml, paperWidth = '80mm') {
  const is58 = paperWidth === '58mm';
  const widthCss = is58 ? '58mm' : '80mm';
  const bodyWidth = is58 ? '48mm' : '72mm';
  const fontSize = is58 ? '11px' : '12px';

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    throw new Error('Could not initialize print frame.');
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt - Bhakat Hardware</title>
  <style>
    @page {
      size: ${widthCss} auto;
      margin: 0mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: ${widthCss};
      background: #ffffff;
      color: #000000;
      font-family: 'Courier New', Courier, monospace;
      font-size: ${fontSize};
      line-height: 1.38;
      -webkit-print-color-adjust: exact;
    }
    .receipt-root {
      width: ${bodyWidth};
      margin: 0 auto;
      padding: 4mm 1mm 6mm;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .shop-name { font-size: 16px; font-weight: 800; letter-spacing: 0.5px; }
    .small { font-size: 10.5px; }
    .hr-dashed { border-top: 1px dashed #000; margin: 5px 0; }
    .hr-solid { border-top: 1.5px solid #000; margin: 5px 0; }
    .flex-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
    .item-table { width: 100%; border-collapse: collapse; margin: 2px 0; }
    .item-table th { font-size: 10.5px; text-align: left; padding-bottom: 3px; border-bottom: 1px dashed #000; }
    .item-table td { padding: 3px 0; vertical-align: top; font-size: 11px; }
    .item-table .num { text-align: right; white-space: nowrap; }
    .item-name { font-weight: 600; word-break: break-word; padding-right: 4px; }
    .grand-total { font-size: 15px; font-weight: 800; padding: 3px 0; }
  </style>
</head>
<body>
  <div class="receipt-root">
    ${receiptElementHtml}
  </div>
</body>
</html>`);
  doc.close();

  iframe.onload = () => {
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
      }, 1500);
    }, 150);
  };
}
