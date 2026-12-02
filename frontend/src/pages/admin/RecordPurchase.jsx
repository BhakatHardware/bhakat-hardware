import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Search, Plus, Trash2, Truck, X, Printer, CheckCircle2 } from 'lucide-react';
import ThermalPrintModal from '../../components/common/ThermalPrintModal';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];
const UNITS = ['pcs', 'kg', 'meter', 'bag', 'bundle', 'liter', 'sqft', 'ton', 'set', 'pair', 'roll', 'box', 'sheet'];

export default function RecordPurchase() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const [items, setItems] = useState([]);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [discount, setDiscount] = useState(0);
  const [shippingCost, setShippingCost] = useState(0);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [paymentStatus, setPaymentStatus] = useState('Paid');
  const [amountPaid, setAmountPaid] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  // Quick Create Product modal if user bought a brand-new item
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickProd, setQuickProd] = useState({
    name: '',
    category: 'General Hardware',
    unit: 'pcs',
    size: '',
    purchasePrice: '',
    sellingPrice: '',
  });

  // Post-save success modal + print
  const [savedPurchase, setSavedPurchase] = useState(null);
  const [printOpen, setPrintOpen] = useState(false);

  const loadProducts = async () => {
    try {
      const r = await axios.get('/api/products', { params: { limit: 500 } });
      setProducts(r.data.products || []);
    } catch { /* ignore */ }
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
    // Unlike Sale, Purchase searches ALL products including 0-stock items
    const results = products.filter(
      (p) =>
        p.name?.toLowerCase().includes(lower) ||
        p.sku?.toLowerCase().includes(lower) ||
        p.size?.toLowerCase().includes(lower)
    );
    setSearchResults(results.slice(0, 10));
  };

  const addItem = (product) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product._id ? { ...i, quantity: Number(i.quantity) + 1 } : i
        );
      }
      return [
        ...prev,
        {
          productId: product._id,
          productName: product.name,
          productSku: product.sku,
          unit: product.unit || 'pcs',
          currentStock: product.totalStock || 0,
          purchasePrice: product.purchasePrice || 0,
          sellingPrice: product.sellingPrice || '',
          quantity: 1,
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
        purchasePrice: Number(quickProd.purchasePrice || 0),
        sellingPrice: Number(quickProd.sellingPrice || 0),
        totalStock: 0, // Will be added by this purchase!
      });
      const created = res.data.product;
      setProducts((prev) => [created, ...prev]);
      addItem(created);
      setQuickAddOpen(false);
      setQuickProd({ name: '', category: 'General Hardware', unit: 'pcs', size: '', purchasePrice: '', sellingPrice: '' });
      toast.success(`"${created.name}" created & added to purchase!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create product.');
    }
  };

  const updateItem = (idx, key, val) =>
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item)));

  const removeItem = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));

  const subtotal = items.reduce(
    (s, item) => s + Number(item.purchasePrice || 0) * Number(item.quantity || 0),
    0
  );
  const totalAmount = Math.max(0, subtotal - Number(discount || 0) + Number(shippingCost || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (items.length === 0) return toast.error('Add at least one item to purchase.');
    setLoading(true);
    try {
      const res = await axios.post('/api/purchases', {
        supplierName,
        supplierPhone,
        supplierInvoiceNo,
        items: items.map((i) => ({
          productId: i.productId,
          quantity: Number(i.quantity),
          purchasePrice: Number(i.purchasePrice || 0),
          sellingPrice: i.sellingPrice !== '' ? Number(i.sellingPrice) : undefined,
        })),
        discount: Number(discount || 0),
        shippingCost: Number(shippingCost || 0),
        paymentMode,
        paymentStatus,
        amountPaid: paymentStatus === 'Paid' ? totalAmount : paymentStatus === 'Pending' ? 0 : Number(amountPaid || 0),
        note,
      });
      toast.success('Purchase recorded & stock added to Inventory!');
      setSavedPurchase(res.data.purchase);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record purchase.');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setItems([]);
    setSupplierName('');
    setSupplierPhone('');
    setSupplierInvoiceNo('');
    setDiscount(0);
    setShippingCost(0);
    setPaymentMode('Cash');
    setPaymentStatus('Paid');
    setAmountPaid('');
    setNote('');
    setSavedPurchase(null);
    loadProducts();
  };

  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#2563eb', background: '#eff6ff', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
            <Truck size={13} /> Stock In
          </div>
          <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800 }}>Record Purchase</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>
            Log supplier bills, add purchased quantity into Inventory, and update cost prices.
          </p>
        </div>
        <button type="button" onClick={() => setQuickAddOpen(true)} className="btn-outline" style={{ gap: 6 }}>
          <Plus size={15} /> Quick New Product
        </button>
      </div>

      {/* Post-save banner */}
      {savedPurchase ? (
        <motion.div
          className="glass-card"
          style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(34,197,94,0.3)' }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <CheckCircle2 size={46} color="#16a34a" style={{ margin: '0 auto 12px' }} />
          <h2 className="font-display" style={{ fontSize: '1.35rem', fontWeight: 800, marginBottom: 6 }}>
            Purchase Recorded! ({savedPurchase.purchaseNumber})
          </h2>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.9rem', marginBottom: 22 }}>
            {savedPurchase.items?.length} item(s) added to Inventory. Total Cost: <strong style={{ color: '#2563eb' }}>{fmt(savedPurchase.totalAmount)}</strong>
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setPrintOpen(true)} className="btn-primary" style={{ gap: 8 }}>
              <Printer size={16} /> Print Purchase Voucher
            </button>
            <button type="button" onClick={resetForm} className="btn-outline">
              + Record Another Purchase
            </button>
            <button type="button" onClick={() => navigate('/admin/purchases')} className="btn-ghost">
              Go to Purchase List
            </button>
          </div>
        </motion.div>
      ) : (
        <form onSubmit={handleSubmit}>
          {/* Supplier Details */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 16, fontSize: '0.9rem' }}>Supplier Details (Optional)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
              <div>
                <label className="input-label">Supplier / Wholesaler Name</label>
                <input
                  className="input-field"
                  placeholder="e.g. Bengal Hardware Distributors"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                />
              </div>
              <div>
                <label className="input-label">Supplier Phone</label>
                <input
                  className="input-field"
                  placeholder="+91 XXXXX XXXXX"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="input-label">Supplier Bill / Challan No</label>
                <input
                  className="input-field"
                  placeholder="e.g. INV-4492"
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Search & Add Items */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ position: 'relative', marginBottom: 20 }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
              <input
                className="input-field"
                style={{ paddingLeft: 38 }}
                placeholder="Search any product in catalog to purchase (includes out-of-stock)..."
                value={searchQ}
                onChange={(e) => handleSearch(e.target.value)}
              />
              {searchResults.length > 0 && (
                <div className="glass-card" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50, marginTop: 4, padding: 6, maxHeight: 300, overflowY: 'auto' }}>
                  {searchResults.map((p) => (
                    <button
                      key={p._id}
                      type="button"
                      onClick={() => addItem(p)}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', padding: '10px 12px', border: 'none', background: 'none', cursor: 'pointer', borderRadius: 6, textAlign: 'left' }}
                      onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(37,99,235,0.06)')}
                      onMouseOut={(e) => (e.currentTarget.style.background = 'none')}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--color-dark)' }}>
                          {p.name} {p.size ? `(${p.size})` : ''}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                          {p.category} · Current Stock: <strong>{p.totalStock} {p.unit}</strong>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, color: '#2563eb', fontSize: '0.85rem' }}>
                          Cost: {fmt(p.purchasePrice)}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                          Sell: {fmt(p.sellingPrice)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {items.length === 0 && (
              <div style={{ textAlign: 'center', padding: '36px 0', color: 'var(--color-ash)' }}>
                <Truck size={36} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                <p style={{ fontSize: '0.875rem' }}>Search products above or click "Quick New Product" to add items.</p>
              </div>
            )}

            {items.map((item, idx) => (
              <motion.div
                key={`${item.productId}-${idx}`}
                className="glass-card-light"
                style={{ padding: '16px 20px', marginBottom: 10, border: '1px solid rgba(0,0,0,0.05)' }}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.productName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>
                      Current Stock: {item.currentStock} {item.unit} {item.productSku ? `· ${item.productSku}` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => removeItem(idx)} className="btn-ghost" style={{ padding: 4, color: '#ef4444' }}>
                    <Trash2 size={14} />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                  <div>
                    <label className="input-label">Qty Bought ({item.unit})</label>
                    <input
                      className="input-field"
                      type="number"
                      min="0.01"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="input-label">Purchase Price / {item.unit} (₹)</label>
                    <input
                      className="input-field"
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.purchasePrice}
                      onChange={(e) => updateItem(idx, 'purchasePrice', e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="input-label">Selling Price / {item.unit} (Optional)</label>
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
                </div>

                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
                  <span style={{ fontWeight: 700, color: '#2563eb' }}>
                    Line Cost: {fmt(Number(item.purchasePrice || 0) * Number(item.quantity || 0))}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Payment & Totals */}
          <div className="glass-card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 16, fontSize: '0.9rem' }}>Payment & Freight</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 16 }}>
              <div>
                <label className="input-label">Payment Mode</label>
                <select className="input-field" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                  {['Cash', 'UPI', 'Credit', 'Bank Transfer', 'Cheque', 'Other'].map((m) => (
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
                  <label className="input-label">Amount Paid Now (₹)</label>
                  <input
                    className="input-field"
                    type="number"
                    min="0"
                    max={totalAmount}
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                  />
                </div>
              )}
              <div>
                <label className="input-label">Freight / Transport (₹)</label>
                <input
                  className="input-field"
                  type="number"
                  min="0"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                />
              </div>
              <div>
                <label className="input-label">Supplier Discount (₹)</label>
                <input
                  className="input-field"
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label className="input-label">Note (Optional)</label>
              <input className="input-field" placeholder="Vehicle no., unloading note, etc." value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            {/* Summary Box */}
            <div style={{ background: 'rgba(37,99,235,0.05)', border: '1px solid rgba(37,99,235,0.15)', borderRadius: 10, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>Subtotal: {fmt(subtotal)}</div>
                {Number(shippingCost) > 0 && <div style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>Freight: +{fmt(shippingCost)}</div>}
                {Number(discount) > 0 && <div style={{ fontSize: '0.8rem', color: '#16a34a' }}>Discount: -{fmt(discount)}</div>}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>Total Purchase Cost</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#2563eb' }}>{fmt(totalAmount)}</div>
              </div>
            </div>
          </div>

          <button type="submit" disabled={loading || items.length === 0} className="btn-primary" style={{ width: '100%', padding: '15px', fontSize: '1rem' }}>
            {loading ? 'Saving Purchase...' : 'Save Purchase & Add Stock to Inventory'}
          </button>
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
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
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
