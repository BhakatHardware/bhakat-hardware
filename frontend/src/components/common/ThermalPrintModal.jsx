import { Fragment, useState, useEffect, useRef } from 'react';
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
  THERMAL_RECEIPT_RULES,
  fetchUsbPrinters,
  printDirectUsb,
  printThermalReceiptIframe,
} from '../../utils/thermalPrinter';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtQty = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 4 });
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
          <div className="doc-title">CUSTOMER LEDGER STATEMENT</div>
          <div className="meta-list">
            <div><b>Customer:</b> {data.customerName}</div>
            {data.contactNumber && <div><b>Mobile:</b> {data.contactNumber}</div>}
            <div className="flex-row"><span>Record Date:</span><span>{fmtDate(data.date || data.createdAt)}</span></div>
            {data.updatedAt && data.updatedAt !== data.createdAt && (
              <div className="flex-row"><span>Last Updated:</span><span>{fmtDate(data.updatedAt)}</span></div>
            )}
            <div className="flex-row"><span>Account Status:</span><span className="bold">{data.status || 'Pending'}</span></div>
          </div>

          {data.description && (
            <div className="section-block" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
              <div className="section-title">Particulars / Items Taken</div>
              <div className="small">{data.description}</div>
            </div>
          )}

          {history.length > 0 && (
            <div className="section-block">
              <div className="section-title">Payment History ({history.length})</div>
              {history.map((h, i) => (
                <div key={i} className="flex-row small">
                  <span>{i + 1}. {h.date ? new Date(h.date).toLocaleDateString('en-IN') : '-'}{h.note ? ` - ${h.note}` : ''}</span>
                  <span className="bold">{fmt(h.amountPaid)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="section-block total-block-top" style={{ marginTop: 8 }}>
            <div className="flex-row small"><span>Total Billed / Principal:</span><span>{fmt(originalTotal)}</span></div>
            <div className="flex-row small"><span>Total Paid Till Date:</span><span>{fmt(totalPaid)}</span></div>
            <div className="grand-total" style={{ marginTop: 4 }}>
              <span>BALANCE DUE:</span>
              <span>{fmt(data.amountDue || 0)}</span>
            </div>
          </div>

          <div className="center small" style={{ marginTop: 4 }}>
            {Number(data.amountDue) > 0 ? 'Please clear remaining balance at your earliest.' : 'Account Settled. Thank you!'}
          </div>
        </>
      );
    }

    if (type === 'ledger_all') {
      const debitList = Array.isArray(data) ? data : (data?.debits || []);
      const creditList = Array.isArray(data) ? [] : (data?.credits || []);
      const pending = debitList.filter((d) => Number(d.amountDue) > 0);
      const credits = creditList.filter((c) => Number(c.creditAmount) > 0);
      const grandTotalDebit = pending.reduce((s, d) => s + Number(d.amountDue || 0), 0);
      const grandTotalCredit = credits.reduce((s, c) => s + Number(c.creditAmount || 0), 0);

      return (
        <>
          <div className="doc-title">CUSTOMER DUES &amp; CREDITS SUMMARY</div>
          <div className="center small" style={{ marginBottom: 6 }}>Printed: {fmtDate(new Date())}</div>

          <div className="section-title">
            Debit Remaining - Customer Owes Shop ({pending.length})
          </div>
          {pending.length === 0 ? (
            <div className="center small" style={{ padding: '4px 0' }}>No pending customer debits.</div>
          ) : (
            <table className="item-table">
              <thead>
                <tr>
                  <th>Customer / Details</th>
                  <th className="num">Due Amt</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((d, idx) => (
                  <tr key={d._id || idx}>
                    <td className="item-name">
                      {idx + 1}. {d.customerName}
                      {(d.contactNumber || d.reference) && (
                        <div className="item-sub">
                          {[d.contactNumber ? `Ph: ${d.contactNumber}` : '', d.reference || ''].filter(Boolean).join(' | ')}
                        </div>
                      )}
                      {d.details && <div className="item-sub">{d.details}</div>}
                    </td>
                    <td className="num bold">{fmt(d.amountDue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex-row bold small" style={{ marginTop: 4 }}>
            <span>Total Debit Due ({pending.length}):</span>
            <span>{fmt(grandTotalDebit)}</span>
          </div>

          {credits.length > 0 && (
            <div className="section-block" style={{ borderTop: '1px dashed #000', marginTop: 6 }}>
              <div className="section-title">
                Credit Remaining - Customer Credit ({credits.length})
              </div>
              <table className="item-table">
                <thead>
                  <tr>
                    <th>Customer / Credit Type</th>
                    <th className="num">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {credits.map((c, idx) => (
                    <tr key={c._id || idx}>
                      <td className="item-name">
                        {idx + 1}. {c.customerName}
                        {(c.contactNumber || c.reference || c.creditType) && (
                          <div className="item-sub">
                            {[c.contactNumber ? `Ph: ${c.contactNumber}` : '', c.reference || '', c.creditType || '']
                              .filter(Boolean)
                              .join(' | ')}
                          </div>
                        )}
                        {c.details && <div className="item-sub">{c.details}</div>}
                      </td>
                      <td className="num bold">{fmt(c.creditAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex-row bold small" style={{ marginTop: 4 }}>
                <span>Total Credit Held ({credits.length}):</span>
                <span>{fmt(grandTotalCredit)}</span>
              </div>
            </div>
          )}

          <div className="total-block-top" style={{ marginTop: 6 }}>
            <div className="flex-row small"><span>Total Debit Receivable:</span><span>{fmt(grandTotalDebit)}</span></div>
            <div className="flex-row small"><span>Less Total Credit Held:</span><span>-{fmt(grandTotalCredit)}</span></div>
            <div className="grand-total" style={{ marginTop: 3 }}>
              <span>NET MARKET BALANCE:</span>
              <span>{fmt(grandTotalDebit - grandTotalCredit)}</span>
            </div>
            <div className="flex-row small" style={{ marginTop: 2 }}>
              <span>Open Debits: {pending.length}</span>
              <span>Open Credits: {credits.length}</span>
            </div>
          </div>
        </>
      );
    }

    if (type === 'cashflow') {
      const summary = data.summary || {};
      const entries = data.entries || [];
      const ownerAdj = Number(summary.ownerAdjustmentNet || 0);
      const managerAdj = Number(summary.managerAdjustmentNet || 0);

      return (
        <>
          <div className="doc-title">DAILY CASHFLOW REPORT</div>
          <div className="meta-list">
            <div className="flex-row"><span>Period:</span><span className="bold">{data.dateLabel || fmtDate(new Date())}</span></div>
            <div className="flex-row"><span>Printed:</span><span>{fmtDate(new Date())}</span></div>
          </div>

          <div className="section-title">Owner Cashbox</div>
          <div className="flex-row small"><span>Owner Cash In:</span><span>+{fmt(summary.ownerIn || 0)}</span></div>
          <div className="flex-row small"><span>Owner Cash Out:</span><span>-{fmt(summary.ownerOut || 0)}</span></div>
          {ownerAdj !== 0 && (
            <div className="flex-row small"><span>Owner Adjustment:</span><span>{ownerAdj > 0 ? `+${fmt(ownerAdj)}` : `-${fmt(Math.abs(ownerAdj))}`}</span></div>
          )}
          <div className="flex-row small bold"><span>Owner Period Net:</span><span>{fmt(summary.ownerNet || 0)}</span></div>
          {summary.cumulative && (
            <div className="flex-row small bold"><span>Owner Box Balance:</span><span>{fmt(summary.cumulative.ownerBalance || 0)}</span></div>
          )}

          <div className="section-title" style={{ marginTop: 6 }}>Manager Cashbox</div>
          <div className="flex-row small"><span>Manager Cash In:</span><span>+{fmt(summary.managerIn || 0)}</span></div>
          <div className="flex-row small"><span>Manager Cash Out:</span><span>-{fmt(summary.managerOut || 0)}</span></div>
          {managerAdj !== 0 && (
            <div className="flex-row small"><span>Manager Adjustment:</span><span>{managerAdj > 0 ? `+${fmt(managerAdj)}` : `-${fmt(Math.abs(managerAdj))}`}</span></div>
          )}
          <div className="flex-row small bold"><span>Manager Period Net:</span><span>{fmt(summary.managerNet || 0)}</span></div>
          {summary.cumulative && (
            <div className="flex-row small bold"><span>Manager Box Balance:</span><span>{fmt(summary.cumulative.managerBalance || 0)}</span></div>
          )}

          <div className="total-block-top" style={{ marginTop: 6 }}>
            <div className="grand-total">
              <span>TOTAL SHOP CASH:</span>
              <span>{fmt(summary.cumulative?.totalBalance ?? summary.netBalance ?? 0)}</span>
            </div>
            {summary.cumulative && Number(summary.cumulative.totalBalance) !== Number(summary.netBalance) && (
              <div className="flex-row small" style={{ marginTop: 2 }}>
                <span>Period Net Total:</span>
                <span className="bold">{fmt(summary.netBalance || 0)}</span>
              </div>
            )}
            {Number(summary.nonCashSales) > 0 && (
              <div className="flex-row small" style={{ marginTop: 2 }}>
                <span>UPI / Non-Cash Collections:</span>
                <span className="bold">{fmt(summary.nonCashSales)}</span>
              </div>
            )}
          </div>

          {entries.length > 0 && (
            <div className="section-block" style={{ borderTop: 'none', paddingTop: 0 }}>
              <div className="section-title">Cashflow Entries ({entries.length})</div>
              {entries.slice(0, 35).map((e, idx) => (
                <div key={e._id || idx} style={{ marginBottom: 3 }}>
                  <div className="flex-row small">
                    <span style={{ paddingRight: 6 }}>
                      {idx + 1}. [{e.cashBox === 'manager' ? 'Manager' : 'Owner'}{e.isAdjustment ? ' Adj' : ''}] {e.title}
                    </span>
                    <span className="bold" style={{ whiteSpace: 'nowrap' }}>{e.direction === 'in' ? '+' : '-'}{fmt(e.amount)}</span>
                  </div>
                  {(e.entryDate || e.date || e.createdAt || e.note) && (
                    <div className="item-sub" style={{ paddingLeft: 10 }}>
                      {[e.entryDate || e.date || e.createdAt ? fmtDate(e.entryDate || e.date || e.createdAt) : '', e.note || '']
                        .filter(Boolean)
                        .join(' | ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      );
    }

    if (type === 'purchase') {
      const totalQty = (data.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
      const shipping = Number(data.shippingCost || 0);
      const subtotal = Number(data.subtotal ?? Number(data.totalAmount || 0) - shipping);

      return (
        <>
          <div className="doc-title">SUPPLIER PURCHASE VOUCHER</div>
          <div className="meta-list">
            <div className="flex-row">
              <span>Pur No: <b>{data.purchaseNumber || 'N/A'}</b></span>
              <span>{fmtDate(data.purchaseDate || data.createdAt)}</span>
            </div>
            <div><b>Supplier:</b> {data.supplierName || 'Walk-in Supplier'}</div>
            {data.supplierPhone && <div><b>Mobile:</b> {data.supplierPhone}</div>}
            {data.supplierInvoiceNo && <div><b>Supplier Inv#:</b> {data.supplierInvoiceNo}</div>}
          </div>

          <table className="item-table">
            <thead>
              <tr>
                <th>Item Description</th>
                <th className="num">Qty</th>
                <th className="num">Cost</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {(data.items || []).map((item, idx) => (
                <Fragment key={idx}>
                  <tr className={item.dimensionNote ? 'item-has-sub' : undefined}>
                    <td className="item-name">{idx + 1}. {item.productName}</td>
                    <td className="num">{fmtQty(item.quantity)}{item.unit ? ` ${item.unit}` : ''}</td>
                    <td className="num">{fmtNum(item.purchasePrice)}</td>
                    <td className="num bold">{fmtNum(item.totalCost ?? Number(item.quantity || 0) * Number(item.purchasePrice || 0))}</td>
                  </tr>
                  {item.dimensionNote && (
                    <tr className="item-sub-row">
                      <td colSpan={4} style={{ paddingLeft: 10 }}>
                        Spec: {item.dimensionNote}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>

          <div className="hr-dashed" />
          <div className="flex-row small">
            <span>Total Items: <b>{(data.items || []).length}</b></span>
            <span>Total Qty: <b>{fmtQty(totalQty)}</b></span>
          </div>

          {shipping > 0 && (
            <>
              <div className="flex-row small" style={{ marginTop: 2 }}>
                <span>Items Subtotal:</span>
                <span>{fmt(subtotal)}</span>
              </div>
              <div className="flex-row small">
                <span>Shipping / Freight:</span>
                <span>{fmt(shipping)}</span>
              </div>
            </>
          )}

          <div className="total-block">
            <div className="grand-total">
              <span>TOTAL PURCHASE COST:</span>
              <span>{fmt(data.totalAmount)}</span>
            </div>
          </div>

          <div className="flex-row small">
            <span>Payment Mode:</span>
            <span className="bold">{data.paymentMode || 'Cash'} ({data.paymentStatus || 'Paid'})</span>
          </div>
          {data.amountPaid !== undefined && (
            <div className="flex-row small">
              <span>Amount Paid:</span>
              <span>{fmt(data.amountPaid)}</span>
            </div>
          )}
          {Number(data.amountDue) > 0 && (
            <div className="flex-row bold small">
              <span>Balance Due to Supplier:</span>
              <span>{fmt(data.amountDue)}</span>
            </div>
          )}
          {data.note && (
            <div className="notice-line" style={{ marginTop: 4 }}><b>Note:</b> {data.note}</div>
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

    const grossSubtotal = Number(data.subtotal ?? Number(data.totalAmount || 0) + Number(data.discount || 0) - Number(data.extraCharges?.total || 0));
    const extraCharges = data.extraCharges || {};
    const packingAmt = Number(extraCharges.packing?.amount || 0);
    const deliveryAmt = Number(extraCharges.delivery?.amount || 0);
    const otherAmt = Number(extraCharges.other?.amount || 0);
    const extraTotalAmt = Number(extraCharges.total ?? Number((packingAmt + deliveryAmt + otherAmt).toFixed(2)));
    const discountAmt = Number(data.discount || 0);
    const roundOffAmt = Number(data.roundOff || 0);
    const billTotal = Number(data.totalAmount || 0);
    const appliedCredit = Number(data.appliedStoreCredit || 0);
    const netPayable = Number(Math.max(0, billTotal - appliedCredit).toFixed(2));
    const dueAmt = Number(data.amountDue || 0);
    const payableCust = Number(data.amountPayableToCustomer || 0);
    const storeCredit = Number(data.storeCreditBalance || 0);
    const isPayLater = Boolean(data.payLater) || data.paymentStatus === 'Pending' || dueAmt > 0;
    const statusDesc =
      data.paymentStatus === 'Pending' && isPayLater
        ? 'Pay Later (Pending)'
        : data.paymentStatus === 'Partial'
        ? 'Partial Payment'
        : data.paymentStatus || 'Paid in Full';
    const paidAmt =
      data.amountPaid !== undefined
        ? Number(data.amountPaid)
        : data.paymentStatus === 'Pending'
        ? 0
        : netPayable;

    return (
      <>
        <div className="doc-title">{finalGst > 0 ? 'TAX INVOICE / CASH MEMO' : 'RETAIL BILL / CASH MEMO'}</div>
        <div className="meta-list">
          <div className="flex-row">
            <span>Bill No: <b>{data.invoiceNumber || 'N/A'}</b></span>
            <span>{fmtDate(data.saleDate || data.createdAt)}</span>
          </div>
          <div><b>Customer:</b> {data.customerName || 'Walk-in Customer'}</div>
          {data.customerPhone && <div><b>Mobile:</b> {data.customerPhone}</div>}
          {data.customerAddress && <div><b>Address:</b> {data.customerAddress}</div>}
        </div>

        <table className="item-table">
          <thead>
            <tr>
              <th>Item Description</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              <th className="num">Amt</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).map((item, idx) => {
              const qty = Number(item.quantity || 0);
              const rate = Number(item.sellingPrice || 0);
              const rev = Number(item.totalRevenue ?? qty * rate);
              const gstRate = item.gstIncluded ? Number(item.gstRate || 0) : 0;
              const itemTaxable =
                gstRate > 0
                  ? item.taxableAmount !== undefined
                    ? Number(item.taxableAmount)
                    : Number((rev / (1 + gstRate / 100)).toFixed(2))
                  : rev;
              const itemGst =
                gstRate > 0
                  ? item.gstAmount !== undefined
                    ? Number(item.gstAmount)
                    : Number((rev - itemTaxable).toFixed(2))
                  : 0;

              const hasSubRow = Boolean(
                item.dimensionNote ||
                  gstRate > 0 ||
                  item.isReplacement ||
                  Number(item.returnedQuantity) > 0
              );

              return (
                <Fragment key={idx}>
                  <tr className={hasSubRow ? 'item-has-sub' : undefined}>
                    <td className="item-name">{idx + 1}. {item.productName}</td>
                    <td className="num">{fmtQty(qty)}{item.unit ? ` ${item.unit}` : ''}</td>
                    <td className="num">{fmtNum(rate)}</td>
                    <td className="num bold">{fmtNum(rev)}</td>
                  </tr>
                  {hasSubRow && (
                    <tr className="item-sub-row">
                      <td colSpan={4} style={{ paddingLeft: 10 }}>
                        {item.dimensionNote && (
                          <div>Size/Spec: {item.dimensionNote}</div>
                        )}
                        {gstRate > 0 && (
                          <div className="flex-row" style={{ padding: 0 }}>
                            <span>GST {gstRate}% (Incl.) · Base: {fmt(itemTaxable)}</span>
                            <span>Tax: {fmt(itemGst)}</span>
                          </div>
                        )}
                        {item.isReplacement && (
                          <div className="bold">Replacement Item (Issued in Exchange)</div>
                        )}
                        {Number(item.returnedQuantity) > 0 && (
                          <div className="bold">
                            Returned Qty: {fmtQty(item.returnedQuantity)} {item.unit || ''} (Val: {fmt(Number(item.returnedQuantity) * rate)})
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        <div className="hr-dashed" />
        <div className="flex-row small">
          <span>Total Items: <b>{(data.items || []).length}</b></span>
          <span>Total Qty: <b>{fmtQty(totalQty)}</b></span>
        </div>

        {(extraTotalAmt > 0 || discountAmt > 0 || roundOffAmt !== 0 || appliedCredit > 0 || finalGst > 0) && (
          <div className="flex-row small" style={{ marginTop: 2 }}>
            <span>Items Subtotal:</span>
            <span>{fmt(grossSubtotal)}</span>
          </div>
        )}
        {packingAmt > 0 && (
          <div className="flex-row small">
            <span>Packing Charge:</span>
            <span>+{fmt(packingAmt)}</span>
          </div>
        )}
        {deliveryAmt > 0 && (
          <div className="flex-row small">
            <span>Delivery Charge:</span>
            <span>+{fmt(deliveryAmt)}</span>
          </div>
        )}
        {otherAmt > 0 && (
          <div className="flex-row small">
            <span>{extraCharges.other?.label || 'Other Charge'}:</span>
            <span>+{fmt(otherAmt)}</span>
          </div>
        )}
        {discountAmt > 0 && (
          <div className="flex-row small bold">
            <span>Less Discount:</span>
            <span>-{fmt(discountAmt)}</span>
          </div>
        )}
        {roundOffAmt !== 0 && (
          <div className="flex-row small">
            <span>Round Off:</span>
            <span>{roundOffAmt > 0 ? `+${fmt(roundOffAmt)}` : `-${fmt(Math.abs(roundOffAmt))}`}</span>
          </div>
        )}

        {finalGst > 0 && (
          <div className="section-block">
            <div className="section-title">GST Tax Breakup (Inclusive in Rate)</div>
            <div className="flex-row small"><span>Taxable Value:</span><span>{fmt(finalTaxable)}</span></div>
            <div className="flex-row small"><span>CGST (Included):</span><span>{fmt(cgst)}</span></div>
            <div className="flex-row small"><span>SGST (Included):</span><span>{fmt(sgst)}</span></div>
            <div className="flex-row small bold"><span>Total GST Included:</span><span>{fmt(finalGst)}</span></div>
          </div>
        )}

        <div className="total-block">
          {appliedCredit > 0 ? (
            <>
              <div className="flex-row small">
                <span>Bill Total{finalGst > 0 ? ' (Incl. GST)' : ''}:</span>
                <span>{fmt(billTotal)}</span>
              </div>
              <div className="flex-row small bold">
                <span>Less Credit ({data.appliedCreditInvoice || 'Old Bill'}):</span>
                <span>-{fmt(appliedCredit)}</span>
              </div>
              <div className="grand-total" style={{ marginTop: 3 }}>
                <span>NET PAYABLE:</span>
                <span>{fmt(netPayable)}</span>
              </div>
            </>
          ) : (
            <div className="grand-total">
              <span>{finalGst > 0 ? 'TOTAL (INCL. GST):' : 'GRAND TOTAL:'}</span>
              <span>{fmt(billTotal)}</span>
            </div>
          )}
        </div>

        <div className="section-block" style={{ borderTop: 'none', paddingTop: 0 }}>
          <div className="section-title">Payment &amp; Balance Details</div>
          <div className="flex-row small"><span>Payment Mode:</span><span>{data.paymentMode || 'Cash'}</span></div>
          <div className="flex-row small"><span>Payment Status:</span><span className="bold">{statusDesc}</span></div>
          {Number(data.cashGiven) > 0 ? (
            <>
              <div className="flex-row small"><span>Customer Gave:</span><span>{fmt(data.cashGiven)}</span></div>
              {Number(data.changeReturned) > 0 && (
                <div className="flex-row small"><span>Change Returned Now:</span><span>-{fmt(data.changeReturned)}</span></div>
              )}
              <div className="flex-row small"><span>Net Paid (Cash Kept):</span><span className="bold">{fmt(paidAmt)}</span></div>
            </>
          ) : (
            <div className="flex-row small"><span>Amount Paid:</span><span className="bold">{fmt(paidAmt)}</span></div>
          )}

          {dueAmt > 0 ? (
            <>
              <div className="flex-row small bold" style={{ marginTop: 2 }}>
                <span>Customer Due (Pay Later):</span>
                <span>{fmt(dueAmt)}</span>
              </div>
              <div className="notice-line" style={{ marginTop: 1 }}>
                Remaining due on customer account. Please settle later.
              </div>
            </>
          ) : data.payLater && data.paymentStatus === 'Pending' ? (
            <>
              <div className="flex-row small bold" style={{ marginTop: 2 }}>
                <span>Customer Due (Pay Later):</span>
                <span>{fmt(netPayable)}</span>
              </div>
              <div className="notice-line" style={{ marginTop: 1 }}>
                Full bill amount pending on customer account.
              </div>
            </>
          ) : null}

          {payableCust > 0 && (
            <>
              <div className="flex-row small bold" style={{ marginTop: 2 }}>
                <span>Payable to Customer:</span>
                <span>{fmt(payableCust)}</span>
              </div>
              <div className="notice-line" style={{ marginTop: 1 }}>
                Change / balance owed by shop to customer.
              </div>
            </>
          )}

          {storeCredit > 0 && (
            <>
              <div className="flex-row small bold" style={{ marginTop: 2 }}>
                <span>Store Credit Balance:</span>
                <span>{fmt(storeCredit)}</span>
              </div>
              <div className="notice-line" style={{ marginTop: 1 }}>
                Credit held in {data.customerName || 'Customer'}&apos;s name (No cash refund). Show this bill on next purchase to redeem.
              </div>
            </>
          )}
        </div>

        {Array.isArray(data.replacements) && data.replacements.length > 0 && (
          <div className="section-block">
            <div className="section-title">Return &amp; Exchange Log ({data.replacements.length})</div>
            {data.replacements.map((rep, rIdx) => (
              <div key={rIdx} style={{ marginBottom: rIdx < data.replacements.length - 1 ? 5 : 0 }}>
                {data.replacements.length > 1 ? (
                  <div className="bold small">Exchange #{rIdx + 1} ({fmtDate(rep.date)})</div>
                ) : rep.date ? (
                  <div className="small">Date: {fmtDate(rep.date)}</div>
                ) : null}
                {Array.isArray(rep.returnedItems) &&
                  rep.returnedItems.map((ri, i) => (
                    <div key={`ret-${i}`} className="flex-row small">
                      <span>Returned: {fmtNum(ri.quantity)} {ri.unit || ''} {ri.productName}</span>
                      <span>{fmt(ri.amount)}</span>
                    </div>
                  ))}
                {Array.isArray(rep.replacementItems) &&
                  rep.replacementItems.map((ni, i) => (
                    <div key={`rep-${i}`} className="flex-row small">
                      <span>Replaced: {fmtNum(ni.quantity)} {ni.unit || ''} {ni.productName}</span>
                      <span>{fmt(ni.amount)}</span>
                    </div>
                  ))}
                {Number(rep.returnedValue) > 0 && (
                  <div className="flex-row small"><span>Total Returned Value:</span><span>{fmt(rep.returnedValue)}</span></div>
                )}
                {Number(rep.replacementValue) > 0 && (
                  <div className="flex-row small"><span>Replacement Value:</span><span>{fmt(rep.replacementValue)}</span></div>
                )}
                {Number(rep.extraPaid) > 0 && (
                  <div className="flex-row small bold">
                    <span>Extra Paid ({rep.extraPaymentMode || 'Cash'}):</span>
                    <span>{fmt(rep.extraPaid)}</span>
                  </div>
                )}
                {Number(rep.creditIssued) > 0 && (
                  <div className="flex-row small"><span>Store Credit Issued:</span><span>{fmt(rep.creditIssued)}</span></div>
                )}
                {Number(rep.creditRedeemed) > 0 && (
                  <div className="flex-row small"><span>Store Credit Redeemed:</span><span>{fmt(rep.creditRedeemed)}</span></div>
                )}
                {rep.note && <div className="item-sub">Note: {rep.note}</div>}
              </div>
            ))}
          </div>
        )}

        {data.customerBalanceNote && (
          <div className="section-block notice-line"><b>Balance Note:</b> {data.customerBalanceNote}</div>
        )}
        {data.note && (
          <div className="section-block notice-line"><b>Bill Note:</b> {data.note}</div>
        )}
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
                    <span>ATPOS HL-300 • {settings.paperWidth || '80mm'} Thermal</span>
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
                    : settings.paperWidth === '79mm'
                    ? '79mm (Thermal Roll)'
                    : '80mm (3-Inch)'}{' '}
                  Receipt Preview
                </div>

                <div
                  style={{
                    width: settings.paperWidth === '58mm' ? 240 : settings.paperWidth === '75mm' ? 290 : settings.paperWidth === '79mm' ? 306 : 320,
                    background: '#ffffff',
                    color: '#000000',
                    padding: '16px 14px 20px',
                    borderRadius: 4,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 10px 26px rgba(15, 23, 42, 0.1)',
                    fontFamily: "'Segoe UI', Arial, Helvetica, sans-serif",
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: settings.paperWidth === '58mm' ? '10px' : '11px',
                    lineHeight: 1.5,
                  }}
                >
                  <div ref={receiptRef} className="receipt-body-preview">
                    <div className="shop-header">
                      <div className="shop-title">{settings.shopName}</div>
                      {settings.tagline && <div className="shop-tagline">{settings.tagline}</div>}
                      {settings.address && <div className="shop-addr">{settings.address}</div>}
                      {settings.phone && <div className="shop-addr"><b>Ph:</b> {settings.phone}</div>}
                      {settings.gstin && (
                        <div className="gst-line">GSTIN: {String(settings.gstin).toUpperCase()}</div>
                      )}
                    </div>

                    {renderReceiptContent()}

                    <div className="sign-footer">
                      {settings.footer && <div>{settings.footer}</div>}
                      <div className="bold" style={{ marginTop: 2 }}>For {settings.shopName || 'BHAKAT HARDWARE'}</div>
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
                          ? `${settings.paperWidth || '80mm'} Thermal Print (Cloud Mode)`
                          : 'Direct USB Thermal Print'}
                      </div>
                      <p style={{ fontSize: '0.8rem', color: 'var(--color-ash)', marginBottom: 16 }}>
                        {printerEnv.cloudNoSpooler && settings.usbMode !== 'webusb'
                          ? `Prints cleanly at exact ${settings.paperWidth || '80mm'} receipt width through your browser/Windows printer driver.`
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
                              ? `Cloud Host (Use ${settings.paperWidth || '80mm'} Driver Print)`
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
                            <span>Print {settings.paperWidth || '80mm'} Receipt Now</span>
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
                            <Printer size={14} /> {settings.paperWidth || '80mm'} Browser Print Fallback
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
                          ? `Render cloud server cannot reach a physical USB cable directly. Click "Print ${settings.paperWidth || '80mm'} Receipt Now" above and pick your ATPOS printer (select Margins: None / Scale: 100% once in Chrome), OR run your local backend on this Windows PC (localhost:5010) and hit Refresh above for silent auto-cut printing even from Vercel.`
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
                              value={settings.paperWidth || '80mm'}
                              onChange={(e) => setSettings({ ...settings, paperWidth: e.target.value })}
                            >
                              <option value="80mm">80mm (3-Inch ATPOS HL-300 · 46 chars)</option>
                              <option value="79mm">79mm (Roll · 44 chars)</option>
                              <option value="75mm">75mm (Compact · 42 chars)</option>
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
                            placeholder="http://localhost:5010"
                            value={settings.localBridgeUrl || 'http://localhost:5010'}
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

          {/* Scoped preview helper CSS synced from thermalPrinter.js */}
          <style>{THERMAL_RECEIPT_RULES.map((rule) => `.receipt-body-preview ${rule}`).join('\n')}</style>
        </div>
      )}
    </AnimatePresence>
  );
}

export default ThermalPrintModal;
