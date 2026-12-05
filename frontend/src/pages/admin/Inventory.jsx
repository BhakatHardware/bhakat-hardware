import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, Search, Package, Edit, Trash2, MapPin } from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';

const CATEGORIES = ['All', 'General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export default function Inventory() {
  const { openImage } = useImageModal();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [total, setTotal] = useState(0);

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const params = {};
      if (search) params.search = search;
      if (category !== 'All') params.category = category;
      const res = await axios.get('/api/products', { params });
      setProducts(res.data.products || []);
      setTotal(res.data.total || 0);
    } catch {
      toast.error('Failed to load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchProducts, 150);
    return () => clearTimeout(t);
  }, [search, category]);

  const handleDelete = async (id, name, e) => {
    e?.stopPropagation();
    if (!confirm(`Delete "${name}"?`)) return;
    try {
      await axios.delete(`/api/products/${id}`);
      toast.success('Product deleted.');
      fetchProducts();
    } catch {
      toast.error('Failed to delete.');
    }
  };

  const stockBadge = (p) => {
    if (p.isIndigenous) {
      return (
        <span className="badge" style={{ background: '#ede9fe', color: '#6d28d9' }}>
          Indigenous
        </span>
      );
    }
    const qty = p.totalStock;
    if (qty <= 0) return <span className="badge badge-red">Out of Stock</span>;
    if (qty <= 5) return <span className="badge badge-gold">Low Stock</span>;
    return <span className="badge badge-green">In Stock</span>;
  };

  return (
    <div className="w-full max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-lime-dark)', background: 'rgba(101,163,13,0.1)', padding: '4px 10px', borderRadius: 999, marginBottom: 8 }}>
            <Package size={13} /> Current Stock in Hand
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold" style={{ marginBottom: 2 }}>Inventory</h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem' }}>{total} products across all categories</p>
        </div>

        <div className="grid grid-cols-2 sm:flex gap-2.5 w-full sm:w-auto">
          <Link to="/admin/purchases/new" className="btn-outline justify-center text-xs sm:text-sm" style={{ padding: '10px 14px' }}>
            + Purchase
          </Link>
          <Link to="/admin/inventory/add" className="btn-primary justify-center text-xs sm:text-sm" style={{ padding: '10px 16px' }}>
            <Plus size={16} /> Add Product
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-ash)' }} />
          <input
            className="input-field"
            style={{ paddingLeft: 38 }}
            placeholder="Search products, SKU, size, location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input-field w-full sm:w-52"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c} style={{ background: '#ffffff' }}>{c}</option>
          ))}
        </select>
      </div>

      {/* MOBILE VIEW: Clean Responsive Cards (zero horizontal scroll) */}
      <div className="block md:hidden space-y-3">
        {loading &&
          Array(4).fill(0).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 150, borderRadius: 14 }} />
          ))}

        {!loading && products.length === 0 && (
          <div className="glass-card p-8 text-center" style={{ color: 'var(--color-ash)' }}>
            <Package size={38} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
            <p className="text-sm mb-2">No products found.</p>
            <Link to="/admin/inventory/add" style={{ color: 'var(--color-lime-dark)', fontWeight: 600, fontSize: '0.85rem' }}>
              + Add your first product
            </Link>
          </div>
        )}

        {!loading &&
          products.map((p) => (
            <motion.div
              key={p._id}
              className="glass-card p-4"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => navigate(`/admin/inventory/${p._id}`)}
              style={{ cursor: 'pointer', borderRadius: 14 }}
            >
              {/* Top Row: Image, Name, Status */}
              <div className="flex items-start gap-3 mb-3">
                {p.imageUrl ? (
                  <img
                    src={getImageUrl(p.imageUrl)}
                    alt={p.name}
                    onError={handleImageError}
                    onClick={(e) => {
                      e.stopPropagation();
                      openImage(getImageUrl(p.imageUrl), p.name, `${p.category || ''} • SKU: ${p.sku || 'N/A'}`);
                    }}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 10,
                      objectFit: 'cover',
                      flexShrink: 0,
                      border: '1px solid var(--color-border)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 10,
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Package size={20} color="var(--color-ash)" />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm leading-snug break-words" style={{ color: 'var(--color-dark)', margin: 0 }}>
                      {p.name}
                    </h3>
                    <div className="shrink-0">{stockBadge(p)}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className="badge badge-blue" style={{ fontSize: '0.65rem', padding: '2px 7px' }}>
                      {p.category}
                    </span>
                    {p.size && p.size.trim() !== '1' && (
                      <span className="badge badge-gray" style={{ fontSize: '0.65rem', padding: '2px 7px' }}>
                        {p.size}
                      </span>
                    )}
                    {p.sku && (
                      <span style={{ fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--color-ash)' }}>
                        {p.sku}
                      </span>
                    )}
                    {p.location && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          fontSize: '0.68rem',
                          color: 'var(--color-lime-dark)',
                          fontWeight: 600,
                          background: 'rgba(101,163,13,0.1)',
                          padding: '2px 7px',
                          borderRadius: 999,
                        }}
                      >
                        <MapPin size={10} /> {p.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Middle Row: 3-column Stock / Purchase / Selling Grid */}
              <div
                className="grid grid-cols-3 gap-2 p-2.5 rounded-xl mb-3"
                style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
              >
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-ash)', fontWeight: 600 }}>STOCK</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, color: p.isIndigenous ? '#6d28d9' : 'var(--color-dark)' }}>
                    {p.isIndigenous ? 'No Limit' : p.totalStock}{' '}
                    <span style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--color-ash)' }}>({p.unit})</span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-ash)', fontWeight: 600 }}>PURCHASE</div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--color-dark-muted)' }}>
                    {p.isIndigenous ? '—' : fmt(p.purchasePrice ?? p.avgPurchasePrice)}
                  </div>
                </div>
                <div className="text-right">
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-ash)', fontWeight: 600 }}>RATE / {p.unit}</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--color-lime-dark)' }}>
                    {fmt(p.sellingPrice)}
                  </div>
                  {p.gstIncluded && p.gstRate > 0 && (
                    <div style={{ fontSize: '0.62rem', color: '#2563eb', fontWeight: 700 }}>
                      Incl. {p.gstRate}% GST
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Row: Action Buttons */}
              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <Link
                  to={`/admin/inventory/${p._id}`}
                  className="btn-outline flex-1 justify-center"
                  style={{ padding: '7px 10px', fontSize: '0.78rem', gap: 6 }}
                >
                  <Edit size={13} /> View / Edit
                </Link>
                <button
                  type="button"
                  onClick={(e) => handleDelete(p._id, p.name, e)}
                  className="btn-ghost"
                  style={{ padding: '7px 12px', fontSize: '0.78rem', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8 }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </motion.div>
          ))}
      </div>

      {/* DESKTOP VIEW: Full Table */}
      <motion.div className="glass-card hidden md:block" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Category</th>
                <th>Unit & Size</th>
                <th>Stock</th>
                <th>Purchase Price</th>
                <th>Selling Price</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array(5).fill(0).map((_, i) => (
                  <tr key={i}>
                    {Array(9).fill(0).map((_, j) => (
                      <td key={j}><div className="skeleton" style={{ height: 16, width: '80%' }} /></td>
                    ))}
                  </tr>
                ))}

              {!loading && products.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 60, color: 'var(--color-ash)' }}>
                    <Package size={40} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                    No products found. <Link to="/admin/inventory/add" style={{ color: 'var(--color-lime-dark)' }}>Add your first product.</Link>
                  </td>
                </tr>
              )}

              {!loading &&
                products.map((p) => (
                  <tr key={p._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/admin/inventory/${p._id}`)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {p.imageUrl ? (
                          <div
                            style={{ position: 'relative', width: 38, height: 38, flexShrink: 0 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              openImage(getImageUrl(p.imageUrl), p.name, `${p.category || ''} • SKU: ${p.sku || 'N/A'}`);
                            }}
                            title="Click to view full image"
                          >
                            <img
                              src={getImageUrl(p.imageUrl)}
                              alt={p.name}
                              onError={handleImageError}
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 6,
                                objectFit: 'cover',
                                cursor: 'zoom-in',
                                border: '1px solid var(--color-border)',
                                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                              }}
                              onMouseOver={(e) => {
                                e.currentTarget.style.transform = 'scale(1.12)';
                                e.currentTarget.style.boxShadow = '0 4px 10px rgba(0,0,0,0.15)';
                              }}
                              onMouseOut={(e) => {
                                e.currentTarget.style.transform = 'scale(1)';
                                e.currentTarget.style.boxShadow = 'none';
                              }}
                            />
                          </div>
                        ) : (
                          <div style={{ width: 38, height: 38, borderRadius: 6, background: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <Package size={16} color="var(--color-ash)" />
                          </div>
                        )}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                            <span style={{ color: 'var(--color-dark)', fontWeight: 600, fontSize: '0.875rem' }}>{p.name}</span>
                            {p.location && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', color: 'var(--color-lime-dark)', fontWeight: 600, background: 'rgba(101,163,13,0.1)', padding: '1px 7px', borderRadius: 999 }}>
                                <MapPin size={10} /> {p.location}
                              </span>
                            )}
                          </div>
                          {p.description && <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 2 }}>{p.description.slice(0, 50)}{p.description.length > 50 ? '...' : ''}</div>}
                        </div>
                      </div>
                    </td>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--color-ash)' }}>{p.sku}</span></td>
                    <td><span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>{p.category}</span></td>
                    <td>
                      <span className="badge badge-gray" style={{ fontSize: '0.72rem', fontWeight: 700 }}>{p.unit}</span>
                      {p.size && p.size.trim() !== '1' && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginLeft: 6 }}>
                          {p.size}
                        </span>
                      )}
                    </td>
                    <td style={{ fontWeight: 700, color: p.isIndigenous ? '#6d28d9' : undefined }}>
                      {p.isIndigenous ? 'No Limit' : p.totalStock}
                    </td>
                    <td style={{ color: 'var(--color-ash)', fontSize: '0.85rem' }}>
                      {p.isIndigenous ? '—' : fmt(p.purchasePrice ?? p.avgPurchasePrice)}
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--color-lime-dark)' }}>
                      <div>{fmt(p.sellingPrice)}</div>
                      {p.gstIncluded && p.gstRate > 0 && (
                        <div style={{ fontSize: '0.68rem', color: '#2563eb', fontWeight: 700 }}>
                          Incl. {p.gstRate}% GST
                        </div>
                      )}
                    </td>
                    <td>{stockBadge(p)}</td>
                    <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Link
                          to={`/admin/inventory/${p._id}`}
                          className="btn-outline"
                          style={{ padding: '5px 10px', fontSize: '0.75rem', gap: 4 }}
                        >
                          <Edit size={13} /> Edit
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => handleDelete(p._id, p.name, e)}
                          className="btn-ghost"
                          style={{ padding: 6, color: '#ef4444' }}
                          title="Delete product"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </motion.div>
    </div>
  );
}
