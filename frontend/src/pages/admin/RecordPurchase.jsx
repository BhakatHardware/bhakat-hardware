import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Search, Plus, Trash2, Truck, X, Printer, CheckCircle2,
  Building2, Phone, FileText, CreditCard, Receipt, MapPin, Blocks,
  ArrowRight, ArrowLeft, RotateCcw, PackagePlus, Calendar
} from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import BlockCbmConverter from '../../components/common/BlockCbmConverter';
import CashBoxSelector from '../../components/common/CashBoxSelector';
import { PRODUCT_UNITS, createInitialBlockState } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const toLocalDateTimeInput = (d) => {
  const dt = d ? new Date(d) : new Date();
  if (isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};
const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];
const PAYMENT_MODES = ['Cash', 'UPI', 'Credit', 'Bank Transfer', 'Cheque', 'Other'];
const PAYMENT_STATUSES = [
  { value: 'Paid', label: 'Paid Full', color: '#15803d', bg: '#dcfce7' },
  { value: 'Partial', label: 'Partial', color: '#1d4ed8', bg: '#dbeafe' },
  { value: 'Pending', label: 'Pending', color: '#b45309', bg: '#fef3c7' },
];

export default function RecordPurchase() {
  const navigate = useNavigate();
  const { id: editPurchaseId } = useParams();
  const isEdit = Boolean(editPurchaseId);

  const [products, setProducts] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const [items, setItems] = useState([]);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => toLocalDateTimeInput());
  const [shippingCost, setShippingCost] = useState(0);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [cashBox, setCashBox] = useState('owner');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [amountPaid, setAmountPaid] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(isEdit);
  const [editingPurchase, setEditingPurchase] = useState(null);
  const [oldQtyMap, setOldQtyMap] = useState({});

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickProd, setQuickProd] = useState({
    name: '',
    category: 'General Hardware',
    unit: 'pcs',
    size: '',
    location: '',
    purchasePrice: '',
    sellingPrice: '',
  });

  const [savedPurchase, setSavedPurchase] = useState(null);
  const [printOpen, setPrintOpen] = useState(false);

  const loadData = async () => {
    if (isEdit) setLoadingRecord(true);
    try {
      const [prodRes, purRes] = await Promise.all([
        axios.get('/api/products', { params: { limit: 500 } }),
        isEdit ? axios.get(`/api/purchases/${editPurchaseId}`) : Promise.resolve(null),
      ]);

      const prodList = prodRes.data.products || [];
      setProducts(prodList);
      const prodById = new Map(prodList.map((p) => [String(p._id), p]));

      if (purRes?.data) {
        const p = purRes.data;
        setEditingPurchase(p);

        const prevMap = {};
        for (const it of p.items || []) {
          const pid = it.product?._id || it.product;
          if (pid) {
            const key = String(pid);
            prevMap[key] = (prevMap[key] || 0) + Number(it.quantity || 0);
          }
        }
        setOldQtyMap(prevMap);

        setItems(
          (p.items || []).map((it) => {
            const pid = it.product?._id || it.product || null;
            const liveProd = pid ? prodById.get(String(pid)) : null;
            const prevQty = pid ? Number(prevMap[String(pid)] || 0) : 0;
            const baseStock = Number(((liveProd?.totalStock || 0) - prevQty).toFixed(4));
            const itemUnit = it.unit || liveProd?.unit || 'pcs';

            return {
              productId: pid,
              productName: it.productName || liveProd?.name || '',
              productSku: it.productSku || liveProd?.sku || '',
              unit: itemUnit,
              currentStock: baseStock,
              purchasePrice: it.purchasePrice ?? 0,
              sellingPrice:
                it.sellingPrice !== undefined && it.sellingPrice !== null ? String(it.sellingPrice) : '',
              quantity: Number(it.quantity || 1),
              showBlockCalc: itemUnit === 'cbm',
              dimensionNote: it.dimensionNote || '',
              ...createInitialBlockState({
                name: it.productName || liveProd?.name || '',
                size: it.dimensionNote || liveProd?.size || '',
                unit: itemUnit,
                dimensionNote: it.dimensionNote || '',
              }, it.purchasePrice),
            };
          })
        );

        setSupplierName(p.supplierName === 'Walk-in Supplier' ? '' : (p.supplierName || ''));
        setSupplierPhone(p.supplierPhone || '');
        setSupplierInvoiceNo(p.supplierInvoiceNo || '');
        setPurchaseDate(toLocalDateTimeInput(p.purchaseDate || p.createdAt));
        setShippingCost(Number(p.shippingCost || 0));
        setPaymentMode(p.paymentMode || 'Cash');
        setCashBox(p.cashBox === 'manager' ? 'manager' : 'owner');
        setPaymentStatus(p.paymentStatus || 'Paid');
        setAmountPaid(p.amountPaid !== undefined && p.paymentStatus === 'Partial' ? String(p.amountPaid) : '');
        setNote(p.note || '');
        setSavedPurchase(null);
      } else {
        setEditingPurchase(null);
        setOldQtyMap({});
      }
    } catch (err) {
      if (isEdit) {
        toast.error(err.response?.data?.message || 'Failed to load purchase for editing.');
        navigate('/admin/purchases');
      }
    } finally {
      setLoadingRecord(false);
    }
  };

  useEffect(() => {
    if (!isEdit) {
      setEditingPurchase(null);
      setOldQtyMap({});
      setSavedPurchase(null);
      setPurchaseDate(toLocalDateTimeInput());
    }
    loadData();
  }, [editPurchaseId]);

  const handleSearch = (q) => {
    setSearchQ(q);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    const lower = q.toLowerCase();
    const results = products.filter(
      (p) =>
        !p.isIndigenous &&
        (p.name?.toLowerCase().includes(lower) ||
          p.sku?.toLowerCase().includes(lower) ||
          p.size?.toLowerCase().includes(lower) ||
          p.location?.toLowerCase().includes(lower))
    );
    setSearchResults(results.slice(0, 10));
  };

  const addItem = (product) => {
    const baseStock = Number((Number(product.totalStock || 0) - Number(oldQtyMap[String(product._id)] || 0)).toFixed(4));
    const itemUnit = product.unit || 'pcs';
    const isBlockProduct = itemUnit === 'cbm' || /\b(block|aac)\b/i.test(product.name || '');
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product._id ? { ...i, quantity: Number((Number(i.quantity || 0) + 1).toFixed(4)) } : i
        );
      }
      return [
        ...prev,
        {
          productId: product._id,
          productName: product.name,
          productSku: product.sku,
          unit: itemUnit,
          currentStock: baseStock,
          purchasePrice: product.purchasePrice || 0,
          sellingPrice: product.sellingPrice || '',
          quantity: 1,
          showBlockCalc: isBlockProduct,
          dimensionNote: '',
          ...createInitialBlockState(product, product.purchasePrice),
        },
      ];
    });
    setSearchQ('');
    setSearchResults([]);
  };

  const handleQuickCreateProduct = async (e) => {
    e.preventDefault();
    if (!quickProd.name.trim()) return toast.error('Product name is required.');
    try {
      const res = await axios.post('/api/products', {
        name: quickProd.name.trim(),
        category: quickProd.category,
        unit: quickProd.unit,
        size: quickProd.size,
        location: quickProd.location,
        purchasePrice: Number(quickProd.purchasePrice || 0),
        sellingPrice: Number(quickProd.sellingPrice || 0),
        totalStock: 0,
      });
      const created = res.data.product;
      setProducts((prev) => [created, ...prev]);
      addItem(created);
      setQuickAddOpen(false);
      setQuickProd({ name: '', category: 'General Hardware', unit: 'pcs', size: '', location: '', purchasePrice: '', sellingPrice: '' });
      toast.success(`"${created.name}" created & added to purchase!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create product.');
    }
  };

  const updateItem = (idx, key, val) =>
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, [key]: val };
        if (key === 'purchasePrice') {
          if (String(next.unit || '').toLowerCase() === 'cbm') {
            next.blockCbmRate = val === '' ? '' : String(val);
          } else if (next.showBlockCalc && Number(next.blockPcsPerCbm || 0) > 0) {
            next.blockCbmRate =
              val === '' ? '' : String(Number((Number(val) * Number(next.blockPcsPerCbm)).toFixed(2)));
          }
        } else if (key === 'quantity') {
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
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));

  const removeItem = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));

  const subtotal = items.reduce(
    (s, item) => s + Number(item.purchasePrice || 0) * Number(item.quantity || 0),
    0
  );
  const totalQty = items.reduce((s, item) => s + Number(item.quantity || 0), 0);
  const freightAmt = Math.max(0, Number(shippingCost || 0));
  const totalAmount = Math.max(0, subtotal + freightAmt);
  const paidNow =
    paymentStatus === 'Pending'
      ? 0
      : paymentStatus === 'Partial'
      ? Math.max(0, Number(amountPaid || 0))
      : totalAmount;
  const dueToSupplier = paymentStatus === 'Paid' ? 0 : Math.max(0, Number((totalAmount - paidNow).toFixed(2)));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (items.length === 0) return toast.error('Add at least one item to purchase.');
    setLoading(true);
    try {
      const payload = {
        supplierName,
        supplierPhone,
        supplierInvoiceNo,
        purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : undefined,
        items: items.map((i) => ({
          productId: i.productId,
          productName: i.productName,
          dimensionNote: i.dimensionNote || '',
          quantity: Number(i.quantity),
          purchasePrice: Number(i.purchasePrice || 0),
          sellingPrice: i.sellingPrice !== '' ? Number(i.sellingPrice) : undefined,
        })),
        shippingCost: freightAmt,
        paymentMode,
        cashBox: paymentMode === 'Cash' ? cashBox : 'owner',
        paymentStatus,
        amountPaid: paidNow,
        note,
      };

      if (isEdit) {
        const res = await axios.put(`/api/purchases/${editPurchaseId}`, payload);
        toast.success(res.data?.message || 'Purchase updated & stock synced!');
        setSavedPurchase(res.data.purchase);
      } else {
        const res = await axios.post('/api/purchases', payload);
        toast.success('Purchase recorded & stock added to Inventory!');
        setSavedPurchase(res.data.purchase);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${isEdit ? 'update' : 'record'} purchase.`);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setItems([]);
    setSupplierName('');
    setSupplierPhone('');
    setSupplierInvoiceNo('');
    setPurchaseDate(toLocalDateTimeInput());
    setShippingCost(0);
    setPaymentMode('Cash');
    setCashBox('owner');
    setPaymentStatus('Paid');
    setAmountPaid('');
    setNote('');
    setSavedPurchase(null);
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
            : 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
          borderLeft: isEdit ? '5px solid #ca8a04' : '5px solid #2563eb',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: isEdit ? '#a16207' : '#1d4ed8', background: isEdit ? '#fef08a' : '#dbeafe', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <Truck size={12} /> {isEdit ? `Edit Mode · ${editingPurchase?.purchaseNumber || ''}` : 'Stock Receiving · Stock In'}
          </div>
          <h1 className="font-display" style={{ fontSize: '1.55rem', fontWeight: 800, margin: 0, color: 'var(--color-dark)' }}>
            {isEdit ? `Edit Purchase · ${editingPurchase?.purchaseNumber || ''}` : 'Record Purchase'}
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {isEdit
              ? 'Update supplier details, items, quantities, cost/selling rates & payments — inventory stock syncs automatically.'
              : 'Log wholesaler bills, restock inventory quantities, and update purchase & selling rates.'}
          </p>
        </div>

        {!savedPurchase && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isEdit && (
              <button
                type="button"
                onClick={() => navigate('/admin/purchases')}
                className="btn-ghost"
                style={{ gap: 6, fontSize: '0.82rem' }}
              >
                <ArrowLeft size={15} /> Back to Purchases
              </button>
            )}
            {items.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', borderRadius: 10, background: '#ffffff', border: '1px solid var(--color-border)', fontSize: '0.8rem' }}>
                <span><b>{items.length}</b> item{items.length > 1 ? 's' : ''}</span>
                <span style={{ color: 'var(--color-border)' }}>|</span>
                <span>Qty: <b>{Number(totalQty.toFixed(2))}</b></span>
                <span style={{ color: 'var(--color-border)' }}>|</span>
                <span style={{ fontWeight: 800, color: '#2563eb' }}>{fmt(totalAmount)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="btn-outline"
              style={{ gap: 6, padding: '9px 15px', fontSize: '0.82rem', background: '#eff6ff', borderColor: '#3b82f655', color: '#1d4ed8' }}
            >
              <PackagePlus size={15} /> Quick New Product
            </button>
          </div>
        )}
      </div>

      {/* Post-save completion banner */}
      {savedPurchase ? (
        <motion.div
          className="glass-card"
          style={{ maxWidth: 620, margin: '28px auto', padding: 34, textAlign: 'center', border: '1px solid rgba(37,99,235,0.28)' }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div style={{ width: 64, height: 64, borderRadius: 18, background: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <CheckCircle2 size={36} />
          </div>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#2563eb' }}>
            {isEdit ? 'Purchase Updated & Stock Synced' : 'Stock Added to Inventory'}
          </div>
          <h2 className="font-display" style={{ fontSize: '1.5rem', fontWeight: 800, margin: '4px 0 6px' }}>
            {savedPurchase.purchaseNumber}
          </h2>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.9rem', marginBottom: 22 }}>
            {savedPurchase.items?.length} item(s) received from <strong>{savedPurchase.supplierName || 'Walk-in Supplier'}</strong> · Total Cost:{' '}
            <strong style={{ color: '#2563eb', fontSize: '1.05rem' }}>{fmt(savedPurchase.totalAmount)}</strong>
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setPrintOpen(true)} className="btn-primary" style={{ gap: 8 }}>
              <Printer size={16} /> Print Purchase Voucher
            </button>
            {isEdit ? (
              <button
                type="button"
                onClick={() => {
                  setSavedPurchase(null);
                  loadData();
                }}
                className="btn-outline"
                style={{ gap: 6 }}
              >
                <RotateCcw size={15} /> Keep Editing
              </button>
            ) : (
              <button type="button" onClick={resetForm} className="btn-outline" style={{ gap: 6 }}>
                <RotateCcw size={15} /> Another Purchase
              </button>
            )}
            <button type="button" onClick={() => navigate('/admin/purchases')} className="btn-ghost">
              Purchase List <ArrowRight size={14} />
            </button>
          </div>
        </motion.div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Search + Purchase Items */}
            <div className="lg:col-span-8 space-y-4">
              {/* Spotlight Search Card */}
              <div className="glass-card" style={{ padding: 18, position: 'relative', zIndex: 30 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-dark-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    1. Add Stock / Catalog Items
                  </span>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-ash)' }}>
                    Includes 0-stock items for restocking
                  </span>
                </div>

                <div style={{ position: 'relative' }}>
                  <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#2563eb' }} />
                  <input
                    className="input-field"
                    style={{
                      paddingLeft: 42,
                      paddingRight: searchQ ? 38 : 14,
                      paddingTop: 12,
                      paddingBottom: 12,
                      fontSize: '0.95rem',
                      background: 'var(--color-surface)',
                      border: '1.5px solid var(--color-border)',
                    }}
                    placeholder="Search any product in catalog (name, SKU, size, location)..."
                    value={searchQ}
                    onChange={(e) => handleSearch(e.target.value)}
                  />
                  {searchQ && (
                    <button
                      type="button"
                      onClick={() => { setSearchQ(''); setSearchResults([]); }}
                      style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ash)', padding: 4 }}
                    >
                      <X size={16} />
                    </button>
                  )}

                  {searchQ.trim() && (
                    <div
                      className="glass-card"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 6px)',
                        left: 0,
                        right: 0,
                        zIndex: 60,
                        padding: 8,
                        maxHeight: 360,
                        overflowY: 'auto',
                        boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.16)',
                      }}
                    >
                      {searchResults.map((p) => (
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
                          onMouseOver={(e) => (e.currentTarget.style.background = '#eff6ff')}
                          onMouseOut={(e) => (e.currentTarget.style.background = 'none')}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-dark)' }}>
                                {p.name}
                              </span>
                              {p.size && p.size.trim() !== '1' && (
                                <span className="badge badge-gray" style={{ fontSize: '0.65rem' }}>{p.size}</span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                              <span>{p.category}</span>
                              <span style={{ color: p.totalStock === 0 ? '#dc2626' : '#2563eb', fontWeight: 600 }}>
                                · Current Stock: {p.totalStock} {p.unit}
                              </span>
                              {p.location && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--color-dark-muted)' }}>
                                  <MapPin size={10} /> {p.location}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontWeight: 800, color: '#2563eb', fontSize: '0.9rem' }}>
                              Cost: {fmt(p.purchasePrice)}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                              Sell: {fmt(p.sellingPrice)}
                            </div>
                          </div>
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          setQuickProd((q) => ({ ...q, name: searchQ.trim() }));
                          setQuickAddOpen(true);
                          setSearchResults([]);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                          padding: '10px 12px',
                          marginTop: searchResults.length > 0 ? 6 : 0,
                          border: '1px dashed #3b82f688',
                          background: '#eff6ff',
                          cursor: 'pointer',
                          borderRadius: 8,
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <PackagePlus size={15} color="#2563eb" />
                          <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e40af' }}>
                            Create New Product "{searchQ}" &amp; Add to Purchase
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2563eb' }}>+ Create</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Empty state OR Purchased Items */}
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
                  <div style={{ width: 52, height: 52, borderRadius: 14, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <Truck size={24} />
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-dark)', marginBottom: 4 }}>
                    No purchase items added yet
                  </div>
                  <p style={{ fontSize: '0.84rem', color: 'var(--color-ash)', marginBottom: 16 }}>
                    Search existing catalog items above or create a brand-new product on the spot.
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuickAddOpen(true)}
                    className="btn-outline"
                    style={{ fontSize: '0.82rem', padding: '8px 16px', color: '#1d4ed8', borderColor: '#93c5fd' }}
                  >
                    <Plus size={14} /> Quick New Product
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const lineCost = Number(item.purchasePrice || 0) * Number(item.quantity || 0);
                    const newStock = Number((Number(item.currentStock || 0) + Number(item.quantity || 0)).toFixed(4));

                    return (
                      <motion.div
                        key={`${item.productId}-${idx}`}
                        className="glass-card"
                        style={{
                          padding: '16px 18px',
                          borderLeft: '4px solid #2563eb',
                        }}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                            <span
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 7,
                                background: '#dbeafe',
                                color: '#1d4ed8',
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
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--color-dark)' }}>
                                {item.productName}
                              </div>
                              <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                                {item.productSku && <span>{item.productSku}</span>}
                                <span>
                                  Stock: <b>{item.currentStock}</b> → <b style={{ color: '#16a34a' }}>{newStock} {item.unit}</b>
                                </span>
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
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
                              title="Convert Blocks between CBM & Pieces"
                            >
                              <Blocks size={12} /> CBM ↔ Pcs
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
                          </div>
                        </div>

                        {item.showBlockCalc && (
                          <BlockCbmConverter
                            item={item}
                            rate={item.purchasePrice}
                            mode="purchase"
                            onApply={(patch) => applyBlockConversion(idx, patch)}
                          />
                        )}

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, alignItems: 'end' }}>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.74rem' }}>Qty Bought ({item.unit})</label>
                            <input
                              className="input-field"
                              type="number"
                              min="0.0001"
                              step="any"
                              value={item.quantity}
                              onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                              required
                              style={{ fontWeight: 700 }}
                            />
                          </div>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.74rem' }}>Purchase Price / {item.unit} (₹)</label>
                            <input
                              className="input-field"
                              type="number"
                              min="0"
                              step="any"
                              value={item.purchasePrice}
                              onChange={(e) => updateItem(idx, 'purchasePrice', e.target.value)}
                              required
                              style={{ fontWeight: 700 }}
                            />
                          </div>
                          <div>
                            <label className="input-label" style={{ fontSize: '0.74rem' }}>New Selling Rate (Optional)</label>
                            <input
                              className="input-field"
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder="Keep existing"
                              value={item.sellingPrice}
                              onChange={(e) => updateItem(idx, 'sellingPrice', e.target.value)}
                            />
                          </div>
                          <div
                            style={{
                              padding: '9px 12px',
                              borderRadius: 8,
                              background: '#eff6ff',
                              border: '1px solid #bfdbfe',
                              textAlign: 'right',
                            }}
                          >
                            <div style={{ fontSize: '0.66rem', color: '#1d4ed8', fontWeight: 700, textTransform: 'uppercase' }}>
                              Line Cost
                            </div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e40af' }}>
                              {fmt(lineCost)}
                            </div>
                          </div>
                        </div>
                        {item.dimensionNote && (
                          <div style={{ marginTop: 8, fontSize: '0.72rem', fontWeight: 600, color: '#047857' }}>
                            Block Spec: {item.dimensionNote}
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Sticky Supplier + Payment + Total Dock */}
            <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-5">
              {/* Supplier Card */}
              <div className="glass-card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Building2 size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Supplier &amp; Invoice</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem' }}>Supplier / Wholesaler Name</label>
                    <input
                      className="input-field"
                      placeholder="e.g. Bengal Hardware Distributors"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.74rem' }}>Phone</label>
                      <div style={{ position: 'relative' }}>
                        <Phone size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
                        <input
                          className="input-field"
                          style={{ paddingLeft: 30 }}
                          placeholder="+91 XXXXX"
                          value={supplierPhone}
                          onChange={(e) => setSupplierPhone(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="input-label" style={{ fontSize: '0.74rem' }}>Challan / Bill #</label>
                      <div style={{ position: 'relative' }}>
                        <FileText size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
                        <input
                          className="input-field"
                          style={{ paddingLeft: 30 }}
                          placeholder="INV-4492"
                          value={supplierInvoiceNo}
                          onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="input-label" style={{ fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={11} /> Purchase Date &amp; Time
                    </label>
                    <input
                      className="input-field"
                      type="datetime-local"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Payment & Freight Card */}
              <div className="glass-card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#f1f5f9', color: 'var(--color-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CreditCard size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Payment &amp; Freight</span>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Payment Mode</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {PAYMENT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMode(m)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: paymentMode === m ? '1.5px solid #1d4ed8' : '1px solid var(--color-border)',
                          background: paymentMode === m ? '#1d4ed8' : 'var(--color-surface)',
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
                      label="Pay Cash From (Drawer)"
                    />
                  </div>
                )}

                <div style={{ marginBottom: 12 }}>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Payment Status</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {PAYMENT_STATUSES.map((st) => {
                      const active = paymentStatus === st.value;
                      return (
                        <button
                          key={st.value}
                          type="button"
                          onClick={() => setPaymentStatus(st.value)}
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

                <div style={{ display: 'grid', gridTemplateColumns: paymentStatus === 'Partial' ? '1fr 1fr' : '1fr', gap: 10, marginBottom: 12 }}>
                  {paymentStatus === 'Partial' && (
                    <div>
                      <label className="input-label" style={{ fontSize: '0.73rem' }}>Paid Now (₹)</label>
                      <input
                        className="input-field"
                        type="number"
                        min="0"
                        max={totalAmount}
                        step="0.01"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                      />
                    </div>
                  )}
                  <div>
                    <label className="input-label" style={{ fontSize: '0.73rem' }}>Freight / Transport (₹)</label>
                    <input
                      className="input-field"
                      type="number"
                      min="0"
                      step="0.01"
                      value={shippingCost}
                      onChange={(e) => setShippingCost(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="input-label" style={{ fontSize: '0.73rem' }}>Note (Optional)</label>
                  <input
                    className="input-field"
                    placeholder="Vehicle no., unloading note..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>

              {/* High-Contrast Purchase Summary Dock */}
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
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#60a5fa' }}>
                    <Receipt size={14} /> Purchase Summary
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
                  {freightAmt > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#93c5fd' }}>
                      <span>Freight / Transport</span>
                      <span>+{fmt(freightAmt)}</span>
                    </div>
                  )}
                  {paymentStatus !== 'Paid' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#93c5fd' }}>
                      <span>Paid Now</span>
                      <span>{fmt(paidNow)}</span>
                    </div>
                  )}
                  {dueToSupplier > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fcd34d', fontWeight: 700, paddingTop: 4, borderTop: '1px dashed #334155' }}>
                      <span>Balance Due to Supplier</span>
                      <span>{fmt(dueToSupplier)}</span>
                    </div>
                  )}
                </div>

                <div style={{ padding: '12px 0', borderTop: '1px solid #334155', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#e2e8f0' }}>TOTAL COST</span>
                  <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#60a5fa', letterSpacing: '-0.02em' }}>
                    {fmt(totalAmount)}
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
                    background: loading || items.length === 0 ? '#334155' : '#3b82f6',
                    color: loading || items.length === 0 ? '#94a3b8' : '#ffffff',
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
                  <Truck size={17} />
                  <span>
                    {loading
                      ? (isEdit ? 'Updating Purchase...' : 'Saving Purchase...')
                      : `${isEdit ? 'Update Purchase' : 'Save Purchase'} · ${fmt(totalAmount)}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Quick New Product Modal */}
      {quickAddOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 460, padding: 26 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Quick Create Product</h2>
              <button onClick={() => setQuickAddOpen(false)} className="btn-ghost" style={{ padding: 6 }}><X size={16} /></button>
            </div>
            <form onSubmit={handleQuickCreateProduct}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ gridColumn: '1/-1' }}>
                  <label className="input-label">Product Name *</label>
                  <input className="input-field" placeholder="e.g. Asian Paints Primer 4L" value={quickProd.name} onChange={(e) => setQuickProd({ ...quickProd, name: e.target.value })} required />
                </div>
                <div>
                  <label className="input-label">Category</label>
                  <select className="input-field" value={quickProd.category} onChange={(e) => setQuickProd({ ...quickProd, category: e.target.value })}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="input-label">Unit *</label>
                  <select className="input-field" value={quickProd.unit} onChange={(e) => setQuickProd({ ...quickProd, unit: e.target.value })}>
                    {PRODUCT_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="input-label">Purchase Price (₹)</label>
                  <input className="input-field" type="number" min="0" step="0.01" placeholder="0" value={quickProd.purchasePrice} onChange={(e) => setQuickProd({ ...quickProd, purchasePrice: e.target.value })} />
                </div>
                <div>
                  <label className="input-label">Selling Price (₹)</label>
                  <input className="input-field" type="number" min="0" step="0.01" placeholder="0" value={quickProd.sellingPrice} onChange={(e) => setQuickProd({ ...quickProd, sellingPrice: e.target.value })} />
                </div>
                <div style={{ gridColumn: '1/-1' }}>
                  <label className="input-label">Location (Optional)</label>
                  <input className="input-field" placeholder="e.g., Rack A-2, Godown, Shelf 3" value={quickProd.location} onChange={(e) => setQuickProd({ ...quickProd, location: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <button type="submit" className="btn-primary" style={{ flex: 1 }}>Create & Add to Purchase</button>
                <button type="button" className="btn-ghost" onClick={() => setQuickAddOpen(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Purchase Voucher Modal */}
      <ThermalPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        type="purchase"
        data={savedPurchase}
      />
    </div>
  );
}
