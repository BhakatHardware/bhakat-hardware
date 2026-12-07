import { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Plus, Edit2, Save, X, Package, TrendingUp,
  MapPin, Layers, DollarSign, ShoppingBag, Truck, Tag
} from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';
import ImageUploadInput from '../../components/common/ImageUploadInput';
import { PRODUCT_UNITS, GST_SLABS, calcInclusiveGst } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];

export default function ProductDetail() {
  const { openImage } = useImageModal();
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [salesHistory, setSalesHistory] = useState([]);
  const [purchaseHistory, setPurchaseHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(() => searchParams.get('edit') === '1');
  const [editForm, setEditForm] = useState({});
  const [addingStock, setAddingStock] = useState(false);
  const [restockForm, setRestockForm] = useState({ quantity: '', purchasePrice: '' });
  const [historyTab, setHistoryTab] = useState('all'); // 'all' | 'sales' | 'purchases'

  const fetchProduct = async () => {
    try {
      const [res, salesRes, purRes] = await Promise.all([
        axios.get(`/api/products/${id}`),
        axios.get(`/api/sales/product/${id}`),
        axios.get(`/api/purchases/product/${id}`).catch(() => ({ data: [] })),
      ]);
      setProduct(res.data);
      setSalesHistory(salesRes.data);
      setPurchaseHistory(purRes.data || []);
      setEditForm({
        name: res.data.name,
        category: res.data.category,
        subCategory: res.data.subCategory || '',
        size: res.data.size || '',
        unit: res.data.unit,
        location: res.data.location || '',
        isIndigenous: Boolean(res.data.isIndigenous),
        purchasePrice: res.data.purchasePrice ?? res.data.avgPurchasePrice ?? 0,
        sellingPrice: res.data.sellingPrice ?? 0,
        gstIncluded: Boolean(res.data.gstIncluded),
        gstRate: res.data.gstRate || 18,
        totalStock: res.data.totalStock ?? 0,
        description: res.data.description || '',
        imageUrl: res.data.imageUrl || '',
      });
      setRestockForm({
        quantity: '',
        purchasePrice: res.data.purchasePrice ?? res.data.avgPurchasePrice ?? '',
      });
    } catch {
      toast.error('Product not found.');
      navigate('/admin/inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProduct();
  }, [id]);

  useEffect(() => {
    if (searchParams.get('edit') === '1') {
      setEditing(true);
    }
  }, [searchParams]);

  const toggleEditMode = (nextVal) => {
    setEditing(nextVal);
    if (!nextVal && searchParams.get('edit')) {
      searchParams.delete('edit');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!editForm.name?.trim()) return toast.error('Product name is required.');
    if (!editForm.unit?.trim()) return toast.error('Product unit is required.');
    setSaving(true);
    try {
      await axios.put(`/api/products/${id}`, editForm);
      toast.success('Product updated!');
      toggleEditMode(false);
      fetchProduct();
    } catch {
      toast.error('Failed to update.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestock = async (e) => {
    e?.preventDefault();
    const qty = Number(restockForm.quantity);
    if (!qty || qty <= 0) return toast.error('Please enter a valid quantity to add.');
    try {
      await axios.post(`/api/products/${id}/restock`, restockForm);
      toast.success('Stock updated successfully!');
      setAddingStock(false);
      fetchProduct();
    } catch {
      toast.error('Failed to update stock.');
    }
  };

  if (loading) return <div className="skeleton" style={{ height: 420, borderRadius: 16 }} />;
  if (!product) return null;

  const currentPurchasePrice = Number(product.purchasePrice ?? product.avgPurchasePrice ?? 0);
  const currentSellingPrice = Number(product.sellingPrice ?? 0);
  const marginAmt = currentSellingPrice - currentPurchasePrice;
  const marginPct = currentPurchasePrice > 0 ? ((marginAmt / currentPurchasePrice) * 100).toFixed(1) : 0;
  const gstBreakup =
    product.gstIncluded && product.gstRate > 0 ? calcInclusiveGst(currentSellingPrice, product.gstRate) : null;

  const totalSoldQty = salesHistory.reduce((s, r) => s + Number(r.quantity || 0), 0);
  const totalSalesRev = salesHistory.reduce((s, r) => s + Number(r.sellingPrice || 0) * Number(r.quantity || 0), 0);
  const totalSalesProfit = salesHistory.reduce((s, r) => s + Number(r.profit || 0), 0);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Top Hero Header */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 18,
          background: editing
            ? 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)'
            : 'linear-gradient(135deg, #ffffff 0%, #f7fee7 100%)',
          borderLeft: editing ? '5px solid #2563eb' : '5px solid #65a30d',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 240 }}>
          <button
            type="button"
            onClick={() => navigate('/admin/inventory')}
            className="btn-outline"
            style={{ padding: 9, borderRadius: 10, background: '#ffffff' }}
            title="Back to Inventory"
          >
            <ArrowLeft size={17} />
          </button>

          {product.imageUrl ? (
            <img
              src={getImageUrl(product.imageUrl)}
              alt={product.name}
              onError={handleImageError}
              onClick={() => openImage(getImageUrl(product.imageUrl), product.name, `${product.category} • SKU: ${product.sku || 'N/A'}`)}
              title="Click to view full image"
              style={{
                width: 68,
                height: 68,
                borderRadius: 14,
                objectFit: 'cover',
                cursor: 'zoom-in',
                border: '2px solid #ffffff',
                boxShadow: '0 4px 12px rgba(15,23,42,0.1)',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 14,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Package size={26} color="var(--color-ash)" />
            </div>
          )}

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
              <span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>{product.category}</span>
              {product.sku && (
                <span className="badge badge-gray" style={{ fontFamily: 'monospace', fontSize: '0.66rem' }}>
                  {product.sku}
                </span>
              )}
              {product.isIndigenous && (
                <span className="badge" style={{ fontSize: '0.65rem', background: '#ede9fe', color: '#6d28d9' }}>
                  Indigenous · Made in Shop
                </span>
              )}
              {gstBreakup && (
                <span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>
                  Incl. {product.gstRate}% GST
                </span>
              )}
            </div>
            <h1 className="font-display" style={{ fontSize: '1.45rem', fontWeight: 800, margin: 0, color: 'var(--color-dark)' }}>
              {product.name}
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4, fontSize: '0.78rem', color: 'var(--color-ash)' }}>
              <span>Unit: <b style={{ color: 'var(--color-dark)' }}>{product.unit}</b></span>
              {product.size && product.size.trim() !== '1' && <span>· Size: <b>{product.size}</b></span>}
              {product.location && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#4d7c0f', fontWeight: 700, background: '#ecfccb', padding: '1px 8px', borderRadius: 999 }}>
                  <MapPin size={11} /> {product.location}
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!product.isIndigenous && !editing && (
            <button
              type="button"
              onClick={() => setAddingStock((a) => !a)}
              className="btn-outline"
              style={{ gap: 6, padding: '9px 15px', fontSize: '0.84rem' }}
            >
              <Plus size={15} /> {addingStock ? 'Close Restock' : 'Add Stock'}
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleEditMode(!editing)}
            className={editing ? 'btn-outline' : 'btn-primary'}
            style={{ gap: 6, padding: '9px 16px', fontSize: '0.84rem' }}
          >
            {editing ? <><X size={15} /> Cancel Edit</> : <><Edit2 size={15} /> Edit Product</>}
          </button>
          {editing && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary"
              style={{ gap: 6, padding: '9px 18px', fontSize: '0.84rem', background: '#2563eb', color: '#ffffff' }}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {product.isIndigenous ? (
          <>
            <div className="glass-card" style={{ padding: '14px 18px' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>STOCK TRACKING</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#6d28d9', marginTop: 4 }}>No Limit</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Self-manufactured item</div>
            </div>
            <div className="glass-card" style={{ padding: '14px 18px' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>UNIT SOLD IN</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--color-dark)', marginTop: 4 }}>{product.unit || 'kg'}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>Sold by weight / rate</div>
            </div>
          </>
        ) : (
          <>
            <div
              className="glass-card"
              style={{
                padding: '14px 18px',
                borderLeft: `4px solid ${product.totalStock <= 0 ? '#ef4444' : product.totalStock <= 5 ? '#f59e0b' : '#22c55e'}`,
              }}
            >
              <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>AVAILABLE STOCK</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: product.totalStock <= 0 ? '#dc2626' : product.totalStock <= 5 ? '#d97706' : '#15803d', marginTop: 4 }}>
                {product.totalStock} {product.unit}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                {product.totalStock < 0
                  ? 'Negative Stock — Restock / Update'
                  : product.totalStock === 0
                  ? 'Out of Stock'
                  : product.totalStock <= 5
                  ? 'Low stock alert'
                  : 'Healthy stock level'}
              </div>
            </div>
            <div className="glass-card" style={{ padding: '14px 18px' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>COST / PURCHASE PRICE</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-dark)', marginTop: 4 }}>{fmt(currentPurchasePrice)}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-ash)' }}>
                Stock value: {fmt(Number(product.totalStock || 0) * currentPurchasePrice)}
              </div>
            </div>
          </>
        )}

        <div className="glass-card" style={{ padding: '14px 18px', borderLeft: '4px solid #65a30d' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 700 }}>SELLING RATE / {product.unit}</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#4d7c0f', marginTop: 4 }}>{fmt(currentSellingPrice)}</div>
          <div style={{ fontSize: '0.72rem', color: gstBreakup ? '#2563eb' : 'var(--color-ash)', fontWeight: gstBreakup ? 700 : 400 }}>
            {gstBreakup
              ? `Incl. ${product.gstRate}% GST (Base ₹${gstBreakup.taxable.toFixed(2)})`
              : 'No GST included'}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '14px 18px', background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>
            {product.isIndigenous ? 'TOTAL SALES REVENUE' : 'MARGIN PER UNIT'}
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: product.isIndigenous || marginAmt >= 0 ? '#bef264' : '#fca5a5', marginTop: 4 }}>
            {product.isIndigenous ? fmt(totalSalesRev) : `${fmt(marginAmt)} (${marginPct}%)`}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            Sold: {totalSoldQty} {product.unit} · Profit: {fmt(totalSalesProfit)}
          </div>
        </div>
      </div>

      {/* EDIT WORKSPACE (2-Column Structured Editor) */}
      {editing && (
        <motion.form
          onSubmit={handleSave}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ marginBottom: 22 }}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Edit Sections */}
            <div className="lg:col-span-8 space-y-4">
              {/* Section 1: Basic Info & Rack Location */}
              <div className="glass-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#ecfccb', color: '#4d7c0f', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Layers size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Product Information</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label className="input-label">Product Name *</label>
                    <input
                      className="input-field"
                      value={editForm.name || ''}
                      onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                      required
                    />
                  </div>

                  <div
                    style={{
                      gridColumn: '1/-1',
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: editForm.isIndigenous ? '#f5f3ff' : 'var(--color-surface)',
                      border: editForm.isIndigenous ? '1.5px solid #c4b5fd' : '1px solid var(--color-border)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, color: editForm.isIndigenous ? '#6d28d9' : 'var(--color-dark)' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.isIndigenous)}
                        onChange={(e) => setEditForm((f) => ({ ...f, isIndigenous: e.target.checked, unit: e.target.checked ? 'kg' : f.unit }))}
                        style={{ accentColor: '#7c3aed' }}
                      />
                      Indigenous / Self-Manufactured (No purchase or stock tracking; sold by weight &amp; rate)
                    </label>
                  </div>

                  <div>
                    <label className="input-label">Category</label>
                    <select className="input-field" value={editForm.category || 'General Hardware'} onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="input-label">Sub-Category</label>
                    <input className="input-field" placeholder="Optional" value={editForm.subCategory || ''} onChange={(e) => setEditForm((f) => ({ ...f, subCategory: e.target.value }))} />
                  </div>
                  <div>
                    <label className="input-label">Quantity Sold In (Unit) *</label>
                    <select className="input-field" value={editForm.unit || 'pcs'} onChange={(e) => setEditForm((f) => ({ ...f, unit: e.target.value }))} required>
                      {PRODUCT_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="input-label">Size / Measurement</label>
                    <input className="input-field" placeholder="e.g. 4ft width, 3/4 inch" value={editForm.size || ''} onChange={(e) => setEditForm((f) => ({ ...f, size: e.target.value }))} />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label className="input-label">Shop / Godown Rack Location (Optional)</label>
                    <input className="input-field" placeholder="e.g., Rack A-2, Shelf 3, Back Godown" value={editForm.location || ''} onChange={(e) => setEditForm((f) => ({ ...f, location: e.target.value }))} />
                  </div>
                  <div style={{ gridColumn: '1/-1' }}>
                    <label className="input-label">Description</label>
                    <textarea className="input-field" rows={2} value={editForm.description || ''} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} style={{ resize: 'vertical' }} />
                  </div>
                </div>
              </div>

              {/* Section 2: Pricing, Stock & GST */}
              <div className="glass-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <DollarSign size={15} />
                  </div>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Pricing, Stock &amp; GST Slab</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 16 }}>
                  {!editForm.isIndigenous && (
                    <div>
                      <label className="input-label">Purchase Price / Cost (₹)</label>
                      <input className="input-field" type="number" min="0" step="0.01" value={editForm.purchasePrice} onChange={(e) => setEditForm((f) => ({ ...f, purchasePrice: e.target.value }))} style={{ fontWeight: 700 }} />
                    </div>
                  )}
                  <div>
                    <label className="input-label">Selling Price / {editForm.unit || 'Unit'} (₹)</label>
                    <input className="input-field" type="number" min="0" step="0.01" value={editForm.sellingPrice} onChange={(e) => setEditForm((f) => ({ ...f, sellingPrice: e.target.value }))} style={{ fontWeight: 700 }} />
                  </div>
                  {!editForm.isIndigenous && (
                    <div>
                      <label className="input-label">Current Stock Quantity</label>
                      <input className="input-field" type="number" step="any" value={editForm.totalStock} onChange={(e) => setEditForm((f) => ({ ...f, totalStock: e.target.value }))} style={{ fontWeight: 700 }} />
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: editForm.gstIncluded ? '#eff6ff' : 'var(--color-surface)',
                    border: editForm.gstIncluded ? '1.5px solid #93c5fd' : '1px solid var(--color-border)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.86rem', fontWeight: 700, color: editForm.gstIncluded ? '#1d4ed8' : 'var(--color-dark)' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(editForm.gstIncluded)}
                        onChange={(e) => setEditForm((f) => ({
                          ...f,
                          gstIncluded: e.target.checked,
                          gstRate: e.target.checked ? (f.gstRate || 18) : 0,
                        }))}
                        style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                      />
                      Selling Price Includes GST
                    </label>

                    {editForm.gstIncluded && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1e40af' }}>GST Slab:</span>
                        {GST_SLABS.map((slab) => (
                          <button
                            key={slab}
                            type="button"
                            onClick={() => setEditForm((f) => ({ ...f, gstRate: slab }))}
                            style={{
                              padding: '5px 11px',
                              borderRadius: 8,
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              border: Number(editForm.gstRate) === slab ? '1.5px solid #2563eb' : '1px solid var(--color-border)',
                              background: Number(editForm.gstRate) === slab ? '#2563eb' : '#ffffff',
                              color: Number(editForm.gstRate) === slab ? '#ffffff' : 'var(--color-dark)',
                              cursor: 'pointer',
                            }}
                          >
                            {slab}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {editForm.gstIncluded && Number(editForm.sellingPrice) > 0 && (() => {
                    const rate = Number(editForm.gstRate || 18);
                    const price = Number(editForm.sellingPrice || 0);
                    const b = calcInclusiveGst(price, rate);
                    return (
                      <div style={{ marginTop: 8, fontSize: '0.76rem', color: '#1e3a8a', fontWeight: 600 }}>
                        Base: ₹{b.taxable.toFixed(2)} + CGST ({rate / 2}%): ₹{b.cgst.toFixed(2)} + SGST ({rate / 2}%): ₹{b.sgst.toFixed(2)} = ₹{price.toFixed(2)} (Incl.)
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Right Sticky Column: Photo + Save Action Dock */}
            <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-5">
              <div className="glass-card" style={{ padding: 20 }}>
                <ImageUploadInput
                  value={editForm.imageUrl}
                  onChange={(url) => setEditForm((f) => ({ ...f, imageUrl: url }))}
                  label="Product Photo"
                  helperText="Tap 'Take Photo' or pick from gallery to upload to Cloudinary."
                />
              </div>

              <div className="glass-card" style={{ padding: 18, background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#bef264', marginBottom: 10 }}>
                  Live Preview Summary
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem', marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                    <span>Unit</span>
                    <b>{editForm.unit || 'pcs'}</b>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                    <span>Selling Rate</span>
                    <b style={{ color: '#bef264' }}>{fmt(editForm.sellingPrice)}</b>
                  </div>
                  {!editForm.isIndigenous && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                      <span>Stock</span>
                      <b>{editForm.totalStock || 0} {editForm.unit}</b>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#93c5fd' }}>
                    <span>GST Slab</span>
                    <b>{editForm.gstIncluded ? `Incl. ${editForm.gstRate || 18}%` : 'None'}</b>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{
                      flex: 1,
                      padding: '11px 14px',
                      borderRadius: 9,
                      border: 'none',
                      background: '#a3e635',
                      color: '#0f172a',
                      fontWeight: 800,
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <Save size={15} /> {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEditMode(false)}
                    style={{
                      padding: '11px 14px',
                      borderRadius: 9,
                      border: '1px solid #334155',
                      background: 'transparent',
                      color: '#cbd5e1',
                      fontWeight: 600,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.form>
      )}

      {/* Quick Restock Panel */}
      {!product.isIndigenous && addingStock && (
        <motion.form
          onSubmit={handleRestock}
          className="glass-card"
          style={{
            padding: 20,
            marginBottom: 20,
            background: '#f7fee7',
            border: '1.5px solid #bef264',
          }}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: 12, color: '#3f6212', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plus size={16} /> Quick Restock &amp; Update Cost Price
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, alignItems: 'end' }}>
            <div>
              <label className="input-label">Quantity to Add ({product.unit}) *</label>
              <input
                className="input-field"
                type="number"
                min="0.01"
                step="any"
                placeholder="e.g. 10"
                value={restockForm.quantity}
                onChange={(e) => setRestockForm((f) => ({ ...f, quantity: e.target.value }))}
                style={{ background: '#ffffff' }}
                autoFocus
              />
            </div>
            <div>
              <label className="input-label">New Purchase Price / {product.unit} (₹)</label>
              <input
                className="input-field"
                type="number"
                min="0"
                step="0.01"
                placeholder={String(currentPurchasePrice)}
                value={restockForm.purchasePrice}
                onChange={(e) => setRestockForm((f) => ({ ...f, purchasePrice: e.target.value }))}
                style={{ background: '#ffffff' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn-primary" style={{ flex: 1, padding: '10px 16px' }}>Save Stock</button>
              <button type="button" onClick={() => setAddingStock(false)} className="btn-ghost">Cancel</button>
            </div>
          </div>
        </motion.form>
      )}

      {/* Product Description Card (if present & not editing) */}
      {!editing && product.description && (
        <div className="glass-card" style={{ padding: '14px 18px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Tag size={15} color="var(--color-ash)" />
          <span style={{ fontSize: '0.86rem', color: 'var(--color-dark-muted)' }}>{product.description}</span>
        </div>
      )}

      {/* Transaction History Switcher + Tables */}
      {!product.isIndigenous && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {[
            { key: 'all', label: `All Activity (${purchaseHistory.length + salesHistory.length})` },
            { key: 'sales', label: `Sales (${salesHistory.length})` },
            { key: 'purchases', label: `Purchases (${purchaseHistory.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setHistoryTab(t.key)}
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: historyTab === t.key ? '1px solid var(--color-dark)' : '1px solid var(--color-border)',
                background: historyTab === t.key ? 'var(--color-dark)' : '#ffffff',
                color: historyTab === t.key ? '#ffffff' : 'var(--color-dark-muted)',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Purchase History */}
      {!product.isIndigenous && (historyTab === 'all' || historyTab === 'purchases') && (
        <div className="glass-card" style={{ padding: 20, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 14, color: '#1d4ed8' }}>
            <Truck size={16} /> Purchase History (Stock In)
          </div>
          {purchaseHistory.length === 0 ? (
            <p style={{ color: 'var(--color-ash)', fontSize: '0.86rem', margin: 0 }}>No purchases recorded for this product yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Purchase #</th>
                    <th>Supplier</th>
                    <th>Qty</th>
                    <th>Cost / Unit</th>
                    <th>Total Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseHistory.map((pur) => (
                    <tr key={pur.purchaseId}>
                      <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{new Date(pur.purchaseDate).toLocaleDateString('en-IN')}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: '#2563eb' }}>{pur.purchaseNumber}</td>
                      <td>{pur.supplierName || 'Walk-in Supplier'}</td>
                      <td style={{ fontWeight: 700 }}>{pur.quantity}</td>
                      <td>{fmt(pur.purchasePrice)}</td>
                      <td style={{ color: '#2563eb', fontWeight: 700 }}>{fmt(pur.totalCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sales History */}
      {(product.isIndigenous || historyTab === 'all' || historyTab === 'sales') && (
        <div className="glass-card" style={{ padding: 20, marginBottom: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#4d7c0f' }}>
              <ShoppingBag size={16} /> Sales History (Stock Out)
            </div>
            {salesHistory.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: 'var(--color-ash)' }}>
                <TrendingUp size={14} color="#65a30d" />
                <span>Total Profit: <strong style={{ color: '#15803d' }}>{fmt(totalSalesProfit)}</strong></span>
              </div>
            )}
          </div>
          {salesHistory.length === 0 ? (
            <p style={{ color: 'var(--color-ash)', fontSize: '0.86rem', margin: 0 }}>No sales recorded for this product yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Qty</th>
                    <th>Revenue</th>
                    <th>Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {salesHistory.map((sale) => (
                    <tr key={sale.saleId}>
                      <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{new Date(sale.saleDate).toLocaleDateString('en-IN')}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--color-lime-dark)' }}>{sale.invoiceNumber}</td>
                      <td>{sale.customerName || 'Walk-in'}</td>
                      <td style={{ fontWeight: 700 }}>{sale.quantity}</td>
                      <td>{fmt(sale.sellingPrice * sale.quantity)}</td>
                      <td style={{ color: sale.profit >= 0 ? '#15803d' : '#dc2626', fontWeight: 700 }}>{fmt(sale.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
