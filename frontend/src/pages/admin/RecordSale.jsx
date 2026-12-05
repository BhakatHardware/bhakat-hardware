import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Search, Plus, Trash2, ShoppingCart, Printer, CheckCircle2, AlertCircle, Ruler } from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';
import { PRODUCT_UNITS, GST_SLABS, calcInclusiveGst } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function RecordSale() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const [items, setItems] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [amountPaid, setAmountPaid] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);
  const [printOpen, setPrintOpen] = useState(false);

  const loadProducts = () => {
    axios.get('/api/products', { params: { limit: 300 } }).then((r) => setProducts(r.data.products || []));
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleSearch = (q) => {
    setSearchQ(q);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    const lower = q.toLowerCase();
    const results = products.filter(
      (p) =>
        (p.name?.toLowerCase().includes(lower) || p.sku?.toLowerCase().includes(lower) || p.size?.toLowerCase().includes(lower)) &&
        (p.isIndigenous || p.totalStock > 0)
    );
    setSearchResults(results.slice(0, 8));
  };

  const addItem = (product) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product._id
            ? {
                ...i,
                quantity: i.maxStock !== null ? Math.min(Number(i.quantity) + 1, i.maxStock) : Number(i.quantity) + 1,
              }
            : i
        );
      }
      const itemUnit = product.unit || (product.isIndigenous ? 'kg' : 'pcs');
      const autoCalc = itemUnit === 'sqft' || itemUnit === 'cft';
      const widthMatch = String(product.size || '').match(/(\d+(?:\.\d+)?)\s*ft/i);
      const prefillW = itemUnit === 'sqft' && widthMatch ? widthMatch[1] : '';

      return [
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
          quantity: 1,
          maxStock: product.isIndigenous ? null : product.totalStock,
          isIndigenous: Boolean(product.isIndigenous),
          isUnlisted: false,
          showCalc: autoCalc,
          dimL: '',
          dimW: prefillW,
          dimH: '',
          dimPcs: '1',
          dimensionNote: '',
        },
      ];
    });
    setSearchQ('');
    setSearchResults([]);
  };

  const addUnlistedItem = (initialName = '') => {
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
        quantity: 1,
        maxStock: null,
        isUnlisted: true,
        showCalc: false,
        dimL: '',
        dimW: '',
        dimH: '',
        dimPcs: '1',
        dimensionNote: '',
      },
    ]);
    setSearchQ('');
    setSearchResults([]);
  };

  const updateItem = (idx, key, val) =>
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item)));

  // Recalculate quantity & dimension note whenever L / W / H / Pcs changes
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
          next.quantity = next.maxStock ? Math.min(computedQty, next.maxStock) : computedQty;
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
  const totalAmount = subtotal;
  const gstSummary = items.reduce(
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
  const totalCgst = Number((gstSummary.gst / 2).toFixed(2));
  const totalSgst = Number((gstSummary.gst - totalCgst).toFixed(2));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (items.length === 0) return toast.error('Add at least one item.');
    for (const item of items) {
      if (item.isUnlisted && !String(item.productName || '').trim()) {
        return toast.error('Please enter a name for the unlisted item.');
      }
      if (!item.quantity || Number(item.quantity) <= 0) {
        return toast.error(`Valid quantity required for ${item.productName || 'item'}.`);
      }
    }

    setLoading(true);
    try {
      const res = await axios.post('/api/sales', {
        customerName,
        customerPhone,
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
        paymentMode,
        paymentStatus,
        amountPaid: paymentStatus === 'Paid' ? totalAmount : paymentStatus === 'Pending' ? 0 : Number(amountPaid || 0),
        note,
      });
      toast.success('Sale recorded successfully!');
      setCompletedSale(res.data.sale);
      setPrintOpen(true);
      loadProducts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record sale.');
    } finally {
      setLoading(false);
    }
  };

  const resetSaleForm = () => {
    setItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMode('Cash');
    setPaymentStatus('Paid');
    setAmountPaid('');
    setNote('');
    setCompletedSale(null);
    setPrintOpen(false);
    loadProducts();
  };

  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#16a34a', background: '#f0fdf4', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
          <ShoppingCart size={13} /> Stock Out • Customer Sale
        </div>
        <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800 }}>Record Sale</h1>
        <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>
          Add inventory or unlisted items, adjust prices, and print 80mm thermal receipt directly via USB.
        </p>
      </div>

      {completedSale ? (
        <motion.div
          className="glass-card"
          style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(34,197,94,0.3)' }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <CheckCircle2 size={48} color="#16a34a" style={{ margin: '0 auto 12px' }} />
          <h2 className="font-display" style={{ fontSize: '1.35rem', fontWeight: 800, marginBottom: 6 }}>
            Sale Complete! ({completedSale.invoiceNumber})
          </h2>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.9rem', marginBottom: 22 }}>
            Customer: <strong>{completedSale.customerName}</strong> · Total: <strong style={{ color: 'var(--color-lime-dark)' }}>{fmt(completedSale.totalAmount)}</strong>
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setPrintOpen(true)} className="btn-primary" style={{ gap: 8 }}>
              <Printer size={16} /> Print Bill (USB)
            </button>
            <button type="button" onClick={resetSaleForm} className="btn-outline">
              + New Sale
            </button>
            <button type="button" onClick={() => navigate('/admin/sales/history')} className="btn-ghost">
              Go to Sales History
            </button>
          </div>
        </motion.div>
      ) : (
        <form onSubmit={handleSubmit}>
          {/* Customer Info */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 16, fontSize: '0.9rem' }}>Customer (Optional)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <div>
                <label className="input-label">Customer Name</label>
                <input className="input-field" placeholder="Walk-in Customer" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
              </div>
              <div>
                <label className="input-label">Phone</label>
                <input className="input-field" placeholder="+91 XXXXX XXXXX" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
              </div>
            </div>
          </div>

          {/* Items */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            {/* Search & Unlisted Item Bar */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 280px' }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
                <input
                  className="input-field"
                  style={{ paddingLeft: 38 }}
                  placeholder="Type to search inventory products..."
                  value={searchQ}
                  onChange={(e) => handleSearch(e.target.value)}
                />

                {searchQ.trim() && (
                  <div className="glass-card" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50, marginTop: 4, padding: 6, maxHeight: 320, overflowY: 'auto' }}>
                    {searchResults.map((p) => (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => addItem(p)}
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', padding: '10px 12px', border: 'none', background: 'none', cursor: 'pointer', borderRadius: 6, textAlign: 'left', transition: 'background 0.2s' }}
                        onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(101,163,13,0.08)')}
                        onMouseOut={(e) => (e.currentTarget.style.background = 'none')}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--color-dark)' }}>
                            {p.name} {p.size ? `(${p.size})` : ''}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                            {p.category} ·{' '}
                            {p.isIndigenous ? (
                              <span style={{ color: '#6d28d9', fontWeight: 700 }}>Indigenous ({p.unit || 'kg'}) · No stock limit</span>
                            ) : (
                              <span style={{ color: 'var(--color-lime-dark)', fontWeight: 600 }}>{p.totalStock} {p.unit} in stock</span>
                            )}
                          </div>
                        </div>
                        <div style={{ fontWeight: 700, color: 'var(--color-lime-dark)', fontSize: '0.875rem' }}>{fmt(p.sellingPrice)}</div>
                      </button>
                    ))}

                    {/* Always offer selling as Unlisted Item if not in inventory */}
                    <button
                      type="button"
                      onClick={() => addUnlistedItem(searchQ)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        padding: '10px 12px',
                        marginTop: searchResults.length > 0 ? 4 : 0,
                        border: '1px dashed rgba(245, 158, 11, 0.5)',
                        background: 'rgba(245, 158, 11, 0.06)',
                        cursor: 'pointer',
                        borderRadius: 8,
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={15} color="#d97706" />
                        <span style={{ fontSize: '0.825rem', fontWeight: 600, color: '#92400e' }}>
                          Sell "{searchQ}" (Not in Inventory)
                        </span>
                      </div>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#d97706' }}>+ Add Custom</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => addUnlistedItem('')}
                className="btn-outline"
                style={{ gap: 6, fontSize: '0.82rem', padding: '10px 14px' }}
                title="Sell an item that is not yet added to Inventory"
              >
                <Plus size={15} /> Unlisted Item
              </button>
            </div>

            {/* Item List */}
            {items.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--color-ash)' }}>
                <ShoppingCart size={36} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                <p style={{ fontSize: '0.875rem' }}>No items added yet. Search inventory or add an unlisted item.</p>
              </div>
            )}

            {items.map((item, idx) => {
              const priceChanged =
                !item.isUnlisted &&
                item.originalSellingPrice !== null &&
                Number(item.sellingPrice || 0) !== Number(item.originalSellingPrice);

              return (
                <motion.div
                  key={`${item.productId || 'unlisted'}-${idx}`}
                  className="glass-card-light"
                  style={{
                    padding: '16px 20px',
                    marginBottom: 12,
                    border: item.isUnlisted ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(0,0,0,0.05)',
                    background: item.isUnlisted ? 'rgba(245, 158, 11, 0.03)' : undefined,
                  }}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      {item.isUnlisted ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="badge badge-gold" style={{ fontSize: '0.68rem', gap: 4 }}>
                            <AlertCircle size={11} /> Not in Inventory
                          </span>
                          <span style={{ fontSize: '0.72rem', color: '#b45309' }}>
                            Alert will remind you on Home Dashboard to record this item
                          </span>
                        </div>
                      ) : (
                        <>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span>{item.productName}</span>
                            {item.isIndigenous && (
                              <span className="badge" style={{ fontSize: '0.65rem', background: '#ede9fe', color: '#6d28d9' }}>
                                Indigenous
                              </span>
                            )}
                            {item.gstIncluded && Number(item.gstRate) > 0 && (
                              <span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>
                                Incl. {item.gstRate}% GST
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                            {item.isIndigenous ? `Made in Shop (${item.unit})` : `Stock: ${item.maxStock} ${item.unit}`}{' '}
                            {item.productSku ? `· ${item.productSku}` : ''} · Saved Rate: {fmt(item.originalSellingPrice)}/{item.unit}
                          </div>
                        </>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => updateItem(idx, 'showCalc', !item.showCalc)}
                        className={item.showCalc ? 'btn-primary' : 'btn-outline'}
                        style={{ padding: '4px 9px', fontSize: '0.7rem', gap: 4, borderRadius: 6 }}
                        title="Calculate by Length × Width / Size"
                      >
                        <Ruler size={12} /> {item.unit === 'cft' ? 'L×W×H' : 'L×W Calc'}
                      </button>
                      <button type="button" onClick={() => removeItem(idx)} className="btn-ghost" style={{ padding: 4, color: '#f87171' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {item.isUnlisted && (
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
                      <div>
                        <label className="input-label">Item Name *</label>
                        <input
                          className="input-field"
                          placeholder="Enter item name..."
                          value={item.productName}
                          onChange={(e) => updateItem(idx, 'productName', e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="input-label">Unit</label>
                        <select
                          className="input-field"
                          value={item.unit}
                          onChange={(e) => {
                            const newUnit = e.target.value;
                            updateItem(idx, 'unit', newUnit);
                            if (newUnit === 'sqft' || newUnit === 'cft') {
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

                  {/* Dimension / Area / Volume Calculator (e.g. 4ft x 3ft Net or Sand CFT) */}
                  {item.showCalc && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '12px 14px',
                        borderRadius: 10,
                        background: 'rgba(37, 99, 235, 0.05)',
                        border: '1px solid rgba(37, 99, 235, 0.2)',
                      }}
                    >
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1d4ed8', marginBottom: 8, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                        <span>
                          {item.unit === 'sqft'
                            ? 'Area Calculator (Length × Width = Sq.Ft)'
                            : item.unit === 'cft'
                            ? 'Volume Calculator (L × W × H = CFT)'
                            : `Size Calculator (Length / Size × Pieces = Total ${item.unit})`}
                        </span>
                        {item.dimensionNote && (
                          <span style={{ color: '#16a34a' }}>
                            {item.dimensionNote} = {item.quantity} {item.unit}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
                        <div>
                          <label className="input-label" style={{ fontSize: '0.72rem' }}>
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
                            <label className="input-label" style={{ fontSize: '0.72rem' }}>Width (ft)</label>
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
                            <label className="input-label" style={{ fontSize: '0.72rem' }}>Height (ft)</label>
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
                          <label className="input-label" style={{ fontSize: '0.72rem' }}>Pieces / Nos</label>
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

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label className="input-label">Qty ({item.unit})</label>
                      <input
                        className="input-field"
                        type="number"
                        min="0.01"
                        step="any"
                        max={item.maxStock ?? undefined}
                        value={item.quantity}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          updateItem(idx, 'quantity', item.maxStock ? Math.min(val, item.maxStock) : val);
                        }}
                      />
                    </div>
                    <div>
                      <label className="input-label">Price / {item.unit} (₹)</label>
                      <input
                        className="input-field"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={item.sellingPrice}
                        onChange={(e) => updateItem(idx, 'sellingPrice', e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  {/* Option to change price permanently if modified on an inventory item */}
                  {priceChanged && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'rgba(101, 163, 13, 0.08)',
                        border: '1px solid rgba(101, 163, 13, 0.25)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-dark)' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(item.updatePricePermanently)}
                          onChange={(e) => updateItem(idx, 'updatePricePermanently', e.target.checked)}
                        />
                        <span>
                          Change price permanently in Inventory ({fmt(item.originalSellingPrice)} → {fmt(item.sellingPrice)})
                        </span>
                      </label>
                      <span style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                        {item.updatePricePermanently ? 'Will update product price' : 'Only for this bill'}
                      </span>
                    </div>
                  )}

                  <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.76rem', fontWeight: 600, color: item.gstIncluded ? '#1d4ed8' : 'var(--color-ash)' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(item.gstIncluded)}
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
                            onChange={(e) => updateItem(idx, 'gstRate', Number(e.target.value))}
                            style={{ width: 'auto', padding: '2px 8px', fontSize: '0.74rem', fontWeight: 700, color: '#1d4ed8' }}
                          >
                            {GST_SLABS.map((slab) => (
                              <option key={slab} value={slab}>{slab}% GST</option>
                            ))}
                          </select>
                          {(() => {
                            const lineRev = Number(item.sellingPrice || 0) * Number(item.quantity || 0);
                            const b = calcInclusiveGst(lineRev, item.gstRate);
                            return lineRev > 0 ? (
                              <span style={{ fontSize: '0.72rem', color: '#1e40af' }}>
                                Base: ₹{b.taxable.toFixed(2)} + GST: ₹{b.gst.toFixed(2)}
                              </span>
                            ) : null;
                          })()}
                        </>
                      )}
                    </div>
                    <span style={{ fontWeight: 700, color: 'var(--color-lime-dark)' }}>
                      Line Total: {fmt(Number(item.sellingPrice || 0) * Number(item.quantity || 0))}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Payment */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 16, fontSize: '0.9rem' }}>Payment Details</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 16 }}>
              <div>
                <label className="input-label">Payment Mode</label>
                <select className="input-field" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                  {['Cash', 'UPI', 'Credit', 'Cheque', 'Other'].map((m) => (
                    <option key={m} value={m} style={{ background: '#ffffff' }}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="input-label">Payment Status</label>
                <select className="input-field" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
                  {['Paid', 'Partial', 'Pending'].map((s) => (
                    <option key={s} value={s} style={{ background: '#ffffff' }}>{s}</option>
                  ))}
                </select>
              </div>
              {paymentStatus === 'Partial' && (
                <div>
                  <label className="input-label">Amount Paid (₹)</label>
                  <input className="input-field" type="number" min="0" max={totalAmount} value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} />
                </div>
              )}
            </div>
            <div>
              <label className="input-label">Note</label>
              <input className="input-field" placeholder="Optional note..." value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          {/* Summary (No discount) */}
          {items.length > 0 && (
            <div className="glass-card" style={{ padding: 24, marginBottom: 20, background: 'rgba(101,163,13,0.04)', border: '1px solid rgba(101,163,13,0.15)' }}>
              <div style={{ fontWeight: 700, marginBottom: 16, fontSize: '0.9rem', color: 'var(--color-lime-dark)' }}>Bill Summary</div>
              {[
                gstSummary.gst > 0 ? { label: 'Taxable Value (Excl. GST)', value: `₹${gstSummary.taxable.toFixed(2)}`, color: 'var(--color-dark-muted)' } : null,
                gstSummary.gst > 0 ? { label: 'CGST (Included)', value: `₹${totalCgst.toFixed(2)}`, color: '#1d4ed8' } : null,
                gstSummary.gst > 0 ? { label: 'SGST (Included)', value: `₹${totalSgst.toFixed(2)}`, color: '#1d4ed8' } : null,
                { label: gstSummary.gst > 0 ? 'Total Amount (Incl. GST)' : 'Total Amount', value: fmt(totalAmount), bold: true, big: true },
                paymentStatus !== 'Paid' ? { label: 'Amount Paid', value: fmt(paymentStatus === 'Pending' ? 0 : amountPaid), color: '#60a5fa' } : null,
                paymentStatus !== 'Paid' ? { label: 'Amount Due', value: fmt(totalAmount - (paymentStatus === 'Pending' ? 0 : Number(amountPaid || 0))), color: '#f87171' } : null,
              ]
                .filter(Boolean)
                .map((r) => (
                  <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                    <span style={{ color: r.bold ? 'var(--color-dark)' : 'var(--color-ash)', fontWeight: r.bold ? 700 : 400, fontSize: r.big ? '1rem' : '0.875rem' }}>{r.label}</span>
                    <span style={{ fontWeight: 700, color: r.color || (r.bold ? 'var(--color-lime-dark)' : 'var(--color-dark)'), fontSize: r.big ? '1.1rem' : '0.9rem' }}>{r.value}</span>
                  </div>
                ))}
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={loading || items.length === 0} style={{ padding: '13px 36px', fontSize: '0.95rem' }}>
            {loading ? 'Recording...' : `Record Sale · ${fmt(totalAmount)}`}
          </button>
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
