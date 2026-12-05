import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Usb, Settings, X, CheckCircle2, Info, Sparkles, Save, Scissors, RefreshCw, Printer, Globe
} from 'lucide-react';
import {
  getPrinterSettings,
  savePrinterSettings,
  buildSaleEscPosBytes,
  buildLedgerEscPosBytes,
  buildAllLedgerSummaryEscPosBytes,
  buildPurchaseEscPosBytes,
  buildCashflowEscPosBytes,
  buildTestEscPosBytes,
  fetchUsbPrinters,
  printDirectUsb,
  printThermalReceiptIframe,
} from '../../utils/thermalPrinter';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d) =>
  (d ? new Date(d) : new Date()).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function ThermalPrintModal({
  isOpen,
  onClose,
  type = 'sale', // 'sale' | 'ledger' | 'ledger_all' | 'purchase'
  data,
  title,
}) {
  const [settings, setSettings] = useState(getPrinterSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [usbPrinters, setUsbPrinters] = useState([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [printerEnv, setPrinterEnv] = useState({
    platform: null,
    viaLocalBridge: false,
    bridgeUrl: '',
    cloudNoSpooler: false,
  });
  const receiptRef = useRef(null);

  const loadUsbPrinters = async (bridgeOverride) => {
    setLoadingPrinters(true);
    try {
      const res = await fetchUsbPrinters(bridgeOverride ?? settings.localBridgeUrl);
      setUsbPrinters(res.printers || []);
      setPrinterEnv({
        platform: res.platform || null,
        viaLocalBridge: Boolean(res.viaLocalBridge),
        bridgeUrl: res.bridgeUrl || '',
        cloudNoSpooler: Boolean(res.cloudNoSpooler),
      });
    } catch {
      setUsbPrinters([]);
      setPrinterEnv({ platform: null, viaLocalBridge: false, bridgeUrl: '', cloudNoSpooler: false });
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const loaded = getPrinterSettings();
    setSettings(loaded);
    loadUsbPrinters(loaded.localBridgeUrl);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !data) return null;

  const getEscPosBytes = (isTest = false) => {
    if (isTest) return buildTestEscPosBytes(settings);
    if (type === 'ledger') return buildLedgerEscPosBytes(data, settings);
    if (type === 'ledger_all') return buildAllLedgerSummaryEscPosBytes(data, settings);
    if (type === 'purchase') return buildPurchaseEscPosBytes(data, settings);
    if (type === 'cashflow') return buildCashflowEscPosBytes(data, settings);
    return buildSaleEscPosBytes(data, settings);
  };

  const handleDirectUsbPrint = async (isTest = false) => {
    if (!isTest && printerEnv.cloudNoSpooler && settings.usbMode !== 'webusb') {
      handleBrowserThermalPrint();
      return;
    }

    setPrinting(true);
    const toastId = toast.loading(
      isTest ? 'Printing test slip directly to USB...' : 'Printing bill directly to USB printer...'
    );
    try {
      const bytes = getEscPosBytes(isTest);
      const res = await printDirectUsb(bytes, settings, printerEnv);
      toast.success(
        res?.printerName
          ? `Printed to ${res.printerName} (USB)!`
          : isTest
          ? 'Test slip printed via USB!'
          : 'Bill printed via USB!',
        { id: toastId }
      );
    } catch (err) {
      if (err.code === 'CLOUD_NO_USB_SPOOLER') {
        toast.dismiss(toastId);
        if (!isTest) handleBrowserThermalPrint();
        else toast.error('USB test requires localhost / local bridge or WebUSB.');
      } else {
        const msg = err.response?.data?.message || err.message || 'USB print failed.';
        toast.error(msg, { id: toastId, duration: 5500 });
      }
    } finally {
      setPrinting(false);
    }
  };

  const handleBrowserThermalPrint = () => {
    if (!receiptRef.current) return;
    printThermalReceiptIframe(receiptRef.current, settings);
  };

  const handleWebUsbPrint = async () => {
    setPrinting(true);
    const toastId = toast.loading('Connecting via Chrome WebUSB...');
    try {
      const bytes = getEscPosBytes(false);
      await printDirectUsb(bytes, { ...settings, usbMode: 'webusb' }, printerEnv);
      toast.success('Printed directly via WebUSB!', { id: toastId });
    } catch (err) {
      toast.error(err.message || 'WebUSB print failed (use Thermal Browser Print if Windows printer driver is active).', {
        id: toastId,
        duration: 5000,
      });
    } finally {
      setPrinting(false);
    }
  };

  const handleSaveSettings = (e) => {
    e.preventDefault();
    const saved = savePrinterSettings(settings);
    setSettings(saved);
    setShowSettings(false);
    toast.success('USB printer settings saved!');
  };

  const modalHeading =
    title ||
    (type === 'ledger'
      ? 'Print Customer Ledger Slip'
      : type === 'ledger_all'
      ? 'Print Market Dues Summary'
      : type === 'purchase'
      ? 'Print Purchase Voucher'
      : type === 'cashflow'
      ? 'Print Daily Cashflow Summary'
      : 'Print Bill (USB Direct)');

  const renderReceiptContent = () => {
    if (type === 'ledger') {
      const history = data.history || [];
      const totalPaid = history.reduce((s, h) => s + Number(h.amountPaid || 0), 0);
      const originalTotal = Number(data.amountDue || 0) + totalPaid;

      return (
        <>
          <div className="center bold" style={{ marginBottom: 4 }}>CUSTOMER LEDGER STATEMENT</div>
          <div className="hr-dashed" />
          <div><b>Customer:</b> {data.customerName}</div>
          {data.contactNumber && <div><b>Mobile:</b> {data.contactNumber}</div>}
          <div className="flex-row"><span>Date:</span><span>{fmtDate(data.updatedAt || data.createdAt)}</span></div>
          <div className="flex-row"><span>Status:</span><span className="bold">{data.status || 'Pending'}</span></div>
          {data.description && (
            <>
              <div className="hr-dashed" />
              <div className="bold small">Items / Particulars:</div>
              <div className="small">{data.description}</div>
            </>
          )}
          {history.length > 0 && (
            <>
              <div className="hr-dashed" />
              <div className="bold small">Payment History:</div>
              {history.map((h, i) => (
                <div key={i} className="flex-row small">
                  <span>{h.date ? new Date(h.date).toLocaleDateString('en-IN') : ''} {h.note ? `(${h.note})` : ''}</span>
                  <span>{fmt(h.amountPaid)}</span>
                </div>
              ))}
            </>
          )}
          <div className="hr-solid" />
          {totalPaid > 0 && (
            <>
              <div className="flex-row small"><span>Total Billed:</span><span>{fmt(originalTotal)}</span></div>
              <div className="flex-row small"><span>Total Paid:</span><span>{fmt(totalPaid)}</span></div>
            </>
          )}
          <div className="flex-row grand-total">
            <span>BALANCE DUE:</span>
            <span>{fmt(data.amountDue || 0)}</span>
          </div>
          <div className="hr-solid" />
          <div className="center small" style={{ marginTop: 4 }}>
            {Number(data.amountDue) > 0 ? 'Please clear remaining balance at your earliest.' : 'Account Settled. Thank you!'}
          </div>
        </>
      );
    }

    if (type === 'ledger_all') {
      const pending = (Array.isArray(data) ? data : []).filter((d) => Number(d.amountDue) > 0);
      const grandTotal = pending.reduce((s, d) => s + Number(d.amountDue || 0), 0);

      return (
        <>
          <div className="center bold" style={{ marginBottom: 2 }}>PENDING MARKET DUES LEDGER</div>
          <div className="center small" style={{ marginBottom: 4 }}>{fmtDate(new Date())}</div>
          <div className="hr-dashed" />
          {pending.length === 0 ? (
            <div className="center small" style={{ padding: '8px 0' }}>No pending dues!</div>
          ) : (
            <table className="item-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="num">Due</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((d, idx) => (
                  <tr key={d._id || idx}>
                    <td className="item-name">
                      {idx + 1}. {d.customerName}
                      {d.contactNumber && <div className="small" style={{ fontWeight: 400 }}>{d.contactNumber}</div>}
                    </td>
                    <td className="num bold">{fmt(d.amountDue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="hr-solid" />
          <div className="flex-row grand-total">
            <span>TOTAL DUE:</span>
            <span>{fmt(grandTotal)}</span>
          </div>
          <div className="flex-row small"><span>Pending Customers:</span><span>{pending.length}</span></div>
          <div className="hr-solid" />
        </>
      );
    }

    if (type === 'cashflow') {
      const summary = data.summary || {};
      const entries = data.entries || [];
      return (
        <>
          <div className="center bold" style={{ marginBottom: 2 }}>DAILY CASHFLOW SUMMARY</div>
          <div className="center small" style={{ marginBottom: 4 }}>{data.dateLabel || fmtDate(new Date())}</div>
          <div className="hr-dashed" />
          <div className="flex-row small"><span>Cash In (+):</span><span className="bold">{fmt(summary.cashIn || 0)}</span></div>
          <div className="flex-row small"><span>Cash Deposit (+):</span><span className="bold">{fmt(summary.cashDeposit || 0)}</span></div>
          <div className="flex-row small"><span>Cash Out (-):</span><span className="bold">{fmt(summary.cashOut || 0)}</span></div>
          <div className="flex-row small"><span>Cash Withdraw (-):</span><span className="bold">{fmt(summary.cashWithdraw || 0)}</span></div>
          <div className="hr-solid" />
          <div className="flex-row grand-total">
            <span>NET CASH BAL:</span>
            <span>{fmt(summary.netBalance || 0)}</span>
          </div>
          {Number(summary.nonCashSales) > 0 && (
            <div className="flex-row small"><span>UPI / Non-Cash Sales:</span><span>{fmt(summary.nonCashSales)}</span></div>
          )}
          {entries.length > 0 && (
            <>
              <div className="hr-dashed" />
              <div className="bold small" style={{ marginBottom: 3 }}>Entries ({entries.length}):</div>
              {entries.slice(0, 25).map((e, idx) => (
                <div key={e._id || idx} className="flex-row small" style={{ marginBottom: 2 }}>
                  <span style={{ paddingRight: 6 }}>{e.type}: {e.title}</span>
                  <span className="bold">{e.direction === 'in' ? '+' : '-'}{fmt(e.amount)}</span>
                </div>
              ))}
            </>
          )}
        </>
      );
    }

    if (type === 'purchase') {
      return (
        <>
          <div className="center bold" style={{ marginBottom: 4 }}>SUPPLIER PURCHASE VOUCHER</div>
          <div className="hr-dashed" />
          <div className="flex-row"><span>Pur No:</span><span className="bold">{data.purchaseNumber || 'N/A'}</span></div>
          <div className="flex-row"><span>Date:</span><span>{fmtDate(data.purchaseDate || data.createdAt)}</span></div>
          <div><b>Supplier:</b> {data.supplierName || 'Walk-in Supplier'}</div>
          {data.supplierInvoiceNo && <div><b>Bill#:</b> {data.supplierInvoiceNo}</div>}
          <div className="hr-dashed" />
          <table className="item-table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Qty</th>
                <th className="num">Cost</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {(data.items || []).map((item, idx) => (
                <tr key={idx}>
                  <td className="item-name">{idx + 1}. {item.productName}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{Number(item.purchasePrice || 0).toLocaleString('en-IN')}</td>
                  <td className="num bold">{Number(item.totalCost ?? item.quantity * item.purchasePrice).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="hr-solid" />
          {Number(data.shippingCost) > 0 && (
            <div className="flex-row small"><span>Freight/Shipping:</span><span>{fmt(data.shippingCost)}</span></div>
          )}
          <div className="flex-row grand-total">
            <span>TOTAL COST:</span>
            <span>{fmt(data.totalAmount)}</span>
          </div>
          <div className="hr-dashed" />
          <div className="flex-row small"><span>Payment:</span><span>{data.paymentMode} ({data.paymentStatus})</span></div>
          {Number(data.amountDue) > 0 && (
            <div className="flex-row bold small"><span>Balance Due:</span><span>{fmt(data.amountDue)}</span></div>
          )}
        </>
      );
    }

    // Default: 'sale'
    const totalQty = (data.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
    const computedGst = (data.items || []).reduce(
      (acc, it) => {
        const rev = Number(it.totalRevenue ?? Number(it.quantity || 0) * Number(it.sellingPrice || 0));
        const rate = it.gstIncluded ? Number(it.gstRate || 0) : 0;
        if (rate > 0) {
          const taxable = it.taxableAmount !== undefined ? Number(it.taxableAmount) : Number((rev / (1 + rate / 100)).toFixed(2));
          const gst = it.gstAmount !== undefined ? Number(it.gstAmount) : Number((rev - taxable).toFixed(2));
          return { taxable: acc.taxable + taxable, gst: acc.gst + gst };
        }
        return { taxable: acc.taxable + rev, gst: acc.gst };
      },
      { taxable: 0, gst: 0 }
    );
    const finalGst = Number((data.totalGstAmount ?? computedGst.gst).toFixed(2));
    const finalTaxable = Number((data.totalTaxableAmount && finalGst > 0 ? data.totalTaxableAmount : computedGst.taxable).toFixed(2));
    const cgst = Number((finalGst / 2).toFixed(2));
    const sgst = Number((finalGst - cgst).toFixed(2));

    return (
      <>
        <div className="center bold" style={{ letterSpacing: '0.5px', marginBottom: 4 }}>RETAIL BILL / CASH MEMO</div>
        <div className="hr-dashed" />
        <div className="flex-row"><span>Bill No:</span><span className="bold">{data.invoiceNumber || 'N/A'}</span></div>
        <div className="flex-row"><span>Date:</span><span>{fmtDate(data.saleDate || data.createdAt)}</span></div>
        <div><b>Customer:</b> {data.customerName || 'Walk-in Customer'}</div>
        {data.customerPhone && <div><b>Mobile:</b> {data.customerPhone}</div>}
        <div className="hr-dashed" />
        <table className="item-table">
          <thead>
            <tr>
              <th>Item</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              <th className="num">Amt</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).map((item, idx) => (
              <tr key={idx}>
                <td className="item-name">
                  {idx + 1}. {item.productName}
                  {item.dimensionNote && (
                    <div className="small" style={{ fontWeight: 400 }}>[{item.dimensionNote}]</div>
                  )}
                  {item.gstIncluded && Number(item.gstRate) > 0 && (
                    <div className="small" style={{ fontWeight: 400 }}>({item.gstRate}% GST Incl.)</div>
                  )}
                </td>
                <td className="num">{item.quantity}{item.unit ? ` ${item.unit}` : ''}</td>
                <td className="num">{Number(item.sellingPrice || 0).toLocaleString('en-IN')}</td>
                <td className="num bold">{Number(item.totalRevenue ?? item.quantity * item.sellingPrice).toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="hr-dashed" />
        <div className="flex-row small">
          <span>Items: {(data.items || []).length}</span>
          <span>Total Qty: {totalQty}</span>
        </div>
        {finalGst > 0 && (
          <>
            <div className="hr-dashed" />
            <div className="bold small">GST BREAKUP (INCLUDED IN RATE)</div>
            <div className="flex-row small"><span>Taxable Value:</span><span>{fmt(finalTaxable)}</span></div>
            <div className="flex-row small"><span>CGST (Incl.):</span><span>{fmt(cgst)}</span></div>
            <div className="flex-row small"><span>SGST (Incl.):</span><span>{fmt(sgst)}</span></div>
            <div className="flex-row small bold"><span>Total GST Included:</span><span>{fmt(finalGst)}</span></div>
          </>
        )}
        <div className="hr-solid" />
        <div className="flex-row grand-total">
          <span>{finalGst > 0 ? 'TOTAL (INCL GST):' : 'GRAND TOTAL:'}</span>
          <span>{fmt(data.totalAmount)}</span>
        </div>
        <div className="hr-solid" />
        <div className="flex-row small"><span>Payment:</span><span>{data.paymentMode || 'Cash'} ({data.paymentStatus || 'Paid'})</span></div>
        {Number(data.amountPaid) > 0 && Number(data.amountDue) > 0 && (
          <div className="flex-row small"><span>Amount Paid:</span><span>{fmt(data.amountPaid)}</span></div>
        )}
        {Number(data.amountDue) > 0 && (
          <div className="flex-row bold"><span>BALANCE DUE:</span><span>{fmt(data.amountDue)}</span></div>
        )}
        {data.note && <div className="small" style={{ marginTop: 3 }}>Note: {data.note}</div>}
      </>
    );
  };

  const detectedThermal = usbPrinters.find((p) => p.isUsb && p.isThermalHint) || usbPrinters.find((p) => p.isThermalHint) || usbPrinters.find((p) => p.isUsb);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.72)',
              backdropFilter: 'blur(6px)',
            }}
          />

          {/* Modal Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              zIndex: 1,
              width: '100%',
              maxWidth: 800,
              maxHeight: '92vh',
              background: '#ffffff',
              borderRadius: 16,
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.35)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderBottom: '1px solid var(--color-border)',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: 'rgba(101, 163, 13, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--color-lime-dark)',
                  }}
                >
                  <Usb size={19} />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--color-dark)' }}>
                    {modalHeading}
                  </h2>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span>ATPOS HL-300 • {settings.paperWidth || '79mm'} Thermal</span>
                    {printerEnv.viaLocalBridge && (
                      <span style={{ color: '#16a34a', fontWeight: 700 }}>· Local PC USB Bridge</span>
                    )}
                    {printerEnv.cloudNoSpooler && (
                      <span style={{ color: '#2563eb', fontWeight: 700 }}>· Cloud Mode</span>
                    )}
                    {settings.autoCut !== false && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--color-lime-dark)', fontWeight: 600 }}>
                        <Scissors size={11} /> Auto-Cut
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowSettings((s) => !s)}
                  className="btn-outline"
                  style={{ padding: '6px 12px', fontSize: '0.8rem', gap: 6 }}
                >
                  <Settings size={14} />
                  {showSettings ? 'Back to Print' : 'USB Setup'}
                </button>
                <button onClick={onClose} className="btn-ghost" style={{ padding: 8 }}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: 20,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: 20,
                background: '#f8fafc',
              }}
            >
              {/* Left: Thermal Paper Live Preview */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-ash)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                  {settings.paperWidth === '58mm'
                    ? '58mm (2-Inch)'
                    : settings.paperWidth === '75mm'
                    ? '75mm (Compact)'
                    : settings.paperWidth === '80mm'
                    ? '80mm (Wide 3-Inch)'
                    : '79mm (Thermal Roll)'}{' '}
                  Receipt Preview
                </div>

                <div
                  style={{
                    width: settings.paperWidth === '58mm' ? 240 : settings.paperWidth === '75mm' ? 290 : settings.paperWidth === '80mm' ? 320 : 306,
                    background: '#ffffff',
                    color: '#0f172a',
                    padding: '14px 12px 22px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    fontFamily: "'Courier New', Courier, monospace",
                    fontSize: settings.paperWidth === '58mm' ? '10.5px' : '11px',
                    lineHeight: 1.38,
                  }}
                >
                  <div ref={receiptRef}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '0.6px' }}>
                        {settings.shopName}
                      </div>
                      {settings.tagline && <div style={{ fontSize: 10.5, marginTop: 1 }}>{settings.tagline}</div>}
                      {settings.address && <div style={{ fontSize: 10.5, marginTop: 1 }}>{settings.address}</div>}
                      {settings.phone && <div style={{ fontSize: 10.5 }}>Ph: {settings.phone}</div>}
                      {settings.gstin && <div style={{ fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>GSTIN: {String(settings.gstin).toUpperCase()}</div>}
                    </div>
                    <div style={{ borderTop: '1.5px solid #000', borderBottom: '1px solid #000', height: 3, margin: '6px 0' }} />

                    <div className="receipt-body-preview">
                      {renderReceiptContent()}
                    </div>

                    <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
                    <div style={{ textAlign: 'center', fontSize: 10.5 }}>
                      {settings.footer && <div>{settings.footer}</div>}
                      <div>Bhakat Hardware POS</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Single Direct USB Print Action & Setup */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {!showSettings ? (
                  <>
                    <div className="glass-card" style={{ padding: 20 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: 6 }}>
                        {printerEnv.cloudNoSpooler && settings.usbMode !== 'webusb'
                          ? `${settings.paperWidth || '79mm'} Thermal Print (Cloud Mode)`
                          : 'Direct USB Thermal Print'}
                      </div>
                      <p style={{ fontSize: '0.8rem', color: 'var(--color-ash)', marginBottom: 16 }}>
                        {printerEnv.cloudNoSpooler && settings.usbMode !== 'webusb'
                          ? `Prints cleanly at exact ${settings.paperWidth || '79mm'} receipt width through your browser/Windows printer driver.`
                          : printerEnv.viaLocalBridge
                          ? `Bridged from Vercel to your shop PC (${printerEnv.bridgeUrl}) for silent USB auto-cut printing.`
                          : 'Sends the bill straight to your USB ATPOS HL-300 printer & cuts automatically — no browser A4 print popup.'}
                      </p>

                      {/* Selected / Detected Printer Badge */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          background: printerEnv.cloudNoSpooler ? '#eff6ff' : 'var(--color-surface)',
                          border: printerEnv.cloudNoSpooler ? '1px solid #bfdbfe' : '1px solid var(--color-border)',
                          borderRadius: 10,
                          marginBottom: 14,
                          fontSize: '0.8rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {printerEnv.cloudNoSpooler ? (
                            <Globe size={15} color="#2563eb" />
                          ) : (
                            <Usb size={15} color="var(--color-lime-dark)" />
                          )}
                          <span>
                            <b>Target:</b>{' '}
                            {settings.usbMode === 'webusb'
                              ? 'Direct WebUSB Device'
                              : printerEnv.cloudNoSpooler
                              ? `Cloud Host (Use ${settings.paperWidth || '79mm'} Driver Print)`
                              : settings.usbPrinterName && settings.usbPrinterName !== 'auto'
                              ? settings.usbPrinterName
                              : detectedThermal
                              ? `Auto (${detectedThermal.name})`
                              : 'Auto-Detect USB Printer'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => loadUsbPrinters()}
                          className="btn-ghost"
                          style={{ padding: 4 }}
                          title="Refresh USB printers / check local shop PC bridge"
                        >
                          <RefreshCw size={13} className={loadingPrinters ? 'animate-spin' : ''} />
                        </button>
                      </div>

                      {/* Primary Print Action */}
                      {printerEnv.cloudNoSpooler && settings.usbMode !== 'webusb' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <button
                            type="button"
                            onClick={handleBrowserThermalPrint}
                            className="btn-primary"
                            style={{
                              width: '100%',
                              justifyContent: 'center',
                              padding: '14px 18px',
                              gap: 10,
                              borderRadius: 12,
                              fontSize: '0.95rem',
                              fontWeight: 700,
                            }}
                          >
                            <Printer size={19} />
                            <span>Print {settings.paperWidth || '79mm'} Receipt Now</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleWebUsbPrint}
                            disabled={printing}
                            className="btn-outline"
                            style={{
                              width: '100%',
                              justifyContent: 'center',
                              padding: '9px 14px',
                              gap: 8,
                              borderRadius: 10,
                              fontSize: '0.8rem',
                            }}
                          >
                            <Usb size={15} />
                            <span>{printing ? 'Connecting WebUSB...' : 'Or Pair & Print via Chrome WebUSB'}</span>
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => handleDirectUsbPrint(false)}
                            disabled={printing}
                            className="btn-primary"
                            style={{
                              width: '100%',
                              justifyContent: 'center',
                              padding: '14px 18px',
                              gap: 10,
                              borderRadius: 12,
                              fontSize: '0.95rem',
                              fontWeight: 700,
                            }}
                          >
                            <Printer size={19} />
                            <span>{printing ? 'Printing via USB...' : 'Print Bill Now (USB)'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleBrowserThermalPrint}
                            className="btn-ghost"
                            style={{
                              width: '100%',
                              justifyContent: 'center',
                              padding: '7px 12px',
                              fontSize: '0.78rem',
                              gap: 6,
                            }}
                          >
                            <Printer size={14} /> {settings.paperWidth || '79mm'} Browser Print Fallback
                          </button>
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        padding: 15,
                        borderRadius: 12,
                        background: printerEnv.cloudNoSpooler ? '#eff6ff' : 'rgba(101, 163, 13, 0.06)',
                        border: printerEnv.cloudNoSpooler ? '1px solid #bfdbfe' : '1px solid rgba(101, 163, 13, 0.2)',
                        fontSize: '0.8rem',
                        color: 'var(--color-dark-muted)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: printerEnv.cloudNoSpooler ? '#1d4ed8' : 'var(--color-lime-dark)', marginBottom: 6 }}>
                        <Info size={15} />{' '}
                        {printerEnv.cloudNoSpooler ? 'Printing From Vercel (Cloud)' : 'Zero-Popup USB Printing'}
                      </div>
                      <p style={{ margin: 0, lineHeight: 1.55 }}>
                        {printerEnv.cloudNoSpooler
                          ? `Render cloud server cannot reach a physical USB cable directly. Click "Print ${settings.paperWidth || '79mm'} Receipt Now" above and pick your ATPOS printer (select Margins: None / Scale: 100% once in Chrome), OR run your local backend on this Windows PC (localhost:5000) and hit Refresh above for silent auto-cut printing even from Vercel.`
                          : 'Plug the ATPOS HL-300 USB cable into this Windows PC and install its driver. Click USB Setup above once if you want to lock a specific USB printer name or test the cutter.'}
                      </p>
                    </div>
                  </>
                ) : (
                  /* USB Printer Setup Panel */
                  <form onSubmit={handleSaveSettings} className="glass-card" style={{ padding: 18 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 12 }}>
                      USB Printer & Receipt Setup
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <label className="input-label" style={{ marginBottom: 0 }}>Windows USB Printer</label>
                          <button
                            type="button"
                            onClick={() => loadUsbPrinters()}
                            className="btn-ghost"
                            style={{ padding: '2px 6px', fontSize: '0.72rem', gap: 4 }}
                          >
                            <RefreshCw size={12} className={loadingPrinters ? 'animate-spin' : ''} /> Refresh
                          </button>
                        </div>
                        <select
                          className="input-field"
                          value={settings.usbPrinterName || 'auto'}
                          onChange={(e) => setSettings({ ...settings, usbPrinterName: e.target.value })}
                        >
                          <option value="auto">Auto-Detect USB Thermal Printer (Recommended)</option>
                          {usbPrinters.map((p) => (
                            <option key={p.name} value={p.name}>
                              {p.name} ({p.portName})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="input-label">USB Connection Mode</label>
                        <select
                          className="input-field"
                          value={settings.usbMode || 'windows'}
                          onChange={(e) => setSettings({ ...settings, usbMode: e.target.value })}
                        >
                          <option value="windows">Windows USB Driver (Direct RAW Spooler)</option>
                          <option value="webusb">Chrome WebUSB (No Windows Driver)</option>
                        </select>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label className="input-label">Shop Name</label>
                          <input
                            className="input-field"
                            value={settings.shopName}
                            onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="input-label">GSTIN</label>
                          <input
                            className="input-field"
                            value={settings.gstin || ''}
                            onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="input-label">Address</label>
                        <input
                          className="input-field"
                          value={settings.address}
                          onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label className="input-label">Tagline</label>
                          <input
                            className="input-field"
                            value={settings.tagline || ''}
                            onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="input-label">Phone</label>
                          <input
                            className="input-field"
                            value={settings.phone}
                            onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="input-label">Receipt Footer Message</label>
                        <input
                          className="input-field"
                          value={settings.footer}
                          onChange={(e) => setSettings({ ...settings, footer: e.target.value })}
                        />
                      </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div>
                            <label className="input-label">Paper Width</label>
                            <select
                              className="input-field"
                              value={settings.paperWidth || '79mm'}
                              onChange={(e) => setSettings({ ...settings, paperWidth: e.target.value })}
                            >
                              <option value="79mm">79mm (ATPOS HL-300 Default · 44 chars)</option>
                              <option value="75mm">75mm (Compact · 42 chars)</option>
                              <option value="80mm">80mm (Wide 3-Inch · 46 chars)</option>
                              <option value="58mm">58mm (2-Inch · 32 chars)</option>
                            </select>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', paddingTop: 20 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                              <input
                                type="checkbox"
                                checked={settings.autoCut !== false}
                                onChange={(e) => setSettings({ ...settings, autoCut: e.target.checked })}
                              />
                              Auto-Cutter
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="input-label">Local Shop PC Bridge URL (for Vercel Cloud)</label>
                          <input
                            className="input-field"
                            placeholder="http://localhost:5000"
                            value={settings.localBridgeUrl || 'http://localhost:5000'}
                            onChange={(e) => setSettings({ ...settings, localBridgeUrl: e.target.value })}
                          />
                        </div>

                      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                        <button type="submit" className="btn-primary" style={{ flex: 1, gap: 6, padding: '9px 14px' }}>
                          <Save size={14} /> Save Setup
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectUsbPrint(true)}
                          disabled={printing}
                          className="btn-outline"
                          style={{ padding: '9px 14px', fontSize: '0.8rem', gap: 6 }}
                        >
                          <Sparkles size={14} /> Test USB Print
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
                  <button type="button" onClick={onClose} className="btn-ghost" style={{ gap: 6 }}>
                    <CheckCircle2 size={16} /> Close
                  </button>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Scoped preview helper CSS */}
          <style>{`
            .receipt-body-preview .center { text-align: center; }
            .receipt-body-preview .bold { font-weight: 700; }
            .receipt-body-preview .small { font-size: 10.5px; }
            .receipt-body-preview .hr-dashed { border-top: 1px dashed #000; margin: 5px 0; }
            .receipt-body-preview .hr-solid { border-top: 1.5px solid #000; margin: 5px 0; }
            .receipt-body-preview .flex-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
            .receipt-body-preview .item-table { width: 100%; border-collapse: collapse; margin: 2px 0; }
            .receipt-body-preview .item-table th { font-size: 10.5px; text-align: left; padding-bottom: 3px; border-bottom: 1px dashed #000; }
            .receipt-body-preview .item-table td { padding: 3px 0; vertical-align: top; font-size: 11px; }
            .receipt-body-preview .item-table .num { text-align: right; white-space: nowrap; }
            .receipt-body-preview .item-name { font-weight: 600; word-break: break-word; padding-right: 4px; }
            .receipt-body-preview .grand-total { font-size: 14px; font-weight: 800; padding: 3px 0; }
          `}</style>
        </div>
      )}
    </AnimatePresence>
  );
}

export default ThermalPrintModal;
