import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Search, Plus, Trash2, ShoppingCart, Printer, CheckCircle2, AlertCircle } from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const UNITS = ['pcs', 'kg', 'meter', 'bag', 'bundle', 'liter', 'sqft', 'ton', 'set', 'pair', 'roll', 'box', 'sheet'];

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
      return [
        ...prev,
        {
          productId: product._id,
          productName: product.name,
          productSku: product.sku,
          unit: product.unit || (product.isIndigenous ? 'kg' : 'pcs'),
          sellingPrice: product.sellingPrice ?? 0,
          originalSellingPrice: product.sellingPrice ?? 0,
          updatePricePermanently: false,
          quantity: 1,
          maxStock: product.isIndigenous ? null : product.totalStock,
          isIndigenous: Boolean(product.isIndigenous),
          isUnlisted: false,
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
        quantity: 1,
        maxStock: null,
        isUnlisted: true,
      },
    ]);
    setSearchQ('');
    setSearchResults([]);
  };

  const updateItem = (idx, key, val) =>
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item)));

  const removeItem = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));

  const subtotal = items.reduce(
    (s, item) => s + Number(item.sellingPrice || 0) * Number(item.quantity || 0),
    0
  );
  const totalAmount = subtotal;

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
          sellingPrice: Number(i.sellingPrice || 0),
          quantity: Number(i.quantity),
          updatePricePermanently: Boolean(i.updatePricePermanently),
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
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                            {item.isIndigenous ? `Made in Shop (${item.unit})` : `Stock: ${item.maxStock} ${item.unit}`}{' '}
                            {item.productSku ? `· ${item.productSku}` : ''} · Saved Rate: {fmt(item.originalSellingPrice)}/{item.unit}
                          </div>
                        </>
                      )}
                    </div>
                    <button type="button" onClick={() => removeItem(idx)} className="btn-ghost" style={{ padding: 4, color: '#f87171' }}>
                      <Trash2 size={14} />
                    </button>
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
                          onChange={(e) => updateItem(idx, 'unit', e.target.value)}
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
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

                  <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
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
                { label: 'Total Amount', value: fmt(totalAmount), bold: true, big: true },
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
