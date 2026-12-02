import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Printer, Network, Usb, Settings, X, CheckCircle2, Info, Sparkles, Save, Scissors
} from 'lucide-react';
import {
  getPrinterSettings,
  savePrinterSettings,
  buildSaleEscPosBytes,
  buildLedgerEscPosBytes,
  buildAllLedgerSummaryEscPosBytes,
  buildPurchaseEscPosBytes,
  buildTestEscPosBytes,
  printViaLan,
  printViaWebUsb,
  printHtmlReceipt,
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
  const [printingMode, setPrintingMode] = useState(''); // 'html' | 'lan' | 'usb' | ''
  const receiptRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setSettings(getPrinterSettings());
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
    return buildSaleEscPosBytes(data, settings);
  };

  const handleSystemPrint = () => {
    if (!receiptRef.current) return;
    setPrintingMode('html');
    try {
      printHtmlReceipt(receiptRef.current.innerHTML, settings.paperWidth);
      toast.success('Sent to printer!');
    } catch (err) {
      toast.error(err.message || 'Print failed.');
    } finally {
      setTimeout(() => setPrintingMode(''), 500);
    }
  };

  const handleLanPrint = async (isTest = false) => {
    setPrintingMode('lan');
    const toastId = toast.loading(`Sending ESC/POS to ATPOS HL-300 (${settings.lanIp}:${settings.lanPort})...`);
    try {
      const bytes = getEscPosBytes(isTest);
      await printViaLan(bytes, settings.lanIp, settings.lanPort);
      toast.success(isTest ? 'Test slip printed & cut via LAN!' : 'Printed & auto-cut via LAN!', { id: toastId });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'LAN print failed.', { id: toastId, duration: 5000 });
    } finally {
      setPrintingMode('');
    }
  };

  const handleWebUsbPrint = async (isTest = false) => {
    setPrintingMode('usb');
    const toastId = toast.loading('Connecting to USB printer (ESC/POS)...');
    try {
      const bytes = getEscPosBytes(isTest);
      await printViaWebUsb(bytes);
      toast.success(isTest ? 'Test slip printed via USB!' : 'Printed & auto-cut via USB!', { id: toastId });
    } catch (err) {
      toast.error(err.message || 'Direct USB failed. Use "Print 80mm (USB Driver)".', { id: toastId, duration: 5000 });
    } finally {
      setPrintingMode('');
    }
  };

  const handleSaveSettings = (e) => {
    e.preventDefault();
    const saved = savePrinterSettings(settings);
    setSettings(saved);
    setShowSettings(false);
    toast.success('ATPOS HL-300 settings saved!');
  };

  const modalHeading =
    title ||
    (type === 'ledger'
      ? 'Print Customer Ledger Slip'
      : type === 'ledger_all'
      ? 'Print Market Dues Summary'
      : type === 'purchase'
      ? 'Print Purchase Voucher'
      : 'Print 80mm Thermal Receipt');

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
          {Number(data.discount) > 0 && (
            <div className="flex-row small"><span>Discount:</span><span>-{fmt(data.discount)}</span></div>
          )}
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

    // Default: 'sale' — crisp 4-column 80mm receipt table
    return (
      <>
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
                <td className="item-name">{idx + 1}. {item.productName}</td>
                <td className="num">{item.quantity}</td>
                <td className="num">{Number(item.sellingPrice || 0).toLocaleString('en-IN')}</td>
                <td className="num bold">{Number(item.totalRevenue ?? item.quantity * item.sellingPrice).toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="hr-dashed" />
        <div className="flex-row small"><span>Subtotal:</span><span>{fmt(data.subtotal ?? data.totalAmount)}</span></div>
        {Number(data.discount) > 0 && (
          <div className="flex-row small"><span>Discount:</span><span>-{fmt(data.discount)}</span></div>
        )}
        <div className="hr-solid" />
        <div className="flex-row grand-total">
          <span>GRAND TOTAL:</span>
          <span>{fmt(data.totalAmount)}</span>
        </div>
        <div className="hr-dashed" />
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
              maxWidth: 820,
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
                  <Printer size={19} />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--color-dark)' }}>
                    {modalHeading}
                  </h2>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>ATPOS HL-300 • {settings.paperWidth} (3-Inch) USB + LAN • ESC/POS</span>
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
                  {showSettings ? 'Back to Print' : 'Printer Setup'}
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
                  {settings.paperWidth === '58mm' ? '58mm (2-Inch)' : '80mm (3-Inch)'} Thermal Paper Preview
                </div>

                <div
                  style={{
                    width: settings.paperWidth === '58mm' ? 250 : 330,
                    background: '#ffffff',
                    color: '#0f172a',
                    padding: '16px 14px 24px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                    fontFamily: "'Courier New', Courier, monospace",
                    fontSize: settings.paperWidth === '58mm' ? '11px' : '11.5px',
                    lineHeight: 1.4,
                  }}
                >
                  <div ref={receiptRef}>
                    <div className="center" style={{ textAlign: 'center' }}>
                      <div className="shop-name" style={{ fontSize: 15, fontWeight: 800 }}>
                        {settings.shopName}
                      </div>
                      {settings.tagline && <div className="small" style={{ fontSize: 10.5 }}>{settings.tagline}</div>}
                      {settings.address && <div className="small" style={{ fontSize: 10.5 }}>{settings.address}</div>}
                      {settings.phone && <div className="small" style={{ fontSize: 10.5 }}>Ph: {settings.phone}</div>}
                    </div>
                    <div style={{ borderTop: '1.5px solid #000', margin: '6px 0' }} />

                    <div className="receipt-body-preview">
                      {renderReceiptContent()}
                    </div>

                    <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
                    <div className="center small" style={{ textAlign: 'center', fontSize: 10.5 }}>
                      {settings.footer && <div>{settings.footer}</div>}
                      <div>Bhakat Hardware POS</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Print Actions & ATPOS HL-300 Settings */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {!showSettings ? (
                  <>
                    <div className="glass-card" style={{ padding: 18 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 12 }}>
                        Print to ATPOS HL-300 (80mm)
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {/* Option 1: USB Driver / Windows Print (Recommended for USB Wired) */}
                        <button
                          type="button"
                          onClick={handleSystemPrint}
                          disabled={!!printingMode}
                          className="btn-primary"
                          style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            padding: '12px 16px',
                            gap: 12,
                            borderRadius: 10,
                          }}
                        >
                          <Printer size={18} />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: '0.875rem', fontWeight: 700 }}>
                              Print 80mm (USB Driver / System)
                            </div>
                            <div style={{ fontSize: '0.7rem', opacity: 0.85, fontWeight: 500 }}>
                              Recommended for USB cable on Windows PC (auto-cuts)
                            </div>
                          </div>
                        </button>

                        {/* Option 2: LAN Network Direct ESC/POS (Ethernet Port 9100) */}
                        <button
                          type="button"
                          onClick={() => handleLanPrint(false)}
                          disabled={!!printingMode}
                          className="btn-outline"
                          style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            padding: '11px 16px',
                            gap: 12,
                            borderRadius: 10,
                            background: '#ffffff',
                          }}
                        >
                          <Network size={18} color="#2563eb" />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-dark)' }}>
                              LAN Direct ESC/POS ({settings.lanIp}:{settings.lanPort})
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                              1-click silent print + auto-cut from PC or Phone on Wi-Fi
                            </div>
                          </div>
                        </button>

                        {/* Option 3: Direct USB ESC/POS via WebUSB */}
                        <button
                          type="button"
                          onClick={() => handleWebUsbPrint(false)}
                          disabled={!!printingMode}
                          className="btn-outline"
                          style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            padding: '11px 16px',
                            gap: 12,
                            borderRadius: 10,
                            background: '#ffffff',
                          }}
                        >
                          <Usb size={18} color="var(--color-lime-dark)" />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-dark)' }}>
                              USB Direct ESC/POS (Raw WebUSB)
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                              Direct USB ESC/POS without dialog (if driver not claiming port)
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Quick Guide for ATPOS HL-300 */}
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 12,
                        background: 'rgba(101, 163, 13, 0.06)',
                        border: '1px solid rgba(101, 163, 13, 0.2)',
                        fontSize: '0.8rem',
                        color: 'var(--color-dark-muted)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--color-lime-dark)', marginBottom: 6 }}>
                        <Info size={15} /> ATPOS HL-300 (80mm USB + LAN) Setup Tips
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <li><b>USB Wired on Shop PC:</b> Install the 80mm POS driver from the included CD/link, plug USB, click <b>Print 80mm (USB Driver)</b> & pick <b>POS-80 / ATPOS</b>. Auto-cutter cuts every bill cleanly!</li>
                        <li><b>LAN Cable (Best!):</b> Plug the printer's LAN port into your shop Wi-Fi router, set its IP in <b>Printer Setup</b> (default printed on self-test page when holding FEED + turning ON), then both PC & Phones print in 1 click!</li>
                      </ul>
                    </div>
                  </>
                ) : (
                  /* Printer Settings Panel */
                  <form onSubmit={handleSaveSettings} className="glass-card" style={{ padding: 18 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 12 }}>
                      ATPOS HL-300 & Receipt Settings
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div>
                        <label className="input-label">Shop Name</label>
                        <input
                          className="input-field"
                          value={settings.shopName}
                          onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="input-label">Tagline / Subtitle</label>
                        <input
                          className="input-field"
                          value={settings.tagline}
                          onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label className="input-label">Address</label>
                          <input
                            className="input-field"
                            value={settings.address}
                            onChange={(e) => setSettings({ ...settings, address: e.target.value })}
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
                            value={settings.paperWidth}
                            onChange={(e) => setSettings({ ...settings, paperWidth: e.target.value })}
                          >
                            <option value="80mm">80mm (3 Inch - ATPOS HL-300)</option>
                            <option value="58mm">58mm (2 Inch)</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', paddingTop: 20 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                            <input
                              type="checkbox"
                              checked={settings.autoCut !== false}
                              onChange={(e) => setSettings({ ...settings, autoCut: e.target.checked })}
                            />
                            Enable Auto-Cutter
                          </label>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
                        <div>
                          <label className="input-label">Printer LAN IP (RJ45)</label>
                          <input
                            className="input-field"
                            placeholder="192.168.1.87"
                            value={settings.lanIp}
                            onChange={(e) => setSettings({ ...settings, lanIp: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="input-label">LAN Port</label>
                          <input
                            className="input-field"
                            type="number"
                            value={settings.lanPort}
                            onChange={(e) => setSettings({ ...settings, lanPort: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                        <button type="submit" className="btn-primary" style={{ flex: 1, gap: 6, padding: '9px 14px' }}>
                          <Save size={14} /> Save Settings
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLanPrint(true)}
                          className="btn-outline"
                          style={{ padding: '9px 12px', fontSize: '0.8rem', gap: 6 }}
                        >
                          <Sparkles size={14} /> Test LAN
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWebUsbPrint(true)}
                          className="btn-outline"
                          style={{ padding: '9px 12px', fontSize: '0.8rem', gap: 6 }}
                        >
                          <Usb size={14} /> Test USB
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

          {/* Scoped preview helper CSS so HTML preview matches printed iframe */}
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
