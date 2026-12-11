import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Package, DollarSign } from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';
import ImageUploadInput from '../../components/common/ImageUploadInput';
import { PRODUCT_UNITS, GST_SLABS, calcInclusiveGst } from '../../utils/units';

const CATEGORIES = ['General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];

export default function AddProduct() {
  const { openImage } = useImageModal();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'General Hardware',
    subCategory: '',
    size: '',
    unit: 'pcs',
    location: '',
    isIndigenous: false,
    purchasePrice: '',
    sellingPrice: '',
    gstIncluded: false,
    gstRate: 18,
    totalStock: '',
    description: '',
    imageUrl: '',
  });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const toggleIndigenous = (checked) => {
    setForm((f) => ({
      ...f,
      isIndigenous: checked,
      unit: checked ? 'kg' : f.unit,
      purchasePrice: checked ? '' : f.purchasePrice,
      totalStock: checked ? '' : f.totalStock,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Product name is required.');
    if (!form.unit.trim()) return toast.error('Product unit is required.');
    setLoading(true);
    try {
      await axios.post('/api/products', {
        ...form,
        isIndigenous: Boolean(form.isIndigenous),
        purchasePrice: form.isIndigenous ? 0 : form.purchasePrice ? Number(form.purchasePrice) : 0,
        sellingPrice: form.sellingPrice ? Number(form.sellingPrice) : 0,
        gstIncluded: Boolean(form.gstIncluded),
        gstRate: form.gstIncluded ? Number(form.gstRate || 18) : 0,
        totalStock: form.isIndigenous ? 0 : form.totalStock ? Number(form.totalStock) : 0,
      });
      toast.success('Product added to inventory!');
      navigate('/admin/inventory');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add product.');
    } finally { setLoading(false); }
  };

  return (
    <div style={{ maxWidth: 720 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 28 }}>
        <button onClick={() => navigate(-1)} className="btn-ghost" style={{ padding: 8 }}>
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="font-display" style={{ fontSize: '1.5rem', fontWeight: 800 }}>Add New Product</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>Only name and unit are required. Prices and stock can be set now or updated anytime.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {/* Product Basic Info */}
        <motion.div className="glass-card" style={{ padding: 28, marginBottom: 20 }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
            <Package size={18} color="var(--color-lime-dark)" />
            <span style={{ fontWeight: 700 }}>Basic Information</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div style={{ gridColumn: '1/-1' }}>
              <label className="input-label">Product Name *</label>
              <input className="input-field" placeholder="e.g., PVC Pipe 1 inch" value={form.name} onChange={e => set('name', e.target.value)} required />
            </div>

            {/* Indigenous / Manufacturing Type Toggle */}
            <div
              style={{
                gridColumn: '1/-1',
                padding: '12px 14px',
                borderRadius: 10,
                background: form.isIndigenous ? 'rgba(139, 92, 246, 0.08)' : 'var(--color-surface)',
                border: form.isIndigenous ? '1.5px solid rgba(139, 92, 246, 0.45)' : '1px solid var(--color-border)',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.isIndigenous)}
                  onChange={(e) => toggleIndigenous(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: form.isIndigenous ? '#6d28d9' : 'var(--color-dark)' }}>
                    Indigenous / Self-Manufactured Item (No Stock or Purchase)
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 2 }}>
                    Check this for items made in-house. Defaults unit to <b>kg</b>, skips purchase/stock tracking, and sells directly by rate × quantity.
                  </div>
                </div>
              </label>
            </div>

            <div>
              <label className="input-label">Category</label>
              <select className="input-field" value={form.category} onChange={e => set('category', e.target.value)}>
                {CATEGORIES.map(c => <option key={c} value={c} style={{ background: '#ffffff' }}>{c}</option>)}
              </select>
            </div>

            <div>
              <label className="input-label">Sub-Category</label>
              <input className="input-field" placeholder="e.g., PVC Pipes, TMT Steel" value={form.subCategory} onChange={e => set('subCategory', e.target.value)} />
            </div>

            <div>
              <label className="input-label">Quantity Sold In (Unit) *</label>
              <select className="input-field" value={form.unit} onChange={e => set('unit', e.target.value)} required>
                {PRODUCT_UNITS.map(u => <option key={u.value} value={u.value} style={{ background: '#ffffff' }}>{u.label}</option>)}
              </select>
              {(form.unit === 'sqft' || form.unit === 'cft' || form.unit === 'cbm') && (
                <div style={{ fontSize: '0.72rem', color: 'var(--color-lime-dark)', marginTop: 4, fontWeight: 600 }}>
                  {form.unit === 'sqft'
                    ? 'Tip: On Sale screen, enter Length × Width (e.g. 4ft × 3ft) to auto-multiply by this rate!'
                    : form.unit === 'cft'
                    ? 'Tip: On Sale screen, enter Length × Width × Height (or direct CFT) to auto-calculate!'
                    : 'Tip: On Sale & Purchase screens, use CBM ↔ Pieces converter for bulk CBM or loose block pieces!'}
                </div>
              )}
            </div>

            <div>
              <label className="input-label">Size / Measurement (Optional)</label>
              <input className="input-field" placeholder="e.g., 4ft width, 3/4 inch, 10mm (leave blank if none)" value={form.size} onChange={e => set('size', e.target.value)} />
            </div>

            <div>
              <label className="input-label">Location (Optional)</label>
              <input className="input-field" placeholder="e.g., Rack A-2, Godown, Shelf 3" value={form.location} onChange={e => set('location', e.target.value)} />
            </div>

            <div style={{ gridColumn: '1/-1' }}>
              <label className="input-label">Description</label>
              <textarea className="input-field" rows={2} placeholder="Optional product description..." value={form.description} onChange={e => set('description', e.target.value)} style={{ resize: 'vertical' }} />
            </div>

            <div style={{ gridColumn: '1/-1' }}>
              <ImageUploadInput
                value={form.imageUrl}
                onChange={(url) => set('imageUrl', url)}
                label="Product Image"
                helperText="Upload to Cloudinary: Tap 'Take Photo' to open camera directly, or choose from gallery."
              />
            </div>
          </div>
        </motion.div>

        {/* Pricing & Stock */}
        <motion.div className="glass-card" style={{ padding: 28, marginBottom: 24 }}
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <DollarSign size={18} color="var(--color-lime-dark)" />
            <span style={{ fontWeight: 700 }}>
              {form.isIndigenous ? 'Indigenous Rate (Sold by Weight / Qty)' : 'Pricing & Stock (Optional)'}
            </span>
          </div>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.8rem', marginBottom: 20 }}>
            {form.isIndigenous
              ? 'No purchase price or stock count needed for Indigenous products — only enter the selling rate per kg.'
              : 'Set current purchase price, selling price, and opening stock if available.'}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
            {!form.isIndigenous && (
              <div>
                <label className="input-label">Purchase Price / Unit (₹)</label>
                <input className="input-field" type="number" min="0" step="0.01" placeholder="0.00" value={form.purchasePrice} onChange={e => set('purchasePrice', e.target.value)} />
                {form.sellingPrice && form.purchasePrice && Number(form.purchasePrice) > 0 && (
                  <div style={{ fontSize: '0.75rem', color: '#4ade80', marginTop: 4 }}>
                    Margin: ₹{(Number(form.sellingPrice) - Number(form.purchasePrice)).toFixed(2)} ({(((Number(form.sellingPrice) - Number(form.purchasePrice)) / Number(form.purchasePrice)) * 100).toFixed(1)}%)
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="input-label">
                Selling Rate / {form.unit || 'kg'} (₹)
              </label>
              <input className="input-field" type="number" min="0" step="0.01" placeholder="0.00" value={form.sellingPrice} onChange={e => set('sellingPrice', e.target.value)} />
            </div>

            {!form.isIndigenous && (
              <div>
                <label className="input-label">Initial Stock Quantity</label>
                <input className="input-field" type="number" min="0" placeholder="0" value={form.totalStock} onChange={e => set('totalStock', e.target.value)} />
                {form.purchasePrice && form.totalStock && Number(form.totalStock) > 0 && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>
                    Total cost: ₹{(Number(form.purchasePrice) * Number(form.totalStock)).toLocaleString('en-IN')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* GST Included Tickbox & Slab Selector */}
          <div style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 10,
            background: form.gstIncluded ? 'rgba(37, 99, 235, 0.06)' : 'var(--color-surface)',
            border: form.gstIncluded ? '1.5px solid rgba(37, 99, 235, 0.3)' : '1px solid var(--color-border)',
          }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: '0.88rem', fontWeight: 700, color: form.gstIncluded ? '#1d4ed8' : 'var(--color-dark)' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.gstIncluded)}
                  onChange={e => setForm(f => ({
                    ...f,
                    gstIncluded: e.target.checked,
                    gstRate: e.target.checked ? (f.gstRate || 18) : 0,
                  }))}
                  style={{ width: 17, height: 17, accentColor: '#2563eb' }}
                />
                Price Includes GST
              </label>

              {form.gstIncluded && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#1e40af' }}>GST Slab:</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {GST_SLABS.map((slab) => (
                      <button
                        key={slab}
                        type="button"
                        onClick={() => set('gstRate', slab)}
                        style={{
                          padding: '5px 12px',
                          borderRadius: 8,
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          border: Number(form.gstRate) === slab ? '1.5px solid #2563eb' : '1px solid var(--color-border)',
                          background: Number(form.gstRate) === slab ? '#2563eb' : '#fff',
                          color: Number(form.gstRate) === slab ? '#fff' : 'var(--color-dark)',
                          cursor: 'pointer',
                        }}
                      >
                        {slab}%
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {form.gstIncluded && (() => {
              const rate = Number(form.gstRate || 18);
              const price = Number(form.sellingPrice || 0);
              const breakup = calcInclusiveGst(price, rate);
              return (
                <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#1e3a8a', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  <span>GST is already inside ₹{price || 0} (not added extra).</span>
                  {price > 0 && (
                    <span style={{ fontWeight: 700 }}>
                      Base: ₹{breakup.taxable.toFixed(2)} + CGST ({rate / 2}%): ₹{breakup.cgst.toFixed(2)} + SGST ({rate / 2}%): ₹{breakup.sgst.toFixed(2)} = ₹{price.toFixed(2)}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
        </motion.div>

        <div style={{ display: 'flex', gap: 12 }}>
          <button type="submit" className="btn-primary" disabled={loading} style={{ padding: '12px 32px' }}>
            {loading ? 'Adding...' : 'Add to Inventory'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => navigate('/admin/inventory')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
