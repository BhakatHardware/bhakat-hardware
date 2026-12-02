import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ArrowRight, Package } from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';

const TAG_STYLE = {
  Exclusive: 'bg-lime-100 text-lime-800 border-lime-200',
  Premium: 'bg-blue-50 text-blue-700 border-blue-200',
  Local: 'bg-slate-100 text-slate-700 border-slate-200',
  Imported: 'bg-purple-50 text-purple-800 border-purple-200',
};

export default function MaterialHighlights() {
  const { openImage } = useImageModal();
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get('/api/materials')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        // Prioritize featured materials first, show up to 6
        const sorted = [...list].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
        setMaterials(sorted.slice(0, 6));
      })
      .catch(() => setMaterials([]))
      .finally(() => setLoading(false));
  }, []);

  if (!loading && materials.length === 0) {
    return null;
  }

  return (
    <section className="py-20 md:py-28 bg-[var(--color-surface)] border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 gap-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-lime-800 bg-lime-100/80 px-3 py-1 rounded-md mb-3">
              Direct Supply Portfolio
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              Materials Engineered for Modern Buildings
            </h2>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 hover:text-lime-700 transition-colors group shrink-0"
          >
            <span>View Full Materials Catalog</span>
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {Array(3).fill(0).map((_, i) => (
              <div key={i} className="skeleton rounded-2xl" style={{ height: 320 }} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {materials.map((item, idx) => {
              const waMsg = `Hello Bhakat Hardware, I want to inquire about ${item.name}${item.brand ? ` (${item.brand})` : ''}.`;
              const waUrl = `https://wa.me/919153760277?text=${encodeURIComponent(waMsg)}`;
              const tagClass = TAG_STYLE[item.tag] || 'bg-slate-100 text-slate-700 border-slate-200';

              return (
                <motion.article
                  key={item._id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-50px' }}
                  transition={{ duration: 0.5, delay: idx * 0.08 }}
                  className="rounded-2xl transition-all duration-300 flex flex-col justify-between group"
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '16px',
                    padding: '24px',
                    boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.06)',
                  }}
                >
                  <div>
                    {/* Image or Icon */}
                    {item.imageUrl ? (
                      <div
                        className="w-full h-44 rounded-xl overflow-hidden mb-5 bg-slate-50 cursor-zoom-in relative"
                        onClick={() => openImage(getImageUrl(item.imageUrl), item.name, `${item.category || ''} • ${item.brand || ''}`)}
                        title="Click to enlarge"
                      >
                        <img
                          src={getImageUrl(item.imageUrl)}
                          alt={item.name}
                          onError={handleImageError}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {item.tag && (
                          <span className={`absolute top-3 right-3 text-[11px] font-bold tracking-wide uppercase px-2.5 py-1 rounded-full border ${tagClass}`}>
                            {item.tag}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between mb-6">
                        <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 text-slate-800 flex items-center justify-center group-hover:bg-slate-900 group-hover:text-lime-400 transition-colors">
                          <Package size={22} />
                        </div>
                        {item.tag && (
                          <span className={`text-[11px] font-bold tracking-wide uppercase px-2.5 py-1 rounded-full border ${tagClass}`}>
                            {item.tag}
                          </span>
                        )}
                      </div>
                    )}

                    {item.category && (
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        {item.category}
                      </div>
                    )}
                    <h3 className="font-display text-xl font-bold text-slate-900 mb-1">
                      {item.name}
                    </h3>
                    {item.brand && (
                      <div className="text-xs font-semibold text-lime-700 mb-4">
                        {item.brand}
                      </div>
                    )}

                    {item.description && (
                      <p className="text-sm text-slate-500 leading-relaxed mb-6 font-normal">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {/* Bottom Action Buttons */}
                  <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 text-center py-2.5 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-lime-500 hover:text-slate-950 transition-colors"
                    >
                      Inquire Rate
                    </a>
                    <Link
                      to="/products"
                      className="py-2.5 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors"
                    >
                      Catalog
                    </Link>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}

      </div>
    </section>
  );
}
