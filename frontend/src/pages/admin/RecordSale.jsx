import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Search, Plus, Trash2, ShoppingCart, Printer, CheckCircle2,
  AlertCircle, AlertTriangle, Ruler, Calculator, Blocks, User, Phone, Receipt, CreditCard, Tag,
  Sparkles, X, MapPin, ArrowRight, ArrowLeft, RotateCcw, Calendar, Lock, TrendingUp
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import BlockCbmConverter from '../../components/common/BlockCbmConverter';
import CashBoxSelector from '../../components/common/CashBoxSelector';
import { PRODUCT_UNITS, GST_SLABS, calcInclusiveGst, createInitialBlockState } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const toLocalDateTimeInput = (d) => {
  const dt = d ? new Date(d) : new Date();
  if (isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};

const PAYMENT_MODES = ['Cash', 'UPI'];
const PAYMENT_STATUSES = [
  { value: 'Paid', label: 'Paid Full', color: '#15803d', bg: '#dcfce7' },
  { value: 'Partial', label: 'Partial', color: '#1d4ed8', bg: '#dbeafe' },
  { value: 'Pending', label: 'Pay Later', color: '#b45309', bg: '#fef3c7' },
];

export default function RecordSale() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { id: editSaleId } = useParams();
  const isEdit = Boolean(editSaleId);

  const [products, setProducts] = useState([]);
  const [popularStats, setPopularStats] = useState({});
  const [searchQ, setSearchQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusRowIdx, setFocusRowIdx] = useState(null);
  const searchWrapRef = useRef(null);

  const [items, setItems] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [saleDate, setSaleDate] = useState(() => toLocalDateTimeInput());
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [cashBox, setCashBox] = useState('owner');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [discount, setDiscount] = useState('');
  const [roundMode, setRoundMode] = useState(''); // '' | 'down' | 'up'
  const [extraDeliveryAmt, setExtraDeliveryAmt] = useState('');
  const [extraOtherLabel, setExtraOtherLabel] = useState('Other');
  const [extraOtherAmt, setExtraOtherAmt] = useState('');
  const [cashGiven, setCashGiven] = useState('');
  const [changeReturned, setChangeReturned] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [amountPayableToCustomer, setAmountPayableToCustomer] = useState('');
  const [customerBalanceNote, setCustomerBalanceNote] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(isEdit);
  const [editingSale, setEditingSale] = useState(null);
  const [oldQtyMap, setOldQtyMap] = useState({});
  const [completedSale, setCompletedSale] = useState(null);
  const [negativeStockAlerts, setNegativeStockAlerts] = useState([]);
  const [printOpen, setPrintOpen] = useState(false);
  const [openCredits, setOpenCredits] = useState([]);
  const [selectedCredit, setSelectedCredit] = useState(null);

  const hasExchange =
    isEdit &&
    Boolean(
      (editingSale?.replacements && editingSale.replacements.length > 0) ||
        items.some((it) => it.isReplacement || Number(it.returnedQuantity) > 0)
    );

  const loadData = async () => {
    if (isEdit) setLoadingRecord(true);
    try {
      const [prodRes, creditsRes, popularRes, saleRes] = await Promise.all([
        axios.get('/api/products', { params: { limit: 500 } }),
        axios.get('/api/sales/store-credits').catch(() => ({ data: [] })),
        axios.get('/api/sales/popular-products').catch(() => ({ data: {} })),
        isEdit ? axios.get(`/api/sales/${editSaleId}`) : Promise.resolve(null),
      ]);

      const prodList = prodRes.data.products || [];
      setProducts(prodList);
      setPopularStats(popularRes?.data || {});
      const prodById = new Map(prodList.map((p) => [String(p._id), p]));

      const creditsList = creditsRes.data || [];
      setOpenCredits(creditsList);

      if (saleRes?.data) {
        const s = saleRes.data;
        setEditingSale(s);

        const prevMap = {};
        for (const it of s.items || []) {
          const pid = it.product?._id || it.product;
          if (pid) {
            const key = String(pid);
            prevMap[key] = (prevMap[key] || 0) + Number(it.quantity || 0);
          }
        }
        setOldQtyMap(prevMap);

        setItems(
          (s.items || []).map((it) => {
            const pid = it.product?._id || it.product || null;
            const liveProd = pid ? prodById.get(String(pid)) : null;
            const prevQty = pid ? Number(prevMap[String(pid)] || 0) : 0;
            const maxStock = liveProd
              ? liveProd.isIndigenous
                ? null
                : Number((Number(liveProd.totalStock || 0) + prevQty).toFixed(4))
              : null;

            const itemUnit = it.unit || liveProd?.unit || 'pcs';
            return {
              productId: pid,
              productName: it.productName || liveProd?.name || '',
              productSku: it.productSku || liveProd?.sku || (it.isUnlisted ? 'UNLISTED' : ''),
              unit: itemUnit,
              size: liveProd?.size || '',
              sellingPrice: it.sellingPrice ?? 0,
              originalSellingPrice: liveProd ? (liveProd.sellingPrice ?? it.sellingPrice ?? 0) : null,
              updatePricePermanently: false,
              gstIncluded: Boolean(it.gstIncluded),
              gstRate: it.gstIncluded ? Number(it.gstRate || 18) : 0,
              quantity: Number(it.quantity || 1),
              maxStock,
              isIndigenous: Boolean(liveProd?.isIndigenous),
              isUnlisted: Boolean(it.isUnlisted || !pid),
              isReplacement: Boolean(it.isReplacement),
              returnedQuantity: Number(it.returnedQuantity || 0),
              showCalc: false,
              showBlockCalc: itemUnit === 'cbm',
              showAmountCalc: Boolean(liveProd?.isIndigenous),
              targetAmount: '',
              dimL: '',
              dimW: '',
              dimH: '',
              dimPcs: '1',
              dimensionNote: it.dimensionNote || '',
              ...createInitialBlockState({
                name: it.productName || liveProd?.name || '',
                size: it.dimensionNote || liveProd?.size || '',
                unit: itemUnit,
                dimensionNote: it.dimensionNote || '',
              }, it.sellingPrice),
            };
          })
        );

        setCustomerName(s.customerName === 'Walk-in Customer' ? '' : (s.customerName || ''));
        setCustomerPhone(s.customerPhone || '');
        setCustomerAddress(s.customerAddress || '');
        setSaleDate(toLocalDateTimeInput(s.saleDate || s.createdAt));
        setPaymentMode(s.paymentMode || 'Cash');
        setCashBox(s.cashBox === 'manager' ? 'manager' : 'owner');
        setPaymentStatus(s.paymentStatus || 'Paid');
        setDiscount(Number(s.discount || 0) > 0 ? String(s.discount) : '');
        setRoundMode(Number(s.roundOff || 0) < 0 ? 'down' : Number(s.roundOff || 0) > 0 ? 'up' : '');
        setExtraDeliveryAmt(Number(s.extraCharges?.delivery?.amount || 0) > 0 ? String(s.extraCharges.delivery.amount) : '');
        setExtraOtherLabel(s.extraCharges?.other?.label || 'Other');
        setExtraOtherAmt(Number(s.extraCharges?.other?.amount || 0) > 0 ? String(s.extraCharges.other.amount) : '');
        if (Number(s.cashGiven || 0) > 0 || Number(s.changeReturned || 0) > 0) {
          setCashGiven(String(s.cashGiven || 0));
          setChangeReturned(Number(s.changeReturned || 0) > 0 ? String(s.changeReturned) : '');
        } else if (s.paymentStatus === 'Partial' || Number(s.amountPayableToCustomer || 0) > 0) {
          setCashGiven(String(s.amountPaid ?? 0));
          setChangeReturned('');
        } else {
          setCashGiven('');
          setChangeReturned('');
        }
        setAmountPaid(s.amountPaid !== undefined && s.paymentStatus === 'Partial' ? String(s.amountPaid) : '');
        setAmountPayableToCustomer(
          Number(s.amountPayableToCustomer || 0) > 0 ? String(s.amountPayableToCustomer) : ''
        );
        setCustomerBalanceNote(s.customerBalanceNote || '');
        setNote(s.note || '');
        setSelectedCredit(null);
        setCompletedSale(null);
      } else {
        setEditingSale(null);
        setOldQtyMap({});
        const targetCreditId = searchParams.get('creditSaleId');
        if (targetCreditId) {
          const match = creditsList.find((c) => c._id === targetCreditId);
          if (match) {
            setSelectedCredit(match);
            if (match.customerName) setCustomerName((prev) => prev || match.customerName);
            if (match.customerPhone) setCustomerPhone((prev) => prev || match.customerPhone);
            if (match.customerAddress) setCustomerAddress((prev) => prev || match.customerAddress);
          }
        }
      }
    } catch (err) {
      if (isEdit) {
        toast.error(err.response?.data?.message || 'Failed to load sale for editing.');
        navigate('/admin/sales/history');
      }
    } finally {
      setLoadingRecord(false);
    }
  };

  useEffect(() => {
    if (!isEdit) {
      setEditingSale(null);
      setOldQtyMap({});
      setCompletedSale(null);
      setSaleDate(toLocalDateTimeInput());
    }
    loadData();
  }, [editSaleId]);

  const getProductMaxStock = (p) =>
    p.isIndigenous ? null : Number((Number(p.totalStock || 0) + Number(oldQtyMap[String(p._id)] || 0)).toFixed(4));

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (focusRowIdx === null) return;
    const t = setTimeout(() => {
      const target =
        document.querySelector(`[data-sale-amt="${focusRowIdx}"]`) ||
        document.querySelector(`[data-sale-qty="${focusRowIdx}"]`);
      if (target) target.focus();
      setFocusRowIdx(null);
    }, 30);
    return () => clearTimeout(t);
  }, [focusRowIdx, items.length]);

  const sortByMostSold = (list) =>
    [...list].sort((a, b) => {
      const sa = popularStats[String(a._id)] || { timesSold: 0, totalQtySold: 0 };
      const sb = popularStats[String(b._id)] || { timesSold: 0, totalQtySold: 0 };
      if (sb.timesSold !== sa.timesSold) return sb.timesSold - sa.timesSold;
      if (sb.totalQtySold !== sa.totalQtySold) return sb.totalQtySold - sa.totalQtySold;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

  const displayedSearchResults = (() => {
    const q = searchQ.trim().toLowerCase();
    const filtered = q
      ? products.filter(
          (p) =>
            p.name?.toLowerCase().includes(q) ||
            p.sku?.toLowerCase().includes(q) ||
            p.size?.toLowerCase().includes(q) ||
            p.location?.toLowerCase().includes(q)
        )
      : products;
    return sortByMostSold(filtered).slice(0, 15);
  })();

  const handleSearch = (q) => {
    setSearchQ(q);
    setSearchOpen(true);
  };

  const calcQtyFromAmount = (amountVal, rateVal) => {
    const amt = Number(amountVal);
    const rate = Number(rateVal);
    if (!amountVal || isNaN(amt) || amt <= 0 || isNaN(rate) || rate <= 0) return '';
    return Number((amt / rate).toFixed(3));
  };

  const addItem = (product) => {
    if (hasExchange) return;
    const availStock = getProductMaxStock(product);
    const existingIdx = items.findIndex((i) => !i.isUnlisted && i.productId === product._id);
    if (existingIdx !== -1) {
      toast(`${product.name} already in bill — enter quantity below.`);
      setFocusRowIdx(existingIdx);
      setSearchQ('');
      setSearchOpen(false);
      return;
    }

    const itemUnit = product.unit || (product.isIndigenous ? 'kg' : 'pcs');
    const isBlockProduct = itemUnit === 'cbm' || /\b(block|aac)\b/i.test(product.name || '');
    const autoCalc = itemUnit === 'sqft' || itemUnit === 'cft';
    const parsedSizeWidth = product.size ? parseFloat(String(product.size).replace(/[^0-9.]/g, '')) : NaN;
    const prefillW =
      itemUnit === 'sqft' && !isNaN(parsedSizeWidth) && parsedSizeWidth > 0 ? String(parsedSizeWidth) : '';

    const nextIdx = items.length;
    setItems((prev) => [
      ...prev,
      {
        productId: product._id,
        productName: product.name,
        productSku: product.sku,
        unit: itemUnit,
        size: product.size || '',
        sellingPrice: product.sellingPrice ?? 0,
        originalSellingPrice: product.sellingPrice ?? 0,
        updatePricePermanently: false,
        gstIncluded: Boolean(product.gstIncluded),
        gstRate: product.gstIncluded ? Number(product.gstRate || 18) : 0,
        quantity: '',
        maxStock: availStock,
        isIndigenous: Boolean(product.isIndigenous),
        isUnlisted: false,
        showCalc: autoCalc,
        showBlockCalc: isBlockProduct,
        showAmountCalc: Boolean(product.isIndigenous),
        targetAmount: '',
        dimL: '',
        dimW: prefillW,
        dimH: '',
        dimPcs: '1',
        dimensionNote: '',
        ...createInitialBlockState(product, product.sellingPrice),
      },
    ]);
    setFocusRowIdx(nextIdx);
    setSearchQ('');
    setSearchOpen(false);
  };

  const addUnlistedItem = (initialName = '') => {
    const nextIdx = items.length;
    setItems((prev) => [
      ...prev,
      {
        productId: null,
        productName: initialName.trim(),
        productSku: 'UNLISTED',
        unit: 'pcs',
        sellingPrice: '',
        originalSellingPrice: null,
        updatePricePermanently: false,
        gstIncluded: false,
        gstRate: 0,
        quantity: '',
        maxStock: null,
        isUnlisted: true,
        showCalc: false,
        showBlockCalc: /\b(block|aac)\b/i.test(initialName || ''),
        showAmountCalc: false,
        targetAmount: '',
        dimL: '',
        dimW: '',
        dimH: '',
        dimPcs: '1',
        dimensionNote: '',
        ...createInitialBlockState({ name: initialName }),
      },
    ]);
    setFocusRowIdx(nextIdx);
    setSearchQ('');
    setSearchOpen(false);
  };

  const updateItem = (idx, key, val) =>
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, [key]: val };
        if (key === 'sellingPrice') {
          if (String(next.unit || '').toLowerCase() === 'cbm') {
            next.blockCbmRate = val === '' ? '' : String(val);
          } else if (next.showBlockCalc && Number(next.blockPcsPerCbm || 0) > 0) {
            next.blockCbmRate =
              val === '' ? '' : String(Number((Number(val) * Number(next.blockPcsPerCbm)).toFixed(2)));
          }
          if (next.targetAmount) {
            next.quantity = calcQtyFromAmount(next.targetAmount, val);
          }
        } else if (key === 'quantity') {
          next.targetAmount = '';
          if (String(next.unit || '').toLowerCase() === 'cbm') {
            next.blockCbm = val === '' ? '' : String(val);
            next.blockPcs = '';
            next.blockLastEdited = 'cbm';
          } else {
            next.blockPcs = val === '' ? '' : String(val);
            next.blockCbm = '';
            next.blockLastEdited = 'pcs';
          }
        }
        return next;
      })
    );

  const applyBlockConversion = (idx, patch) =>
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if (Object.prototype.hasOwnProperty.call(patch, 'quantity')) {
          next.targetAmount = '';
        }
        return next;
      })
    );

  const updateTargetAmount = (idx, amtVal) =>
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const nextQty = calcQtyFromAmount(amtVal, item.sellingPrice);
        return {
          ...item,
          targetAmount: amtVal,
          quantity: nextQty !== '' ? nextQty : item.quantity,
        };
      })
    );

  const updateDimension = (idx, field, val) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, [field]: val };
        const L = Number(next.dimL || 0);
        const W = Number(next.dimW || 0);
        const H = Number(next.dimH || 0);
        const P = Math.max(1, Number(next.dimPcs || 1));

        let computedQty = null;
        let dimNote = '';

        if (next.unit === 'sqft') {
          if (L > 0 && W > 0) {
            computedQty = Number((L * W * P).toFixed(2));
            dimNote = P > 1 ? `${P} pcs × ${L}×${W} ft` : `${L}×${W} ft`;
          }
        } else if (next.unit === 'cft') {
          if (L > 0 && W > 0 && H > 0) {
            computedQty = Number((L * W * H * P).toFixed(2));
            dimNote = P > 1 ? `${P} × ${L}×${W}×${H} ft` : `${L}×${W}×${H} ft`;
          }
        } else if (L > 0) {
          computedQty = Number((L * P).toFixed(2));
          dimNote = P > 1 ? `${P} pcs × ${L} ${next.unit}` : `${L} ${next.unit}`;
        }

        if (computedQty !== null) {
          next.quantity = computedQty;
          next.dimensionNote = dimNote;
        } else {
          next.dimensionNote = '';
        }
        return next;
      })
    );
  };

  const removeItem = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));

  const subtotal = items.reduce(
    (s, item) => s + Number(item.sellingPrice || 0) * Number(item.quantity || 0),
    0
  );
  const totalQty = items.reduce((s, item) => s + Number(item.quantity || 0), 0);
  const deliveryCharge = Math.max(0, Number(extraDeliveryAmt || 0));
  const otherCharge = Math.max(0, Number(extraOtherAmt || 0));
  const extraChargesTotal = hasExchange
    ? Number(editingSale?.extraCharges?.total || 0)
    : Number((deliveryCharge + otherCharge).toFixed(2));
  const discountAmt = hasExchange
    ? Number(editingSale?.discount || 0)
    : Math.min(subtotal + extraChargesTotal, Math.max(0, Number(discount || 0)));
  const rawTotal = hasExchange
    ? Number(editingSale?.totalAmount || 0) - Number(editingSale?.roundOff || 0)
    : Number(Math.max(0, subtotal + extraChargesTotal - discountAmt).toFixed(2));
  const rawNetBeforeCredit = rawTotal;
  const creditAppliedPreviewBase = isEdit
    ? Number(editingSale?.appliedStoreCredit || 0)
    : selectedCredit
    ? Number(Math.min(Number(selectedCredit.storeCreditBalance || 0), rawNetBeforeCredit).toFixed(2))
    : 0;
  const rawPayableBeforeRound = Number(Math.max(0, rawTotal - creditAppliedPreviewBase).toFixed(2));
  const hasDecimalTotal =
    !hasExchange &&
    rawPayableBeforeRound > 0 &&
    Math.abs(rawPayableBeforeRound - Math.round(rawPayableBeforeRound)) > 0.001;
  const floorPayableTarget = Math.floor(rawPayableBeforeRound);
  const ceilPayableTarget = Math.ceil(rawPayableBeforeRound);
  const roundOffNum = hasExchange
    ? Number(editingSale?.roundOff || 0)
    : !hasDecimalTotal
    ? 0
    : roundMode === 'down'
    ? Number((floorPayableTarget - rawPayableBeforeRound).toFixed(2))
    : roundMode === 'up'
    ? Number((ceilPayableTarget - rawPayableBeforeRound).toFixed(2))
    : 0;

  const totalAmount = hasExchange
    ? Number(editingSale?.totalAmount || 0)
    : Number(Math.max(0, rawTotal + roundOffNum).toFixed(2));
  const creditApplied = isEdit
    ? Number(editingSale?.appliedStoreCredit || 0)
    : selectedCredit
    ? Number(Math.min(Number(selectedCredit.storeCreditBalance || 0), totalAmount).toFixed(2))
    : 0;
  const creditInvoiceLabel = isEdit
    ? editingSale?.appliedCreditInvoice
    : selectedCredit?.invoiceNumber;
  const netPayableAfterCredit = Number(Math.max(0, totalAmount - creditApplied).toFixed(2));

  const gstSummaryRaw = items.reduce(
    (acc, item) => {
      const lineRev = Number(item.sellingPrice || 0) * Number(item.quantity || 0);
      const rate = item.gstIncluded ? Number(item.gstRate || 0) : 0;
      const b = calcInclusiveGst(lineRev, rate);
      return {
        taxable: Number((acc.taxable + b.taxable).toFixed(2)),
        gst: Number((acc.gst + b.gst).toFixed(2)),
      };
    },
    { taxable: 0, gst: 0 }
  );
  const itemsNetForGst = Math.max(0, totalAmount - extraChargesTotal);
  const gstScale = subtotal > 0 ? itemsNetForGst / subtotal : 1;
  const gstSummary = {
    taxable: Number((gstSummaryRaw.taxable * gstScale).toFixed(2)),
    gst: Number((gstSummaryRaw.gst * gstScale).toFixed(2)),
  };
  const totalCgst = Number((gstSummary.gst / 2).toFixed(2));
  const totalSgst = Number((gstSummary.gst - totalCgst).toFixed(2));

  const hasCashCounter = cashGiven !== '' || changeReturned !== '';
  const cashGivenNum = Math.max(0, Number(cashGiven || 0));
  const changeReturnedNum = Math.max(0, Number(changeReturned || 0));

  const paidNow = hasCashCounter
    ? Math.max(0, Number((cashGivenNum - changeReturnedNum).toFixed(2)))
    : paymentStatus === 'Pending'
    ? 0
    : paymentStatus === 'Partial'
    ? Math.max(0, Number(amountPaid || 0))
    : netPayableAfterCredit;

  const effectivePaymentStatus = hasCashCounter
    ? paidNow >= netPayableAfterCredit
      ? 'Paid'
      : paidNow === 0
      ? 'Pending'
      : 'Partial'
    : paymentStatus;

  const customerPayLaterDue =
    effectivePaymentStatus === 'Paid'
      ? 0
      : Math.max(0, Number((netPayableAfterCredit - paidNow).toFixed(2)));
  const shopToPayCustomer = hasCashCounter
    ? paidNow > netPayableAfterCredit
      ? Number((paidNow - netPayableAfterCredit).toFixed(2))
      : 0
    : Math.max(0, Number(amountPayableToCustomer || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!hasExchange) {
      if (items.length === 0) return toast.error('Add at least one item.');
      for (const item of items) {
        if (item.isUnlisted && !String(item.productName || '').trim()) {
          return toast.error('Please enter a name for the unlisted item.');
        }
        if (!item.quantity || Number(item.quantity) <= 0) {
          return toast.error(`Valid quantity required for ${item.productName || 'item'}.`);
        }
      }
      if (isEdit && creditApplied > totalAmount) {
        return toast.error(
          `Total bill (${fmt(totalAmount)}) cannot be less than already redeemed credit (${fmt(creditApplied)}).`
        );
      }
    }

    setLoading(true);
    try {
      const payload = {
        customerName,
        customerPhone,
        customerAddress,
        saleDate: saleDate ? new Date(saleDate).toISOString() : undefined,
        items: items.map((i) => ({
          productId: i.productId || undefined,
          productName: i.productName,
          unit: i.unit,
          dimensionNote: i.dimensionNote || '',
          sellingPrice: Number(i.sellingPrice || 0),
          quantity: Number(i.quantity),
          updatePricePermanently: Boolean(i.updatePricePermanently),
          gstIncluded: Boolean(i.gstIncluded),
          gstRate: i.gstIncluded ? Number(i.gstRate || 0) : 0,
          isUnlisted: Boolean(i.isUnlisted),
        })),
        discount: discountAmt,
        roundOff: roundOffNum,
        extraCharges: hasExchange
          ? editingSale?.extraCharges
          : {
              packing: { enabled: false, amount: 0 },
              delivery: { enabled: deliveryCharge > 0, amount: deliveryCharge },
              other: {
                enabled: otherCharge > 0,
                label: extraOtherLabel.trim() || 'Other',
                amount: otherCharge,
              },
            },
        paymentMode,
        cashBox: paymentMode === 'Cash' ? cashBox : 'owner',
        paymentStatus: effectivePaymentStatus,
        payLater: effectivePaymentStatus === 'Pending' || customerPayLaterDue > 0,
        cashGiven: hasCashCounter ? cashGivenNum : undefined,
        changeReturned: hasCashCounter ? changeReturnedNum : undefined,
        amountPaid: paidNow,
        amountPayableToCustomer: shopToPayCustomer,
        customerBalanceNote,
        note,
      };

      if (isEdit) {
        const res = await axios.put(`/api/sales/${editSaleId}`, payload);
        const negAlerts = res.data?.negativeStockAlerts || [];
        setNegativeStockAlerts(negAlerts);
        toast.success(res.data?.message || 'Sale updated & inventory synced!');
        if (negAlerts.length > 0) {
          toast.error(
            `Negative Stock Alert: ${negAlerts.map((a) => `${a.productName} (${a.newStock} ${a.unit})`).join(', ')}`,
            { duration: 7500, icon: '⚠️' }
          );
        }
        setCompletedSale(res.data.sale);
        setPrintOpen(true);
      } else {
        const res = await axios.post('/api/sales', {
          ...payload,
          appliedCreditSaleId: selectedCredit?._id || undefined,
          appliedStoreCredit: creditApplied,
        });
        const negAlerts = res.data?.negativeStockAlerts || [];
        setNegativeStockAlerts(negAlerts);
        toast.success('Sale recorded successfully!');
        if (negAlerts.length > 0) {
          toast.error(
            `Negative Stock Alert: ${negAlerts.map((a) => `${a.productName} (${a.newStock} ${a.unit})`).join(', ')}`,
            { duration: 7500, icon: '⚠️' }
          );
        }
        setCompletedSale(res.data.sale);
        setPrintOpen(true);
        loadData();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${isEdit ? 'update' : 'record'} sale.`);
    } finally {
      setLoading(false);
    }
  };

  const resetSaleForm = () => {
    setItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setSaleDate(toLocalDateTimeInput());
    setPaymentMode('Cash');
    setCashBox('owner');
    setPaymentStatus('Paid');
    setDiscount('');
    setRoundMode('');
    setExtraDeliveryAmt('');
    setExtraOtherLabel('Other');
    setExtraOtherAmt('');
    setCashGiven('');
    setChangeReturned('');
    setAmountPaid('');
    setAmountPayableToCustomer('');
    setCustomerBalanceNote('');
    setNote('');
    setSelectedCredit(null);
    setCompletedSale(null);
    setNegativeStockAlerts([]);
    setPrintOpen(false);
    loadData();
  };

  if (loadingRecord) {
    return (
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="skeleton" style={{ height: 92, borderRadius: 16 }} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 skeleton" style={{ height: 340, borderRadius: 16 }} />
          <div className="lg:col-span-4 skeleton" style={{ height: 340, borderRadius: 16 }} />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Page Hero Strip */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 20,
          background: isEdit
            ? 'linear-gradient(135deg, #ffffff 0%, #fefce8 100%)'
            : 'linear-gradient(135deg, #ffffff 0%, #f7fee7 100%)',
          borderLeft: isEdit ? '5px solid #ca8a04' : '5px solid #65a30d',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: isEdit ? '#a16207' : '#4d7c0f', background: isEdit ? '#fef08a' : '#ecfccb', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <ShoppingCart size={12} /> {isEdit ? `Edit Mode · ${editingSale?.invoiceNumber || ''}` : 'Counter Billing · Stock Out'}
          </div>
          <h1 className="font-display" style={{ fontSize: '1.55rem', fontWeight: 800, margin: 0, color: 'var(--color-dark)' }}>
            {isEdit ? `Edit Sale · ${editingSale?.invoiceNumber || ''}` : 'Record Sale'}
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {isEdit
              ? 'Modify customer info, items, quantities, GST, discount & payment — inventory stock syncs automatically on save.'
              : 'Fast counter POS with GST split, custom dimensions, discounts, pay-later tracking & 80mm printing.'}
          </p>
        </div>

        {!completedSale && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isEdit && (
              <button
                type="button"
                onClick={() => navigate('/admin/sales/history')}
                className="btn-ghost"
                style={{ gap: 6, fontSize: '0.82rem' }}
              >
                <ArrowLeft size={15} /> Back to Sales
              </button>
            )}
            {items.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', borderRadius: 10, background: '#ffffff', border: '1px solid var(--color-border)', fontSize: '0.8rem' }}>
                <span><b>{items.length}</b> item{items.length > 1 ? 's' : ''}</span>
                <span style={{ color: 'var(--color-border)' }}>|</span>
                <span>Qty: <b>{Number(totalQty.toFixed(2))}</b></span>
                <span style={{ color: 'var(--color-border)' }}>|</span>
                <span style={{ fontWeight: 800, color: '#4d7c0f' }}>{fmt(totalAmount)}</span>
              </div>
            )}
            {!hasExchange && (
              <button
                type="button"
                onClick={() => addUnlistedItem('')}
                className="btn-outline"
                style={{ gap: 6, padding: '9px 15px', fontSize: '0.82rem', background: '#fffbeb', borderColor: '#f59e0b66', color: '#92400e' }}
              >
                <Plus size={15} /> Custom / Unlisted Item
              </button>
            )}
          </div>
        )}
      </div>

      {completedSale ? (
        <motion.div
          className="glass-card"
          style={{ maxWidth: 620, margin: '28px auto', padding: 34, textAlign: 'center', border: '1px solid rgba(101,163,13,0.3)' }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div style={{ width: 64, height: 64, borderRadius: 18, background: '#ecfccb', color: '#4d7c0f', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <CheckCircle2 size={36} />
          </div>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#4d7c0f' }}>
            {isEdit ? 'Invoice Updated & Stock Synced' : 'Invoice Generated'}
          </div>
          <h2 className="font-display" style={{ fontSize: '1.5rem', fontWeight: 800, margin: '4px 0 6px' }}>
            {completedSale.invoiceNumber}
          </h2>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.9rem', marginBottom: completedSale.customerAddress ? 6 : 16 }}>
            Customer: <strong>{completedSale.customerName}</strong> · Net Total:{' '}
            <strong style={{ color: '#4d7c0f', fontSize: '1.05rem' }}>{fmt(completedSale.totalAmount)}</strong>
          </p>
          {completedSale.customerAddress && (
            <p style={{ color: 'var(--color-ash)', fontSize: '0.82rem', marginBottom: 14, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={13} /> {completedSale.customerAddress}
            </p>
          )}

          {(completedSale.extraCharges?.total > 0 || completedSale.discount > 0 || completedSale.amountDue > 0 || completedSale.amountPayableToCustomer > 0) && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
              {completedSale.extraCharges?.total > 0 && (
                <span className="badge badge-blue">Extra Charges: +{fmt(completedSale.extraCharges.total)}</span>
              )}
              {completedSale.discount > 0 && (
                <span className="badge badge-gray">Discount: -{fmt(completedSale.discount)}</span>
              )}
              {completedSale.amountDue > 0 && (
                <span className="badge badge-gold">Pay Later Due: {fmt(completedSale.amountDue)}</span>
              )}
              {completedSale.amountPayableToCustomer > 0 && (
                <span className="badge badge-blue">Shop Owes Customer: {fmt(completedSale.amountPayableToCustomer)}</span>
              )}
            </div>
          )}

          {negativeStockAlerts.length > 0 && (
            <div
              style={{
                textAlign: 'left',
                marginBottom: 20,
                padding: '14px 16px',
                borderRadius: 12,
                background: '#fef2f2',
                border: '1.5px solid #fca5a5',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b91c1c', fontWeight: 800, fontSize: '0.88rem', marginBottom: 6 }}>
                <AlertTriangle size={17} />
                <span>Negative Stock Alert ({negativeStockAlerts.length} item{negativeStockAlerts.length > 1 ? 's' : ''})</span>
              </div>
              <p style={{ fontSize: '0.76rem', color: '#7f1d1d', marginBottom: 8 }}>
                The sale was recorded, and inventory stock for the item(s) below is now negative. Please record a purchase or adjust stock:
              </p>
              <div className="space-y-1.5">
                {negativeStockAlerts.map((a) => (
                  <div
                    key={a.productId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: '#ffffff',
                      border: '1px solid #fecaca',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>
                      {a.productName} {a.sku ? <span style={{ color: '#64748b', fontFamily: 'monospace', fontSize: '0.72rem' }}>({a.sku})</span> : null}
                    </span>
                    <span style={{ fontWeight: 800, color: '#dc2626' }}>
                      Stock: {a.newStock} {a.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setPrintOpen(true)} className="btn-primary" style={{ gap: 8 }}>
              <Printer size={16} /> Print 80mm Bill
            </button>
            {isEdit ? (
              <button
                type="button"
                onClick={() => {
                  setCompletedSale(null);
                  loadData();
                }}
                className="btn-outline"
                style={{ gap: 6 }}
              >
                <RotateCcw size={15} /> Keep Editing
              </button>
            ) : (
              <button type="button" onClick={resetSaleForm} className="btn-outline" style={{ gap: 6 }}>
                <RotateCcw size={15} /> New Sale
              </button>
            )}
            <button type="button" onClick={() => navigate('/admin/sales/history')} className="btn-ghost">
              Sales History <ArrowRight size={14} />
            </button>
          </div>
        </motion.div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Search + Line Items */}
            <div className="lg:col-span-8 space-y-4">
              {hasExchange ? (
                <div className="glass-card" style={{ padding: 16, background: '#f0f9ff', border: '1px solid #bae6fd', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Lock size={18} color="#0369a1" style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '0.82rem', color: '#0c4a6e' }}>
                    <b>Items locked for exchange consistency:</b> This bill already has return/replacement transactions. You can freely edit customer info, bill date, payment mode, payment status, paid amount, pay-later balance, and notes below.
                  </div>
                </div>
              ) : (
              /* Spotlight Search Card */
              <div ref={searchWrapRef} className="glass-card" style={{ padding: 18, position: 'relative', zIndex: 30 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-dark-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    1. Add Products to Bill
                  </span>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-ash)' }}>
                    {products.length} catalog item{products.length !== 1 ? 's' : ''} (most sold shown first)
                  </span>
                </div>

                <div style={{ position: 'relative' }}>
                  <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#65a30d' }} />
                  <input
                    className="input-field"
                    style={{
                      paddingLeft: 42,
                      paddingRight: searchQ || searchOpen ? 38 : 14,
                      paddingTop: 12,
                      paddingBottom: 12,
                      fontSize: '0.95rem',
                      background: 'var(--color-surface)',
                      border: '1.5px solid var(--color-border)',
                    }}
                    placeholder="Click to see most sold items, or search by name, SKU, size..."
                    value={searchQ}
                    onFocus={() => setSearchOpen(true)}
                    onClick={() => setSearchOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setSearchOpen(false);
                    }}
                    onChange={(e) => handleSearch(e.target.value)}
                  />
                  {(searchQ || searchOpen) && (
                    <button
                      type="button"
                      onClick={() => { setSearchQ(''); setSearchOpen(false); }}
                      style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ash)', padding: 4 }}
                      title="Close dropdown"
                    >
                      <X size={16} />
                    </button>
                  )}

                  {searchOpen && (
                    <div
                      className="glass-card"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 6px)',
                        left: 0,
                        right: 0,
                        zIndex: 60,
                        padding: 8,
                        maxHeight: 380,
                        overflowY: 'auto',
                        boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.16)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 10px 6px', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4d7c0f' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <TrendingUp size={12} /> {searchQ.trim() ? 'Matching Products (Most Sold First)' : 'Most Sold Items First'}
                        </span>
                        <span style={{ color: 'var(--color-ash)' }}>{displayedSearchResults.length} shown</span>
                      </div>

                      {displayedSearchResults.map((p) => {
                        const avail = getProductMaxStock(p);
                        const soldInfo = popularStats[String(p._id)];
                        return (
                        <button
                          key={p._id}
                          type="button"
                          onClick={() => addItem(p)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            width: '100%',
                            padding: '10px 12px',
                            border: 'none',
                            background: 'none',
                            cursor: 'pointer',
                            borderRadius: 8,
                            textAlign: 'left',
                            gap: 10,
                            transition: 'background 0.15s',
                          }}
                          onMouseOver={(e) => (e.currentTarget.style.background = '#f7fee7')}
                          onMouseOut={(e) => (e.currentTarget.style.background = 'none')}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-dark)' }}>
                                {p.name}
                              </span>
                              {soldInfo?.timesSold > 0 && (
                                <span className="badge" style={{ fontSize: '0.62rem', background: '#ecfccb', color: '#3f6212' }}>
                                  Sold {soldInfo.timesSold}x
                                </span>
                              )}
                              {p.size && p.size.trim() !== '1' && (
                                <span className="badge badge-gray" style={{ fontSize: '0.65rem' }}>{p.size}</span>
                              )}
                              {p.gstIncluded && p.gstRate > 0 && (
                                <span className="badge badge-blue" style={{ fontSize: '0.62rem' }}>Incl. {p.gstRate}% GST</span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                              <span>{p.category}</span>
                              {p.isIndigenous ? (
                                <span style={{ color: '#6d28d9', fontWeight: 700 }}>· Indigenous ({p.unit || 'kg'})</span>
                              ) : avail < 0 ? (
                                <span style={{ color: '#dc2626', fontWeight: 700 }}>· Negative Stock: {avail} {p.unit}</span>
                              ) : avail === 0 ? (
                                <span style={{ color: '#d97706', fontWeight: 700 }}>· Out of Stock (0 {p.unit})</span>
                              ) : (
                                <span style={{ color: '#4d7c0f', fontWeight: 600 }}>· Stock: {avail} {p.unit}</span>
                              )}
                              {p.location && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--color-dark-muted)' }}>
                                  <MapPin size={10} /> {p.location}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontWeight: 800, color: '#4d7c0f', fontSize: '0.95rem' }}>{fmt(p.sellingPrice)}</div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--color-ash)' }}>per {p.unit || 'pcs'}</div>
                          </div>
                        </button>
                        );
                      })}

                      {searchQ.trim() && (
                        <button
                          type="button"
                          onClick={() => addUnlistedItem(searchQ)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            width: '100%',
                            padding: '10px 12px',
                            marginTop: displayedSearchResults.length > 0 ? 6 : 0,
                            border: '1px dashed rgba(245, 158, 11, 0.55)',
                            background: '#fffbeb',
                            cursor: 'pointer',
                            borderRadius: 8,
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <AlertCircle size={15} color="#d97706" />
                            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#92400e' }}>
                              Sell "{searchQ}" as Custom / Unlisted Item
                            </span>
                          </div>
                          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#d97706' }}>+ Add</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              )}

              {/* Bill Items List */}
              {items.length === 0 ? (
                <div
                  className="glass-card"
                  style={{
                    padding: '48px 24px',
                    textAlign: 'center',
                    borderStyle: 'dashed',
                    background: 'var(--color-surface)',
                  }}
                >
                  <div style={{ width: 52, height: 52, borderRadius: 14, background: '#ecfccb', color: '#65a30d', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <ShoppingCart size={24} />
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-dark)', marginBottom: 4 }}>
                    No items in this bill yet
                  </div>
                  <p style={{ fontSize: '0.84rem', color: 'var(--color-ash)', marginBottom: 16 }}>
                    Type in the search bar above to add inventory products, or add a quick custom item.
                  </p>
                  <button
                    type="button"
                    onClick={() => addUnlistedItem('')}
                    className="btn-outline"
                    style={{ fontSize: '0.82rem', padding: '8px 16px' }}
                  >
                    <Plus size={14} /> Add Unlisted Item
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const priceChanged =
                      !item.isUnlisted &&
                      item.originalSellingPrice !== null &&
                      Number(item.sellingPrice || 0) !== Number(item.originalSellingPrice);
                    const lineTotal = Number(item.sellingPrice || 0) * Number(item.quantity || 0);

                    return (
                      <motion.div
                        key={`${item.productId || 'unlisted'}-${idx}`}
                        className="glass-card"
                        style={{
                          padding: '16px 18px',
                          borderLeft: item.isUnlisted
                            ? '4px solid #f59e0b'
                            : item.isIndigenous
                            ? '4px solid #7c3aed'
                            : '4px solid #65a30d',
                          background: item.isUnlisted ? '#fffdf7' : '#ffffff',
                        }}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                      >
                        {/* Top row: Item badge/title + controls */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                            <span
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 7,
                                background: item.isUnlisted ? '#fef3c7' : '#f1f5f9',
                                color: item.isUnlisted ? '#b45309' : 'var(--color-dark-muted)',
                                fontSize: '0.75rem',
                                fontWeight: 800,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                marginTop: 1,
                              }}
                            >
                              {idx + 1}
                            </span>

                            <div style={{ flex: 1, minWidth: 0 }}>
                              {item.isUnlisted ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                  <span className="badge badge-gold" style={{ fontSize: '0.68rem', gap: 4 }}>
                                    <AlertCircle size={11} /> Not in Inventory
                                  </span>
                                  <span style={{ fontSize: '0.72rem', color: '#b45309' }}>
                                    Reminder appears on Home Dashboard
                                  </span>
                                </div>
                              ) : (
                                <>
                                  <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', color: 'var(--color-dark)' }}>
                                    <span>{item.productName}</span>
                                    {item.isIndigenous && (
                                      <span className="badge" style={{ fontSize: '0.64rem', background: '#ede9fe', color: '#6d28d9' }}>
                                        Indigenous
                                      </span>
                                    )}
                                    {item.gstIncluded && Number(item.gstRate) > 0 && (
                                      <span className="badge badge-blue" style={{ fontSize: '0.64rem' }}>
                                        Incl. {item.gstRate}% GST
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', marginTop: 2 }}>
                                    {item.isIndigenous
                                      ? `Made in Shop (${item.unit})`
                                      : `Stock: ${item.maxStock} ${item.unit}`}
                                    {!item.isIndigenous &&
                                      item.maxStock !== null &&
                                      Number((Number(item.maxStock) - Number(item.quantity || 0)).toFixed(2)) < 0 && (
                                        <span style={{ color: '#dc2626', fontWeight: 700, marginLeft: 6 }}>
                                          · After sale: {Number((Number(item.maxStock) - Number(item.quantity || 0)).toFixed(2))} {item.unit} (Negative)
                                        </span>
                                      )}
                                    {item.productSku ? ` · ${item.productSku}` : ''} · Saved Rate: {fmt(item.originalSellingPrice)}/{item.unit}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            {!hasExchange && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => updateItem(idx, 'showAmountCalc', !item.showAmountCalc)}
                                  className={item.showAmountCalc ? 'btn-primary' : 'btn-outline'}
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '0.72rem',
                                    gap: 4,
                                    borderRadius: 7,
                                    ...(item.showAmountCalc
                                      ? { background: '#6d28d9', color: '#ffffff', borderColor: '#6d28d9' }
                                      : { borderColor: '#c4b5fd', color: '#6d28d9' }),
                                  }}
                                  title="Calculate Quantity from Customer Rupees (e.g. ₹300)"
                                >
                                  <Calculator size={12} /> ₹ → Qty
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateItem(idx, 'showBlockCalc', !item.showBlockCalc)}
                                  className={item.showBlockCalc ? 'btn-primary' : 'btn-outline'}
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '0.72rem',
                                    gap: 4,
                                    borderRadius: 7,
                                    ...(item.showBlockCalc
                                      ? { background: '#059669', color: '#ffffff', borderColor: '#059669' }
                                      : { borderColor: '#6ee7b7', color: '#047857' }),
                                  }}
                                  title="Convert Blocks between CBM & Loose Pieces"
                                >
                                  <Blocks size={12} /> CBM ↔ Pcs
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateItem(idx, 'showCalc', !item.showCalc)}
                                  className={item.showCalc ? 'btn-primary' : 'btn-outline'}
                                  style={{ padding: '5px 10px', fontSize: '0.72rem', gap: 4, borderRadius: 7 }}
                                  title="Calculate by Length × Width / Size"
                                >
                                  <Ruler size={12} /> {item.unit === 'cft' ? 'L×W×H' : 'L×W Calc'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeItem(idx)}
                                  className="btn-ghost"
                                  style={{ padding: 6, color: '#ef4444' }}
                                  title="Remove item"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {item.isUnlisted && (
                          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 12 }}>
                            <div>
                              <label className="input-label">Item Name *</label>
                              <input
                                className="input-field"
                                placeholder="Enter item name..."
                                value={item.productName}
                                disabled={hasExchange}
                                onChange={(e) => updateItem(idx, 'productName', e.target.value)}
                                required
                              />
                            </div>
                            <div>
                              <label className="input-label">Unit</label>
                              <select
                                className="input-field"
                                value={item.unit}
                                disabled={hasExchange}
                                onChange={(e) => {
                                  const newUnit = e.target.value;
                                  updateItem(idx, 'unit', newUnit);
                                  if (newUnit === 'cbm') {
                                    updateItem(idx, 'showBlockCalc', true);
                                    updateItem(idx, 'showCalc', false);
                                  } else if (newUnit === 'sqft' || newUnit === 'cft') {
                                    updateItem(idx, 'showCalc', true);
                                  }
                                }}
                              >
                                {PRODUCT_UNITS.map((u) => (
                                  <option key={u.value} value={u.value}>{u.label}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        {/* Rupees -> Quantity Calculator (ideal for Indigenous items like Kura sold by customer's rupee budget) */}
                        {item.showAmountCalc && !hasExchange && (
                          <div
                            style={{
                              marginBottom: 12,
                              padding: '12px 14px',
                              borderRadius: 10,
                              background: '#f5f3ff',
                              border: '1px solid #ddd6fe',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#5b21b6' }}>
                                Customer Amount → Auto Quantity Calculator (Rate: {fmt(item.sellingPrice)}/{item.unit})
                              </span>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                {[50, 100, 200, 300, 500].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => updateTargetAmount(idx, String(preset))}
                                    style={{
                                      padding: '2px 8px',
                                      fontSize: '0.7rem',
                                      fontWeight: 700,
                                      borderRadius: 6,
                                      cursor: 'pointer',
                                      border: Number(item.targetAmount) === preset ? '1px solid #6d28d9' : '1px solid #ddd6fe',
                                      background: Number(item.targetAmount) === preset ? '#6d28d9' : '#ffffff',
                                      color: Number(item.targetAmount) === preset ? '#ffffff' : '#5b21b6',
                                    }}
                                  >
                                    ₹{preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 220px) 1fr', gap: 10, alignItems: 'center' }}>
                              <div>
                                <label className="input-label" style={{ fontSize: '0.7rem', color: '#5b21b6' }}>
                                  Customer Wants for ₹ (Amount)
                                </label>
                                <input
                                  className="input-field"
                                  data-sale-amt={idx}
                                  type="number"
                                  min="0"
                                  step="any"
                                  placeholder="e.g. 300"
                                  value={item.targetAmount}
                                  onChange={(e) => updateTargetAmount(idx, e.target.value)}
                                  style={{ fontWeight: 700, borderColor: '#c4b5fd', background: '#ffffff' }}
                                />
                              </div>
                              <div style={{ fontSize: '0.8rem', paddingTop: 14 }}>
                                {Number(item.sellingPrice) <= 0 ? (
                                  <span style={{ color: '#b45309', fontWeight: 600 }}>
                                    Enter selling rate below to compute {item.unit} automatically.
                                  </span>
                                ) : Number(item.targetAmount) > 0 ? (
                                  <span style={{ color: '#15803d', fontWeight: 700 }}>
                                    ₹{Number(item.targetAmount).toLocaleString('en-IN')} ÷ {fmt(item.sellingPrice)}/{item.unit} ={' '}
                                    <span style={{ fontSize: '0.92rem', textDecoration: 'underline' }}>
                                      {item.quantity} {item.unit}
                                    </span>
                                  </span>
                                ) : (
                                  <span style={{ color: '#6b7280' }}>
                                    Type how many rupees customer wants (e.g. 300) to auto-fill Qty in {item.unit}.
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Two-way Block Converter (CBM <-> Loose Pieces) */}
                        {item.showBlockCalc && (
                          <BlockCbmConverter
                            item={item}
                            rate={item.sellingPrice}
                            mode="sale"
                            disabled={hasExchange}
                            onApply={(patch) => applyBlockConversion(idx, patch)}
                          />
                        )}

                        {/* Dimension / Area / Volume Calculator */}
                        {item.showCalc && (
                          <div
                            style={{
                              marginBottom: 12,
                              padding: '12px 14px',
                              borderRadius: 10,
                              background: '#eff6ff',
                              border: '1px solid #bfdbfe',
                            }}
                          >
                            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1d4ed8', marginBottom: 8, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                              <span>
                                {item.unit === 'sqft'
                                  ? 'Area Calculator (Length × Width = Sq.Ft)'
                                  : item.unit === 'cft'
                                  ? 'Volume Calculator (L × W × H = CFT)'
                                  : `Size Calculator (Length / Size × Pieces = Total ${item.unit})`}
                              </span>
                              {item.dimensionNote && (
                                <span style={{ color: '#15803d' }}>
                                  {item.dimensionNote} = {item.quantity} {item.unit}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))', gap: 8 }}>
                              <div>
                                <label className="input-label" style={{ fontSize: '0.7rem' }}>
                                  Length {item.unit === 'sqft' || item.unit === 'cft' ? '(ft)' : `(${item.unit})`}
                                </label>
                                <input
                                  className="input-field"
                                  type="number"
                                  min="0"
                                  step="any"
                                  placeholder="e.g. 4"
                                  value={item.dimL}
                                  onChange={(e) => updateDimension(idx, 'dimL', e.target.value)}
                                />
                              </div>

                              {(item.unit === 'sqft' || item.unit === 'cft') && (
                                <div>
                                  <label className="input-label" style={{ fontSize: '0.7rem' }}>Width (ft)</label>
                                  <input
                                    className="input-field"
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="e.g. 3"
                                    value={item.dimW}
                                    onChange={(e) => updateDimension(idx, 'dimW', e.target.value)}
                                  />
                                </div>
                              )}

                              {item.unit === 'cft' && (
                                <div>
                                  <label className="input-label" style={{ fontSize: '0.7rem' }}>Height (ft)</label>
                                  <input
                                    className="input-field"
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="e.g. 2.5"
                                    value={item.dimH}
                                    onChange={(e) => updateDimension(idx, 'dimH', e.target.value)}
                                  />
                                </div>
                              )}

                              <div>
                                <label className="input-label" style={{ fontSize: '0.7rem' }}>Pieces / Nos</label>
                                <input
                                  className="input-field"
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={item.dimPcs}
                                  onChange={(e) => updateDimension(idx, 'dimPcs', e.target.value)}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Quantity, Rate & Line Total Bar */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, alignItems: 'end' }}>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.74rem' }}>Qty ({item.unit})</label>
                            <input
                              className="input-field"
                              data-sale-qty={idx}
                              type="number"
                              min="0.0001"
                              step="any"
                              placeholder="Enter qty"
                              value={item.quantity}
                              onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                              disabled={hasExchange}
                              required
                              style={{ fontWeight: 700 }}
                            />
                          </div>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.74rem' }}>Rate / {item.unit} (₹)</label>
                            <input
                              className="input-field"
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0.00"
                              value={item.sellingPrice}
                              onChange={(e) => updateItem(idx, 'sellingPrice', e.target.value)}
                              disabled={hasExchange}
                              required
                              style={{ fontWeight: 700 }}
                            />
                          </div>
                          <div
                            style={{
                              padding: '9px 12px',
                              borderRadius: 8,
                              background: '#f7fee7',
                              border: '1px solid #d9f99d',
                              textAlign: 'right',
                            }}
                          >
                            <div style={{ fontSize: '0.66rem', color: '#4d7c0f', fontWeight: 700, textTransform: 'uppercase' }}>
                              Line Total
                            </div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#3f6212' }}>
                              {fmt(lineTotal)}
                            </div>
                          </div>
                        </div>

                        {priceChanged && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: '8px 12px',
                              borderRadius: 8,
                              background: '#f7fee7',
                              border: '1px solid #bef264',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              flexWrap: 'wrap',
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-dark)' }}>
                              <input
                                type="checkbox"
                                checked={Boolean(item.updatePricePermanently)}
                                onChange={(e) => updateItem(idx, 'updatePricePermanently', e.target.checked)}
                              />
                              <span>
                                Save new rate permanently ({fmt(item.originalSellingPrice)} → {fmt(item.sellingPrice)})
                              </span>
                            </label>
                            <span style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                              {item.updatePricePermanently ? 'Updates Inventory' : 'Only this bill'}
                            </span>
                          </div>
                        )}

                        {/* Compact GST footer */}
                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: hasExchange ? 'not-allowed' : 'pointer', fontSize: '0.75rem', fontWeight: 600, color: item.gstIncluded ? '#1d4ed8' : 'var(--color-ash)' }}>
                              <input
                                type="checkbox"
                                checked={Boolean(item.gstIncluded)}
                                disabled={hasExchange}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, gstIncluded: checked, gstRate: checked ? (it.gstRate || 18) : 0 }
                                        : it
                                    )
                                  );
                                }}
                                style={{ accentColor: '#2563eb' }}
                              />
                              GST Included
                            </label>
                            {item.gstIncluded && (
                              <>
                                <select
                                  className="input-field"
                                  value={item.gstRate || 18}
                                  disabled={hasExchange}
                                  onChange={(e) => updateItem(idx, 'gstRate', Number(e.target.value))}
                                  style={{ width: 'auto', padding: '2px 8px', fontSize: '0.73rem', fontWeight: 700, color: '#1d4ed8' }}
                                >
                                  {GST_SLABS.map((slab) => (
                                    <option key={slab} value={slab}>{slab}% GST</option>
                                  ))}
                                </select>
                                {lineTotal > 0 && (() => {
                                  const b = calcInclusiveGst(lineTotal, item.gstRate);
                                  return (
                                    <span style={{ fontSize: '0.71rem', color: '#1e40af' }}>
                                      Base: ₹{b.taxable.toFixed(2)} + GST: ₹{b.gst.toFixed(2)}
                                    </span>
                                  );
                                })()}
                              </>
                            )}
                          </div>
                          {item.dimensionNote && (
                            <span style={{ fontSize: '0.72rem', color: '#2563eb', fontWeight: 600 }}>
                              Size: {item.dimensionNote}
                            </span>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Sticky Customer + Payment + Total Dock */}
            <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-5">
              {/* Customer Details Card */}
              <div className="glass-card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#f1f5f9', color: 'var(--color-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <User size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Customer Details</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem' }}>Customer Name</label>
                    <input
                      className="input-field"
                      placeholder="Walk-in Customer"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem' }}>Mobile Number (Optional)</label>
                    <div style={{ position: 'relative' }}>
                      <Phone size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
                      <input
                        className="input-field"
                        style={{ paddingLeft: 34 }}
                        placeholder="+91 XXXXX XXXXX"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem' }}>Address (Optional)</label>
                    <div style={{ position: 'relative' }}>
                      <MapPin size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
                      <input
                        className="input-field"
                        style={{ paddingLeft: 34 }}
                        placeholder="Village / Street / Area"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={11} /> Bill Date &amp; Time
                    </label>
                    <input
                      className="input-field"
                      type="datetime-local"
                      value={saleDate}
                      onChange={(e) => setSaleDate(e.target.value)}
                    />
                  </div>
                  {isEdit && creditApplied > 0 && (
                    <div style={{ padding: '8px 10px', borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.78rem', color: '#1e40af', fontWeight: 600 }}>
                      Redeemed Store Credit ({creditInvoiceLabel || 'Prev Bill'}): <b>{fmt(creditApplied)}</b>
                    </div>
                  )}
                  {!isEdit && openCredits.length > 0 && (
                    <div>
                      <label className="input-label" style={{ fontSize: '0.74rem', color: '#1d4ed8' }}>
                        Redeem Customer Store Credit ({openCredits.length} open)
                      </label>
                      <select
                        className="input-field"
                        value={selectedCredit?._id || ''}
                        onChange={(e) => {
                          const found = openCredits.find((c) => c._id === e.target.value) || null;
                          setSelectedCredit(found);
                          if (found) {
                            if (!customerName && found.customerName) setCustomerName(found.customerName);
                            if (!customerPhone && found.customerPhone) setCustomerPhone(found.customerPhone);
                            if (!customerAddress && found.customerAddress) setCustomerAddress(found.customerAddress);
                          }
                        }}
                        style={{ background: selectedCredit ? '#eff6ff' : undefined, fontSize: '0.8rem' }}
                      >
                        <option value="">-- No Store Credit Applied --</option>
                        {openCredits.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.invoiceNumber} · {c.customerName} (Bal: {fmt(c.storeCreditBalance)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment, Discount & Settlement Dock */}
              <div className="glass-card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#ecfccb', color: '#4d7c0f', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CreditCard size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Payment &amp; Adjustments</span>
                </div>

                {/* Payment Mode Chips */}
                <div style={{ marginBottom: 12 }}>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Payment Mode</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {PAYMENT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMode(m)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: paymentMode === m ? '1.5px solid var(--color-dark)' : '1px solid var(--color-border)',
                          background: paymentMode === m ? 'var(--color-dark)' : 'var(--color-surface)',
                          color: paymentMode === m ? '#ffffff' : 'var(--color-dark-muted)',
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMode === 'Cash' && (
                  <div style={{ marginBottom: 12 }}>
                    <CashBoxSelector
                      value={cashBox}
                      onChange={setCashBox}
                      label="Cash Received In (Drawer)"
                    />
                  </div>
                )}

                {/* Payment Status Chips */}
                <div style={{ marginBottom: 12 }}>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Payment Status</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {PAYMENT_STATUSES.map((st) => {
                      const active = effectivePaymentStatus === st.value;
                      return (
                        <button
                          key={st.value}
                          type="button"
                          onClick={() => {
                            setPaymentStatus(st.value);
                            if (st.value === 'Paid') {
                              setCashGiven('');
                              setChangeReturned('');
                              setAmountPayableToCustomer('');
                            } else if (st.value === 'Pending') {
                              setCashGiven('0');
                              setChangeReturned('');
                            } else {
                              if (cashGiven === '0') setCashGiven('');
                              document.getElementById('sale-money-given')?.focus();
                            }
                          }}
                          style={{
                            padding: '7px 6px',
                            borderRadius: 8,
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: active ? `1.5px solid ${st.color}` : '1px solid var(--color-border)',
                            background: active ? st.bg : 'var(--color-surface)',
                            color: active ? st.color : 'var(--color-ash)',
                          }}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Delivery & Other Extra Charges (direct inputs, no checkboxes) */}
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.73rem' }}>
                        Delivery Charges (₹)
                      </label>
                      <input
                        className="input-field"
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={hasExchange}
                        placeholder="0"
                        value={extraDeliveryAmt}
                        onChange={(e) => setExtraDeliveryAmt(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.73rem' }}>
                        Other Charges (₹)
                      </label>
                      <input
                        className="input-field"
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={hasExchange}
                        placeholder="0"
                        value={extraOtherAmt}
                        onChange={(e) => setExtraOtherAmt(e.target.value)}
                      />
                    </div>
                  </div>
                  {Number(extraOtherAmt || 0) > 0 && (
                    <input
                      className="input-field"
                      disabled={hasExchange}
                      placeholder="Other charge name (e.g. Tempo / Packing / Unloading)"
                      value={extraOtherLabel}
                      onChange={(e) => setExtraOtherLabel(e.target.value)}
                      style={{ fontSize: '0.75rem', padding: '6px 10px' }}
                    />
                  )}
                </div>

                {/* Discount + Auto Decimal Round Off */}
                <div style={{ marginBottom: 12 }}>
                  <label className="input-label" style={{ fontSize: '0.73rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Tag size={11} /> Discount (₹)
                  </label>
                  <input
                    className="input-field"
                    type="number"
                    min="0"
                    max={Number((subtotal + extraChargesTotal).toFixed(2)) || undefined}
                    step="0.01"
                    disabled={hasExchange}
                    placeholder="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                  {hasDecimalTotal && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#f8fafc',
                        border: '1px solid var(--color-border)',
                      }}
                    >
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-ash)', marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
                        <span>Decimal Payable (₹{rawPayableBeforeRound.toFixed(2)})</span>
                        {roundMode !== '' && (
                          <button
                            type="button"
                            onClick={() => setRoundMode('')}
                            style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 700, fontSize: '0.68rem', cursor: 'pointer', padding: 0 }}
                          >
                            Reset Exact
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => setRoundMode((m) => (m === 'down' ? '' : 'down'))}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 7,
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: roundMode === 'down' ? '1.5px solid #15803d' : '1px solid var(--color-border)',
                            background: roundMode === 'down' ? '#dcfce7' : '#ffffff',
                            color: roundMode === 'down' ? '#15803d' : 'var(--color-dark)',
                          }}
                        >
                          Round Down → ₹{floorPayableTarget}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoundMode((m) => (m === 'up' ? '' : 'up'))}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 7,
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: roundMode === 'up' ? '1.5px solid #1d4ed8' : '1px solid var(--color-border)',
                            background: roundMode === 'up' ? '#dbeafe' : '#ffffff',
                            color: roundMode === 'up' ? '#1d4ed8' : 'var(--color-dark)',
                          }}
                        >
                          Round Up → ₹{ceilPayableTarget}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Cash Counter: Money Given & Change Returned -> Auto Paid / Due / Change Owed */}
                <div
                  style={{
                    marginBottom: 12,
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--color-dark)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Money Given &amp; Change Counter
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.7rem' }}>Customer Gave (₹)</label>
                      <input
                        id="sale-money-given"
                        className="input-field"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder={String(netPayableAfterCredit)}
                        value={cashGiven}
                        onChange={(e) => setCashGiven(e.target.value)}
                        style={{ fontWeight: 700, background: '#ffffff' }}
                      />
                    </div>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.7rem' }}>Change Returned (₹)</label>
                      <input
                        className="input-field"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={changeReturned}
                        onChange={(e) => setChangeReturned(e.target.value)}
                        style={{ fontWeight: 700, background: '#ffffff' }}
                      />
                    </div>
                  </div>

                  {(hasCashCounter || customerPayLaterDue > 0 || shopToPayCustomer > 0) && (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px dashed var(--color-border)',
                        fontSize: '0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803d', fontWeight: 700 }}>
                        <span>Net Paid (In Cash):</span>
                        <span>{fmt(paidNow)}</span>
                      </div>
                      {customerPayLaterDue > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#b45309', fontWeight: 800 }}>
                          <span>Customer Due (Pay Later):</span>
                          <span>{fmt(customerPayLaterDue)}</span>
                        </div>
                      )}
                      {shopToPayCustomer > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#1d4ed8', fontWeight: 800 }}>
                          <span>Change Due to Customer:</span>
                          <span>{fmt(shopToPayCustomer)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {(customerPayLaterDue > 0 || shopToPayCustomer > 0) && (
                  <div style={{ marginBottom: 12 }}>
                    <label className="input-label" style={{ fontSize: '0.73rem' }}>Pay Later / Return Note</label>
                    <input
                      className="input-field"
                      placeholder="e.g. Customer will pay Monday / Change due"
                      value={customerBalanceNote}
                      onChange={(e) => setCustomerBalanceNote(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Bill Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="Site / delivery note..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>

              {/* High-Contrast Total Summary & Submit Dock */}
              <div
                className="glass-card"
                style={{
                  padding: 18,
                  background: '#0f172a',
                  color: '#ffffff',
                  border: '1px solid #1e293b',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#bef264' }}>
                    <Receipt size={14} /> Bill Summary
                  </span>
                  <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                    {items.length} item{items.length !== 1 ? 's' : ''} · {Number(totalQty.toFixed(2))} qty
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem', marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                    <span>Items Subtotal</span>
                    <span>{fmt(subtotal)}</span>
                  </div>
                  {(hasExchange ? Number(editingSale?.extraCharges?.packing?.amount || 0) : 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7dd3fc' }}>
                      <span>Packing Charge</span>
                      <span>+{fmt(editingSale.extraCharges.packing.amount)}</span>
                    </div>
                  )}
                  {(hasExchange ? Number(editingSale?.extraCharges?.delivery?.amount || 0) : deliveryCharge) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7dd3fc' }}>
                      <span>Delivery Charge</span>
                      <span>+{fmt(hasExchange ? editingSale.extraCharges.delivery.amount : deliveryCharge)}</span>
                    </div>
                  )}
                  {(hasExchange ? Number(editingSale?.extraCharges?.other?.amount || 0) : otherCharge) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7dd3fc' }}>
                      <span>{hasExchange ? (editingSale.extraCharges.other.label || 'Other') : (extraOtherLabel.trim() || 'Other')}</span>
                      <span>+{fmt(hasExchange ? editingSale.extraCharges.other.amount : otherCharge)}</span>
                    </div>
                  )}
                  {discountAmt > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fda4af', fontWeight: 600 }}>
                      <span>Discount</span>
                      <span>-{fmt(discountAmt)}</span>
                    </div>
                  )}
                  {roundOffNum !== 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1', fontWeight: 600 }}>
                      <span>Round Off</span>
                      <span>{roundOffNum > 0 ? `+${fmt(roundOffNum)}` : `-${fmt(Math.abs(roundOffNum))}`}</span>
                    </div>
                  )}
                  {creditApplied > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7dd3fc', fontWeight: 700 }}>
                      <span>Store Credit ({creditInvoiceLabel || 'Old Bill'})</span>
                      <span>-{fmt(creditApplied)}</span>
                    </div>
                  )}
                  {gstSummary.gst > 0 && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8', fontSize: '0.76rem' }}>
                        <span>Taxable (Excl. GST)</span>
                        <span>₹{gstSummary.taxable.toFixed(2)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#93c5fd', fontSize: '0.76rem' }}>
                        <span>CGST + SGST (Incl.)</span>
                        <span>₹{totalCgst.toFixed(2)} + ₹{totalSgst.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {(effectivePaymentStatus !== 'Paid' || hasCashCounter) && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#93c5fd', fontWeight: 600 }}>
                      <span>Net Cash Paid{hasCashCounter && changeReturnedNum > 0 ? ` (${fmt(cashGivenNum)} - ${fmt(changeReturnedNum)})` : ''}</span>
                      <span>{fmt(paidNow)}</span>
                    </div>
                  )}
                  {customerPayLaterDue > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fcd34d', fontWeight: 700, paddingTop: 4, borderTop: '1px dashed #334155' }}>
                      <span>Pay Later (Customer Due)</span>
                      <span>{fmt(customerPayLaterDue)}</span>
                    </div>
                  )}
                  {shopToPayCustomer > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7dd3fc', fontWeight: 700, paddingTop: 4, borderTop: '1px dashed #334155' }}>
                      <span>We Owe Customer</span>
                      <span>{fmt(shopToPayCustomer)}</span>
                    </div>
                  )}
                </div>

                <div style={{ padding: '12px 0', borderTop: '1px solid #334155', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#e2e8f0' }}>
                    {creditApplied > 0 ? 'NET PAYABLE' : gstSummary.gst > 0 ? 'NET TOTAL (INCL GST)' : 'NET TOTAL'}
                  </span>
                  <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#bef264', letterSpacing: '-0.02em' }}>
                    {fmt(netPayableAfterCredit)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={loading || items.length === 0}
                  style={{
                    width: '100%',
                    padding: '13px 18px',
                    borderRadius: 10,
                    border: 'none',
                    background: loading || items.length === 0 ? '#334155' : '#a3e635',
                    color: loading || items.length === 0 ? '#94a3b8' : '#0f172a',
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: '0.96rem',
                    cursor: loading || items.length === 0 ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'transform 0.15s ease',
                  }}
                >
                  <Sparkles size={17} />
                  <span>
                    {loading
                      ? (isEdit ? 'Updating Sale...' : 'Recording Sale...')
                      : `${isEdit ? 'Update Sale' : 'Complete Sale'} · ${fmt(netPayableAfterCredit)}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      <ThermalPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        type="sale"
        data={completedSale}
      />
    </div>
  );
}
