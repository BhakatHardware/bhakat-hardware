import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Edit2, Save, X, Package, TrendingUp, MapPin } from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';
import ImageUploadInput from '../../components/common/ImageUploadInput';
import { PRODUCT_UNITS, GST_SLABS, calcInclusiveGst } from '../../utils/units';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];

export default function ProductDetail() {
  const { openImage } = useImageModal();
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [salesHistory, setSalesHistory] = useState([]);
  const [purchaseHistory, setPurchaseHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [addingStock, setAddingStock] = useState(false);
  const [restockForm, setRestockForm] = useState({ quantity: '', purchasePrice: '' });

  const fetch = async () => {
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
        subCategory: res.data.subCategory,
        size: res.data.size,
        unit: res.data.unit,
        location: res.data.location || '',
        isIndigenous: Boolean(res.data.isIndigenous),
        purchasePrice: res.data.purchasePrice ?? res.data.avgPurchasePrice ?? 0,
        sellingPrice: res.data.sellingPrice ?? 0,
        gstIncluded: Boolean(res.data.gstIncluded),
        gstRate: res.data.gstRate || 18,
        totalStock: res.data.totalStock ?? 0,
        description: res.data.description,
        imageUrl: res.data.imageUrl || '',
      });
      setRestockForm({
        quantity: '',
        purchasePrice: res.data.purchasePrice ?? res.data.avgPurchasePrice ?? ''
      });
    } catch {
      toast.error('Product not found.');
      navigate('/admin/inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetch(); }, [id]);

  const handleSave = async () => {
    if (!editForm.name?.trim()) return toast.error('Product name is required.');
    if (!editForm.unit?.trim()) return toast.error('Product unit is required.');
    try {
      await axios.put(`/api/products/${id}`, editForm);
      toast.success('Product updated.');
      setEditing(false);
      fetch();
    } catch {
      toast.error('Failed to update.');
    }
  };

  const handleRestock = async () => {
    const qty = Number(restockForm.quantity);
    if (!qty || qty <= 0) return toast.error('Please enter a valid quantity to add.');
    try {
      await axios.post(`/api/products/${id}/restock`, restockForm);
      toast.success('Stock updated successfully!');
      setAddingStock(false);
      fetch();
    } catch {
      toast.error('Failed to update stock.');
    }
  };

  if (loading) return <div className="skeleton" style={{ height: 400, borderRadius: 16 }} />;
  if (!product) return null;

  const currentPurchasePrice = Number(product.purchasePrice ?? product.avgPurchasePrice ?? 0);
  const currentSellingPrice = Number(product.sellingPrice ?? 0);
  const marginAmt = currentSellingPrice - currentPurchasePrice;
  const marginPct = currentPurchasePrice > 0 ? ((marginAmt / currentPurchasePrice) * 100).toFixed(1) : 0;

  return (
    <div style={{ maxWidth: 800 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button onClick={() => navigate('/admin/inventory')} className="btn-ghost" style={{ padding: 8 }}><ArrowLeft size={18} /></button>
        {product.imageUrl && !editing && (
          <img
            src={getImageUrl(product.imageUrl)}
            alt={product.name}
            onError={handleImageError}
            onClick={() => openImage(getImageUrl(product.imageUrl), product.name, `${product.category} • SKU: ${product.sku || 'N/A'}`)}
            title="Click to view full image"
            style={{
              width: 64,
              height: 64,
              borderRadius: 12,
              objectFit: 'cover',
              cursor: 'zoom-in',
              border: '1px solid var(--color-border)',
              transition: 'transform 0.15s ease',
            }}
            onMouseOver={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
            onMouseOut={(e) => (e.currentTarget.style.transform = 'scale(1)')}
          />
        )}
        <div style={{ flex: 1 }}>
          <h1 className="font-display" style={{ fontSize: '1.4rem', fontWeight: 800 }}>{product.name}</h1>
          <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>{product.category}</span>
            {product.isIndigenous && (
              <span className="badge" style={{ fontSize: '0.65rem', background: '#ede9fe', color: '#6d28d9' }}>
                Indigenous • Made in Shop
              </span>
            )}
            <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--color-ash)' }}>{product.sku}</span>
            {product.location && (
              <span className="badge badge-gray" style={{ fontSize: '0.68rem', gap: 4 }}>
                <MapPin size={11} color="var(--color-lime-dark)" /> {product.location}
              </span>
            )}
          </div>
        </div>
        <button onClick={() => setEditing(e => !e)} className={editing ? 'btn-outline' : 'btn-ghost'} style={{ gap: 6 }}>
          {editing ? <><X size={14} /> Cancel</> : <><Edit2 size={14} /> Edit</>}
        </button>
        {editing && <button onClick={handleSave} className="btn-primary" style={{ gap: 6 }}><Save size={14} /> Save</button>}
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 20 }}>
        {(product.isIndigenous
          ? [
              { label: 'Stock Mode', value: 'No Limit', color: '#6d28d9' },
              { label: 'Unit', value: product.unit || 'kg', color: 'var(--color-ash)' },
              {
                label: `Selling Rate / ${product.unit || 'kg'}`,
                value: fmt(currentSellingPrice),
                color: 'var(--color-lime-dark)',
                sub: product.gstIncluded && product.gstRate > 0
                  ? `Incl. ${product.gstRate}% GST (Base ₹${calcInclusiveGst(currentSellingPrice, product.gstRate).taxable.toFixed(2)})`
                  : null,
              },
            ]
          : [
              { label: 'Total Stock', value: `${product.totalStock} ${product.unit}`, color: product.totalStock === 0 ? '#f87171' : product.totalStock <= 5 ? '#fbbf24' : '#4ade80' },
              { label: 'Purchase Price', value: fmt(currentPurchasePrice), color: 'var(--color-ash)' },
              {
                label: 'Selling Price',
                value: fmt(currentSellingPrice),
                color: 'var(--color-lime-dark)',
                sub: product.gstIncluded && product.gstRate > 0
                  ? `Incl. ${product.gstRate}% GST (Base ₹${calcInclusiveGst(currentSellingPrice, product.gstRate).taxable.toFixed(2)})`
                  : null,
              },
              { label: 'Margin', value: `${fmt(marginAmt)} (${marginPct}%)`, color: marginAmt >= 0 ? '#4ade80' : '#f87171' },
            ]
        ).map(s => (
          <div key={s.label} className="glass-card" style={{ padding: '16px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>{s.label}</div>
            {s.sub && <div style={{ fontSize: '0.7rem', color: '#2563eb', fontWeight: 700, marginTop: 3 }}>{s.sub}</div>}
          </div>
        ))}
      </div>

      {/* Edit Form */}
      {editing && (
        <motion.div className="glass-card" style={{ padding: 24, marginBottom: 20, border: '1px solid rgba(101,163,13,0.2)' }}
          initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
            <div style={{ gridColumn: '1/-1' }}>
              <label className="input-label">Name *</label>
              <input className="input-field" value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div style={{ gridColumn: '1/-1', padding: '10px 12px', borderRadius: 8, background: editForm.isIndigenous ? 'rgba(139, 92, 246, 0.08)' : 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, color: editForm.isIndigenous ? '#6d28d9' : 'var(--color-dark)' }}>
                <input
                  type="checkbox"
                  checked={Boolean(editForm.isIndigenous)}
                  onChange={(e) => setEditForm(f => ({ ...f, isIndigenous: e.target.checked, unit: e.target.checked ? 'kg' : f.unit }))}
                />
                Indigenous / Self-Manufactured (No purchase or stock tracking; sold by rate)
              </label>
            </div>
            <div>
              <label className="input-label">Category</label>
              <select className="input-field" value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}>
                {CATEGORIES.map(c => <option key={c} value={c} style={{ background: '#ffffff' }}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="input-label">Sub-Category</label>
              <input className="input-field" value={editForm.subCategory} onChange={e => setEditForm(f => ({ ...f, subCategory: e.target.value }))} />
            </div>
            <div>
              <label className="input-label">Quantity Sold In (Unit) *</label>
              <select className="input-field" value={editForm.unit} onChange={e => setEditForm(f => ({ ...f, unit: e.target.value }))} required>
                {PRODUCT_UNITS.map(u => <option key={u.value} value={u.value} style={{ background: '#ffffff' }}>{u.label}</option>)}
              </select>
            </div>
            <div>
              <label className="input-label">Size / Measurement (Optional)</label>
              <input className="input-field" placeholder="e.g., 4ft width, 3/4 inch, 10mm" value={editForm.size} onChange={e => setEditForm(f => ({ ...f, size: e.target.value }))} />
            </div>
            <div>
              <label className="input-label">Location (Optional)</label>
              <input className="input-field" placeholder="e.g., Rack A-2, Godown" value={editForm.location || ''} onChange={e => setEditForm(f => ({ ...f, location: e.target.value }))} />
            </div>
            {!editForm.isIndigenous && (
              <div>
                <label className="input-label">Purchase Price / Cost (₹)</label>
                <input className="input-field" type="number" min="0" step="0.01" value={editForm.purchasePrice} onChange={e => setEditForm(f => ({ ...f, purchasePrice: e.target.value }))} />
              </div>
            )}
            <div>
              <label className="input-label">Selling Price / {editForm.unit || 'Unit'} (₹)</label>
              <input className="input-field" type="number" min="0" step="0.01" value={editForm.sellingPrice} onChange={e => setEditForm(f => ({ ...f, sellingPrice: e.target.value }))} />
            </div>
            {!editForm.isIndigenous && (
              <div>
                <label className="input-label">Current Stock</label>
                <input className="input-field" type="number" min="0" value={editForm.totalStock} onChange={e => setEditForm(f => ({ ...f, totalStock: e.target.value }))} />
              </div>
            )}
            <div style={{
              gridColumn: '1/-1',
              padding: '12px 14px',
              borderRadius: 10,
              background: editForm.gstIncluded ? 'rgba(37, 99, 235, 0.06)' : 'var(--color-surface)',
              border: editForm.gstIncluded ? '1.5px solid rgba(37, 99, 235, 0.3)' : '1px solid var(--color-border)',
            }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700, color: editForm.gstIncluded ? '#1d4ed8' : 'var(--color-dark)' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(editForm.gstIncluded)}
                    onChange={e => setEditForm(f => ({
                      ...f,
                      gstIncluded: e.target.checked,
                      gstRate: e.target.checked ? (f.gstRate || 18) : 0,
                    }))}
                    style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                  />
                  Selling Price Includes GST
                </label>

                {editForm.gstIncluded && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#1e40af' }}>GST Slab:</span>
                    {GST_SLABS.map((slab) => (
                      <button
                        key={slab}
                        type="button"
                        onClick={() => setEditForm(f => ({ ...f, gstRate: slab }))}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 7,
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          border: Number(editForm.gstRate) === slab ? '1.5px solid #2563eb' : '1px solid var(--color-border)',
                          background: Number(editForm.gstRate) === slab ? '#2563eb' : '#fff',
                          color: Number(editForm.gstRate) === slab ? '#fff' : 'var(--color-dark)',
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
                  <div style={{ marginTop: 8, fontSize: '0.75rem', color: '#1e3a8a', fontWeight: 600 }}>
                    Base: ₹{b.taxable.toFixed(2)} + CGST ({rate / 2}%): ₹{b.cgst.toFixed(2)} + SGST ({rate / 2}%): ₹{b.sgst.toFixed(2)} = ₹{price.toFixed(2)} (Incl.)
                  </div>
                );
              })()}
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label className="input-label">Description</label>
              <textarea className="input-field" rows={2} value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} style={{ resize: 'vertical' }} />
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <ImageUploadInput
                value={editForm.imageUrl}
                onChange={(url) => setEditForm(f => ({ ...f, imageUrl: url }))}
                label="Product Image (Cloudinary)"
                helperText="Upload to Cloudinary: Tap 'Take Photo' to open camera directly, or choose from gallery."
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* Stock Management / Quick Restock (Hidden for Indigenous products) */}
      {!product.isIndigenous && (
        <div className="glass-card" style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: addingStock ? 16 : 0 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>Stock Management</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--color-ash)', marginTop: 2 }}>
              Current stock: <strong style={{ color: 'var(--color-dark)' }}>{product.totalStock} {product.unit}</strong> · Cost: <strong>{fmt(currentPurchasePrice)}</strong>
            </div>
          </div>
          <button className="btn-primary" style={{ padding: '8px 16px', fontSize: '0.8rem', gap: 6 }} onClick={() => setAddingStock(a => !a)}>
            <Plus size={14} /> Add Stock / Restock
          </button>
        </div>

        {/* Restock Form */}
        {addingStock && (
          <motion.div style={{ background: 'rgba(101,163,13,0.05)', border: '1px solid rgba(101,163,13,0.2)', borderRadius: 10, padding: 20, marginTop: 12 }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 14, color: 'var(--color-lime-dark)' }}>Add Stock & Update Purchase Price</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
              <div>
                <label className="input-label">Quantity to Add *</label>
                <input className="input-field" type="number" min="1" placeholder="e.g. 10"
                  value={restockForm.quantity} onChange={e => setRestockForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
              <div>
                <label className="input-label">New Purchase Price / Unit (₹)</label>
                <input className="input-field" type="number" min="0" step="0.01" placeholder={String(currentPurchasePrice)}
                  value={restockForm.purchasePrice} onChange={e => setRestockForm(f => ({ ...f, purchasePrice: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button onClick={handleRestock} className="btn-primary" style={{ padding: '9px 20px', fontSize: '0.85rem' }}>Save Stock</button>
              <button onClick={() => setAddingStock(false)} className="btn-ghost">Cancel</button>
            </div>
          </motion.div>
        )}
        </div>
      )}

      {/* Purchase History (Hidden for Indigenous products) */}
      {!product.isIndigenous && (
        <div className="glass-card" style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ fontWeight: 700, marginBottom: 20 }}>Purchase History (Stock In) for {product.name}</div>
        {purchaseHistory.length === 0 ? (
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>No purchases recorded for this product yet.</p>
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
                    <td style={{ color: '#2563eb', fontWeight: 600 }}>{fmt(pur.totalCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      )}

      {/* Sales History */}
      <div className="glass-card" style={{ padding: 24, marginBottom: 40 }}>
        <div style={{ fontWeight: 700, marginBottom: 20 }}>Sales History (Stock Out) for {product.name}</div>
        {salesHistory.length === 0 ? (
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>No sales recorded for this product yet.</p>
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
              {salesHistory.map(sale => (
                <tr key={sale.saleId}>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-ash)' }}>{new Date(sale.saleDate).toLocaleDateString('en-IN')}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--color-lime-dark)' }}>{sale.invoiceNumber}</td>
                  <td>{sale.customerName || 'Walk-in'}</td>
                  <td style={{ fontWeight: 700 }}>{sale.quantity}</td>
                  <td>{fmt(sale.sellingPrice * sale.quantity)}</td>
                  <td style={{ color: sale.profit > 0 ? '#4ade80' : '#f87171', fontWeight: 600 }}>{fmt(sale.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}
