import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Plus, Search, Package, Edit, Trash2, MapPin, X,
  LayoutGrid, List, AlertTriangle, CheckCircle2, Layers
} from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';

const CATEGORIES = ['All', 'General Hardware', 'Plumbing', 'Electrical', 'Paint & Related', 'Construction Materials', 'Tools'];
const STOCK_FILTERS = [
  { value: 'all', label: 'All Stock' },
  { value: 'in', label: 'In Stock' },
  { value: 'low', label: 'Low / Out' },
  { value: 'indigenous', label: 'Indigenous' },
];

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function Inventory() {
  const { openImage } = useImageModal();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [stockFilter, setStockFilter] = useState('all');
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid' (desktop)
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
    const qty = Number(p.totalStock || 0);
    if (qty < 0) return <span className="badge badge-red">Negative ({qty})</span>;
    if (qty === 0) return <span className="badge badge-red">Out of Stock</span>;
    if (qty <= 5) return <span className="badge badge-gold">Low Stock</span>;
    return <span className="badge badge-green">In Stock</span>;
  };

  const filteredProducts = products.filter((p) => {
    if (stockFilter === 'indigenous') return Boolean(p.isIndigenous);
    if (stockFilter === 'low') return !p.isIndigenous && Number(p.totalStock || 0) <= 5;
    if (stockFilter === 'in') return p.isIndigenous || Number(p.totalStock || 0) > 5;
    return true;
  });

  const inStockCount = products.filter((p) => p.isIndigenous || Number(p.totalStock || 0) > 5).length;
  const lowOutCount = products.filter((p) => !p.isIndigenous && Number(p.totalStock || 0) <= 5).length;
  const stockValue = products.reduce(
    (sum, p) => (p.isIndigenous ? sum : sum + Math.max(0, Number(p.totalStock || 0)) * Number(p.purchasePrice ?? p.avgPurchasePrice ?? 0)),
    0
  );

  return (
    <div className="w-full max-w-7xl mx-auto">
      {/* Hero Header */}
      <div
        className="glass-card"
        style={{
          padding: '18px 22px',
          marginBottom: 18,
          background: 'linear-gradient(135deg, #ffffff 0%, #f7fee7 100%)',
          borderLeft: '5px solid #65a30d',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#4d7c0f', background: '#ecfccb', padding: '4px 10px', borderRadius: 999, marginBottom: 6 }}>
            <Package size={12} /> Stock &amp; Catalog
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold" style={{ margin: 0 }}>
            Inventory
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.84rem', margin: '2px 0 0' }}>
            {total} total item{total === 1 ? '' : 's'} · Track stock levels, rack locations, GST slabs &amp; rates
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex gap-2.5 w-full sm:w-auto">
          <Link to="/admin/purchases/new" className="btn-outline justify-center text-xs sm:text-sm" style={{ padding: '10px 14px' }}>
            + Stock Purchase
          </Link>
          <Link to="/admin/inventory/add" className="btn-primary justify-center text-xs sm:text-sm" style={{ padding: '10px 16px' }}>
            <Plus size={16} /> Add Product
          </Link>
        </div>
      </div>

      {/* Summary Stat Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="glass-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#f1f5f9', color: 'var(--color-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Layers size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 600 }}>CATALOG ITEMS</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-dark)' }}>{total}</div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 600 }}>HEALTHY STOCK</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#15803d' }}>{inStockCount}</div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#fef3c7', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <AlertTriangle size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-ash)', fontWeight: 600 }}>LOW / OUT OF STOCK</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: lowOutCount > 0 ? '#d97706' : 'var(--color-dark)' }}>{lowOutCount}</div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, background: '#0f172a', color: '#ffffff', border: '1px solid #1e293b' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>STOCK COST VALUE</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#bef264' }}>{fmt(stockValue)}</div>
          </div>
        </div>
      </div>

      {/* Search + Category Pills + View Controls */}
      <div className="glass-card" style={{ padding: 14, marginBottom: 16 }}>
        <div className="flex flex-col md:flex-row gap-3 mb-3">
          <div className="relative flex-1">
            <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#65a30d' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 38, paddingRight: search ? 34 : 12, background: 'var(--color-surface)' }}
              placeholder="Search products by name, SKU, size, or rack location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ash)' }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {STOCK_FILTERS.map((sf) => (
              <button
                key={sf.value}
                type="button"
                onClick={() => setStockFilter(sf.value)}
                style={{
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: stockFilter === sf.value ? '1.5px solid var(--color-dark)' : '1px solid var(--color-border)',
                  background: stockFilter === sf.value ? 'var(--color-dark)' : '#ffffff',
                  color: stockFilter === sf.value ? '#ffffff' : 'var(--color-dark-muted)',
                }}
              >
                {sf.label}
              </button>
            ))}

            {/* Desktop Table / Grid Switch */}
            <div className="hidden md:flex items-center p-0.5 rounded-lg" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: viewMode === 'table' ? '#ffffff' : 'transparent',
                  color: viewMode === 'table' ? 'var(--color-dark)' : 'var(--color-ash)',
                  boxShadow: viewMode === 'table' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                }}
              >
                <List size={14} /> Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: viewMode === 'grid' ? '#ffffff' : 'transparent',
                  color: viewMode === 'grid' ? 'var(--color-dark)' : 'var(--color-ash)',
                  boxShadow: viewMode === 'grid' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                }}
              >
                <LayoutGrid size={14} /> Cards
              </button>
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((c) => {
            const active = category === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  border: active ? '1px solid #65a30d' : '1px solid var(--color-border)',
                  background: active ? '#ecfccb' : 'var(--color-surface)',
                  color: active ? '#3f6212' : 'var(--color-ash)',
                }}
              >
                {c}
              </button>
            );
          })}
        </div>
      </div>

      {/* CARD GRID VIEW (Always shown on mobile, or on desktop when viewMode === 'grid') */}
      <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5' : 'block md:hidden space-y-3'}>
        {loading &&
          Array(6).fill(0).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 170, borderRadius: 14 }} />
          ))}

        {!loading && filteredProducts.length === 0 && (
          <div className="glass-card p-10 text-center col-span-full" style={{ color: 'var(--color-ash)' }}>
            <Package size={40} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
            <p className="text-sm mb-2">No products match this filter.</p>
            <Link to="/admin/inventory/add" style={{ color: 'var(--color-lime-dark)', fontWeight: 700, fontSize: '0.85rem' }}>
              + Add a new product
            </Link>
          </div>
        )}

        {!loading &&
          filteredProducts.map((p) => (
            <motion.div
              key={p._id}
              className="glass-card p-4 flex flex-col justify-between"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => navigate(`/admin/inventory/${p._id}`)}
              style={{
                cursor: 'pointer',
                borderRadius: 14,
                borderTop: p.isIndigenous
                  ? '3px solid #7c3aed'
                  : p.totalStock <= 0
                  ? '3px solid #ef4444'
                  : p.totalStock <= 5
                  ? '3px solid #f59e0b'
                  : '3px solid #65a30d',
              }}
            >
              <div>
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
                        width: 54,
                        height: 54,
                        borderRadius: 10,
                        objectFit: 'cover',
                        flexShrink: 0,
                        border: '1px solid var(--color-border)',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: 10,
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Package size={22} color="var(--color-ash)" />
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
                      <span className="badge badge-blue" style={{ fontSize: '0.64rem', padding: '2px 7px' }}>
                        {p.category}
                      </span>
                      {p.size && p.size.trim() !== '1' && (
                        <span className="badge badge-gray" style={{ fontSize: '0.64rem', padding: '2px 7px' }}>
                          {p.size}
                        </span>
                      )}
                      {p.sku && (
                        <span style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--color-ash)' }}>
                          {p.sku}
                        </span>
                      )}
                      {p.location && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            fontSize: '0.66rem',
                            color: '#4d7c0f',
                            fontWeight: 700,
                            background: '#ecfccb',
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

                <div
                  className="grid grid-cols-3 gap-2 p-2.5 rounded-xl mb-3"
                  style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
                >
                  <div>
                    <div style={{ fontSize: '0.64rem', color: 'var(--color-ash)', fontWeight: 700 }}>STOCK</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 800, color: p.isIndigenous ? '#6d28d9' : Number(p.totalStock) < 0 ? '#dc2626' : 'var(--color-dark)' }}>
                      {p.isIndigenous ? 'No Limit' : p.totalStock}{' '}
                      <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'var(--color-ash)' }}>({p.unit})</span>
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.64rem', color: 'var(--color-ash)', fontWeight: 700 }}>PURCHASE</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--color-dark-muted)' }}>
                      {p.isIndigenous ? '—' : fmt(p.purchasePrice ?? p.avgPurchasePrice)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div style={{ fontSize: '0.64rem', color: 'var(--color-ash)', fontWeight: 700 }}>RATE / {p.unit}</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#4d7c0f' }}>
                      {fmt(p.sellingPrice)}
                    </div>
                    {p.gstIncluded && p.gstRate > 0 && (
                      <div style={{ fontSize: '0.62rem', color: '#2563eb', fontWeight: 700 }}>
                        Incl. {p.gstRate}% GST
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <Link
                  to={`/admin/inventory/${p._id}`}
                  className="btn-outline flex-1 justify-center"
                  style={{ padding: '7px 10px', fontSize: '0.78rem', gap: 5 }}
                >
                  View
                </Link>
                <Link
                  to={`/admin/inventory/${p._id}?edit=1`}
                  className="btn-primary flex-1 justify-center"
                  style={{ padding: '7px 10px', fontSize: '0.78rem', gap: 5 }}
                >
                  <Edit size={13} /> Edit
                </Link>
                <button
                  type="button"
                  onClick={(e) => handleDelete(p._id, p.name, e)}
                  className="btn-ghost"
                  style={{ padding: '7px 10px', fontSize: '0.78rem', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8 }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </motion.div>
          ))}
      </div>

      {/* DESKTOP TABLE VIEW */}
      {viewMode === 'table' && (
        <motion.div className="glass-card hidden md:block" style={{ overflow: 'hidden' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Unit &amp; Size</th>
                  <th>Stock</th>
                  <th>Cost Price</th>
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

                {!loading && filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 60, color: 'var(--color-ash)' }}>
                      <Package size={40} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
                      No products found. <Link to="/admin/inventory/add" style={{ color: 'var(--color-lime-dark)' }}>Add your first product.</Link>
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredProducts.map((p) => (
                    <tr key={p._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/admin/inventory/${p._id}`)}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          {p.imageUrl ? (
                            <div
                              style={{ position: 'relative', width: 40, height: 40, flexShrink: 0 }}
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
                                  width: 40,
                                  height: 40,
                                  borderRadius: 8,
                                  objectFit: 'cover',
                                  cursor: 'zoom-in',
                                  border: '1px solid var(--color-border)',
                                }}
                              />
                            </div>
                          ) : (
                            <div style={{ width: 40, height: 40, borderRadius: 8, background: 'var(--color-surface)', border: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <Package size={16} color="var(--color-ash)" />
                            </div>
                          )}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                              <span style={{ color: 'var(--color-dark)', fontWeight: 700, fontSize: '0.88rem' }}>{p.name}</span>
                              {p.location && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', color: '#4d7c0f', fontWeight: 700, background: '#ecfccb', padding: '1px 7px', borderRadius: 999 }}>
                                  <MapPin size={10} /> {p.location}
                                </span>
                              )}
                            </div>
                            {p.description && <div style={{ fontSize: '0.74rem', color: 'var(--color-ash)', marginTop: 2 }}>{p.description.slice(0, 52)}{p.description.length > 52 ? '...' : ''}</div>}
                          </div>
                        </div>
                      </td>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: 'var(--color-ash)' }}>{p.sku}</span></td>
                      <td><span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>{p.category}</span></td>
                      <td>
                        <span className="badge badge-gray" style={{ fontSize: '0.72rem', fontWeight: 700 }}>{p.unit}</span>
                        {p.size && p.size.trim() !== '1' && (
                          <span style={{ fontSize: '0.74rem', color: 'var(--color-ash)', marginLeft: 6 }}>
                            {p.size}
                          </span>
                        )}
                      </td>
                      <td style={{ fontWeight: 800, color: p.isIndigenous ? '#6d28d9' : Number(p.totalStock) < 0 ? '#dc2626' : undefined }}>
                        {p.isIndigenous ? 'No Limit' : p.totalStock}
                      </td>
                      <td style={{ color: 'var(--color-ash)', fontSize: '0.85rem' }}>
                        {p.isIndigenous ? '—' : fmt(p.purchasePrice ?? p.avgPurchasePrice)}
                      </td>
                      <td style={{ fontWeight: 800, color: '#4d7c0f' }}>
                        <div>{fmt(p.sellingPrice)}</div>
                        {p.gstIncluded && p.gstRate > 0 && (
                          <div style={{ fontSize: '0.66rem', color: '#2563eb', fontWeight: 700 }}>
                            Incl. {p.gstRate}% GST
                          </div>
                        )}
                      </td>
                      <td>{stockBadge(p)}</td>
                      <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Link
                            to={`/admin/inventory/${p._id}?edit=1`}
                            className="btn-outline"
                            style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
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
      )}
    </div>
  );
}
