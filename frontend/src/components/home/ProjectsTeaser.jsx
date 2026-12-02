import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Building2, MapPin, ArrowRight, Layers, Calendar } from 'lucide-react';
import { getImageUrl, handleImageError } from '../../utils/imageHelper';
import { useImageModal } from '../../context/ImageModalContext';

export default function ProjectsTeaser() {
  const { openImage } = useImageModal();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get('/api/projects')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        // Prioritize featured projects first, show up to 3
        const sorted = [...list].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
        setProjects(sorted.slice(0, 3));
      })
      .catch(() => setProjects([]))
      .finally(() => setLoading(false));
  }, []);

  if (!loading && projects.length === 0) {
    return null;
  }

  return (
    <section className="py-20 md:py-28 bg-white border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 gap-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-500 bg-slate-100 px-3 py-1 rounded-md mb-3">
              Landmark Portfolio
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              Supplying Midnapore's Most Ambitious Structures
            </h2>
          </div>
          <Link
            to="/projects"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 hover:text-lime-700 transition-colors group shrink-0"
          >
            <span>Explore All Projects</span>
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* Projects Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {Array(3).fill(0).map((_, i) => (
              <div key={i} className="skeleton rounded-2xl" style={{ height: 280 }} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {projects.map((proj, idx) => (
              <motion.div
                key={proj._id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-50px' }}
                transition={{ duration: 0.5, delay: idx * 0.1 }}
                className="rounded-2xl transition-all duration-300 flex flex-col justify-between overflow-hidden"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid #e2e8f0',
                  borderRadius: '16px',
                  boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.04)',
                }}
              >
                {proj.imageUrl && (
                  <div
                    className="w-full h-44 overflow-hidden cursor-zoom-in bg-slate-100"
                    onClick={() => openImage(getImageUrl(proj.imageUrl), proj.title, `${proj.category || ''} • ${proj.location || ''}`)}
                    title="Click to enlarge"
                  >
                    <img
                      src={getImageUrl(proj.imageUrl)}
                      alt={proj.title}
                      onError={handleImageError}
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                )}

                <div style={{ padding: '24px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      {!proj.imageUrl && (
                        <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow-2xs">
                          <Building2 size={20} />
                        </div>
                      )}
                      {proj.category && (
                        <span className="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-full shadow-2xs">
                          {proj.category}
                        </span>
                      )}
                      {proj.completionYear && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <Calendar size={12} /> {proj.completionYear}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-bold text-slate-900 mb-2">
                      {proj.title}
                    </h3>

                    {proj.location && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-4">
                        <MapPin size={13} className="text-slate-400" />
                        <span>{proj.location}</span>
                      </div>
                    )}

                    {proj.description && (
                      <p className="text-xs text-slate-500 leading-relaxed mb-4">
                        {proj.description}
                      </p>
                    )}
                  </div>

                  {proj.materials && proj.materials.length > 0 && (
                    <div className="pt-4 border-t border-slate-200/80">
                      <div className="flex items-start gap-2 text-xs text-slate-600">
                        <Layers size={14} className="text-lime-600 shrink-0 mt-0.5" />
                        <span className="font-medium">{proj.materials.join(', ')}</span>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}

      </div>
    </section>
  );
}
