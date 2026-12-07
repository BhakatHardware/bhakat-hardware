import { useState, useEffect, Fragment } from 'react';
import { Helmet } from 'react-helmet-async';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Cloud, RefreshCw, UploadCloud, DownloadCloud, CheckCircle2,
  AlertCircle, HardDrive, Wifi, Clock, Image as ImageIcon,
  Package, ShoppingCart, NotebookTabs, Layers, FolderKanban, ShieldCheck, Truck, Wallet,
  GitCompare, ChevronDown, ChevronUp, ArrowRightLeft
} from 'lucide-react';

const COLLECTION_ICONS = {
  products: Package,
  purchases: Truck,
  sales: ShoppingCart,
  debts: NotebookTabs,
  cashflows: Wallet,
  materials: Layers,
  projects: FolderKanban,
};

export default function CloudSync() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [diffData, setDiffData] = useState(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState('');
  const [expandedCols, setExpandedCols] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [syncType, setSyncType] = useState(null);
  const [syncResult, setSyncResult] = useState(null);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/sync/status');
      setStatus(res.data);
    } catch {
      toast.error('Failed to load sync status.');
    } finally {
      setLoading(false);
    }
  };

  const fetchCompare = async (showToast = false) => {
    setDiffLoading(true);
    setDiffError('');
    try {
      const res = await axios.get('/api/sync/compare', { timeout: 30000 });
      setDiffData(res.data);
      // Auto-expand first collection with differences for instant visibility
      const firstDiffCol = Object.entries(res.data?.collections || {}).find(([, c]) => !c.inSync)?.[0];
      if (firstDiffCol) {
        setExpandedCols((prev) => (Object.keys(prev).length === 0 ? { [firstDiffCol]: true } : prev));
      }
      if (showToast) toast.success('Comparison refreshed!');
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Cloud unreachable';
      setDiffError(msg);
      if (showToast) toast.error('Could not compare with Cloud right now.');
    } finally {
      setDiffLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchCompare(false);
  }, []);

  const handleSync = async (endpoint, typeLabel) => {
    setSyncing(true);
    setSyncType(typeLabel);
    setSyncResult(null);

    const toastId = toast.loading(`Starting ${typeLabel}... Please keep internet connected.`);
    try {
      const res = await axios.post(`/api/sync/${endpoint}`, {}, { timeout: 120000 });
      setSyncResult(res.data);
      toast.success(res.data.message || `${typeLabel} completed!`, { id: toastId });
      fetchStatus();
      fetchCompare(false);
    } catch (err) {
      const errMsg =
        err.response?.data?.message ||
        (!err.response
          ? 'Could not reach the backend server or the connection was interrupted mid-sync. Make sure the backend server is running and try again.'
          : 'Sync failed. Please check your internet connection.');
      toast.error(errMsg, { id: toastId });
      setSyncResult({ error: errMsg, details: err.response?.data?.error || (!err.response ? err.message : undefined) });
    } finally {
      setSyncing(false);
    }
  };

  const toggleColExpand = (col) => {
    setExpandedCols((prev) => ({ ...prev, [col]: !prev[col] }));
  };

  const formatDate = (iso) => {
    if (!iso) return 'Never synced yet';
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', width: '100%' }}>
      <Helmet>
        <title>Cloud Sync Center | Bhakat Hardware Admin</title>
        <meta name="description" content="Synchronize shop sales, stock updates, and offline photos with MongoDB Atlas and Cloudinary." />
      </Helmet>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-dark)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Cloud size={28} style={{ color: 'var(--color-lime-dark)' }} />
            Cloud Sync Center
          </h1>
          <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem', marginTop: 2 }}>
            Manage offline store data and push updates to MongoDB Atlas & Cloudinary.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={() => fetchCompare(true)}
            disabled={diffLoading || syncing}
            className="btn-outline"
            style={{ fontSize: '0.84rem', gap: 6, borderRadius: 8, padding: '8px 14px' }}
          >
            <GitCompare size={14} />
            {diffLoading ? 'Comparing...' : 'Check Cloud Diff'}
          </button>
          <button
            onClick={() => {
              fetchStatus();
              fetchCompare(false);
            }}
            disabled={loading || syncing}
            className="btn-ghost"
            style={{ fontSize: '0.85rem', gap: 6, border: '1px solid var(--color-border)', borderRadius: 8, padding: '8px 16px' }}
          >
            <RefreshCw size={14} className={loading || diffLoading ? 'animate-spin' : ''} />
            Refresh Status
          </button>
        </div>
      </div>

      {/* Status Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        {/* Local Engine Status */}
        <div className="glass-card" style={{ padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Database Mode</span>
            <HardDrive size={18} style={{ color: 'var(--color-lime-dark)' }} />
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: status?.isLocal === false ? '#3b82f6' : '#22c55e', display: 'inline-block' }} />
            {status?.isLocal === false ? 'Cloud Server' : 'Local PC (0ms)'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>
            {status?.isLocal === false ? 'Connected directly to Cloud DB' : 'Shop counter & mobile zero-lag'}
          </div>
        </div>

        {/* Cloud Atlas Target */}
        <div className="glass-card" style={{ padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Cloud Target</span>
            <Wifi size={18} style={{ color: 'var(--color-lime-dark)' }} />
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-dark)' }}>
            MongoDB Atlas
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>
            Live for father & online visitors
          </div>
        </div>

        {/* Last Synced */}
        <div className="glass-card" style={{ padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Last Cloud Sync</span>
            <Clock size={18} style={{ color: 'var(--color-lime-dark)' }} />
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-dark)' }}>
            {formatDate(status?.lastSyncedAt)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>
            {status?.lastAction ? `Last action: ${status.lastAction}` : 'Ready to sync'}
          </div>
        </div>

        {/* Pending Photos */}
        <div className="glass-card" style={{ padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Offline Photos</span>
            <ImageIcon size={18} style={{ color: status?.pendingImages > 0 ? '#f59e0b' : 'var(--color-lime-dark)' }} />
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-dark)' }}>
            {status?.pendingImages ?? 0} Pending
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)', marginTop: 4 }}>
            {status?.pendingImages > 0 ? 'Will upload to Cloudinary on push' : 'All photos synced to Cloudinary'}
          </div>
        </div>
      </div>

      {/* Main Action Banner */}
      <div
        className="glass-card"
        style={{
          padding: 28,
          borderRadius: 16,
          background: 'linear-gradient(135deg, #ffffff, var(--color-surface))',
          border: '2px solid rgba(163, 230, 53, 0.4)',
          marginBottom: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 20 }}>
          <div style={{ maxWidth: 540 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 20, background: 'var(--color-lime-light)', color: 'var(--color-dark)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 8 }}>
              <ShieldCheck size={14} /> RECOMMENDED
            </div>
            <h2 className="font-display" style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-dark)', marginBottom: 6 }}>
              Smart Two-Way Sync
            </h2>
            <p style={{ color: 'var(--color-ash)', fontSize: '0.875rem', lineHeight: 1.5 }}>
              Pulls any new changes made by your father on the cloud first, uploads any offline product photos to Cloudinary, and pushes all your shop sales and stock updates to MongoDB Atlas.
            </p>
          </div>

          <button
            onClick={() => handleSync('two-way', 'Smart Two-Way Sync')}
            disabled={syncing}
            className="btn-primary"
            style={{
              padding: '16px 32px',
              fontSize: '1rem',
              borderRadius: 12,
              background: 'linear-gradient(135deg, var(--color-lime-dark), #4d7c0f)',
              color: 'var(--color-white)',
              gap: 10,
              boxShadow: '0 8px 24px rgba(101, 163, 13, 0.3)',
            }}
          >
            <RefreshCw size={20} className={syncing && syncType === 'Smart Two-Way Sync' ? 'animate-spin' : ''} />
            {syncing && syncType === 'Smart Two-Way Sync' ? 'Syncing with Cloud...' : 'Sync Everything Now'}
          </button>
        </div>
      </div>

      {/* Manual Push / Pull Options */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, marginBottom: 28 }}>
        {/* Push */}
        <div className="glass-card" style={{ padding: 24, borderRadius: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <UploadCloud size={22} style={{ color: '#166534' }} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-dark)' }}>Push to Cloud (Evening)</h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>Local PC → MongoDB Atlas & Cloudinary</div>
            </div>
          </div>
          <p style={{ fontSize: '0.825rem', color: 'var(--color-ash)', marginBottom: 16 }}>
            Run this when closing the shop or on your home Wi-Fi. Uploads all day's sales, stock counts, and product photos so your father can view them online.
          </p>
          <button
            onClick={() => handleSync('push', 'Push to Cloud')}
            disabled={syncing}
            className="btn-outline"
            style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
          >
            <UploadCloud size={16} />
            {syncing && syncType === 'Push to Cloud' ? 'Pushing to Cloud...' : 'Push Local Data to Cloud'}
          </button>
        </div>

        {/* Pull */}
        <div className="glass-card" style={{ padding: 24, borderRadius: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <DownloadCloud size={22} style={{ color: '#1e40af' }} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-dark)' }}>Pull from Cloud (Morning)</h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-ash)' }}>MongoDB Atlas → Local PC</div>
            </div>
          </div>
          <p style={{ fontSize: '0.825rem', color: 'var(--color-ash)', marginBottom: 16 }}>
            Run this in the morning at home before heading to the shop. Downloads any new products, supplier items, or price changes added on the cloud.
          </p>
          <button
            onClick={() => handleSync('pull', 'Pull from Cloud')}
            disabled={syncing}
            className="btn-outline"
            style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
          >
            <DownloadCloud size={16} />
            {syncing && syncType === 'Pull from Cloud' ? 'Pulling from Cloud...' : 'Pull Cloud Data to Local'}
          </button>
        </div>
      </div>

      {/* Sync Result Details */}
      <AnimatePresence>
        {syncResult && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass-card"
            style={{
              padding: 24,
              borderRadius: 14,
              marginBottom: 24,
              borderLeft: syncResult.error ? '5px solid #ef4444' : '5px solid #22c55e',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              {syncResult.error ? (
                <AlertCircle size={22} style={{ color: '#ef4444' }} />
              ) : (
                <CheckCircle2 size={22} style={{ color: '#22c55e' }} />
              )}
              <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-dark)', margin: 0 }}>
                {syncResult.error ? 'Sync Encountered an Issue' : 'Sync Completed Successfully!'}
              </h4>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-dark-muted)', marginBottom: syncResult.details ? 6 : 12 }}>
              {syncResult.message || syncResult.error}
            </p>
            {syncResult.details && (
              <div style={{ fontSize: '0.78rem', color: '#b91c1c', background: 'rgba(239,68,68,0.08)', padding: '10px 12px', borderRadius: 8, marginBottom: 12, wordBreak: 'break-word' }}>
                <div style={{ fontFamily: 'monospace' }}>{syncResult.details}</div>
                {/querySrv|ECONNREFUSED|ENOTFOUND|ETIMEOUT/i.test(syncResult.details) && (
                  <div style={{ marginTop: 6, color: '#991b1b', fontWeight: 600 }}>
                    Tip: Your computer could not reach MongoDB Atlas over DNS (`querySrv`). Make sure Wi-Fi / mobile hotspot internet is connected, then click Sync again.
                  </div>
                )}
              </div>
            )}

            {syncResult.uploadedImages !== undefined && (
              <div style={{ fontSize: '0.825rem', color: 'var(--color-ash)', marginBottom: 4 }}>
                • <strong>{syncResult.uploadedImages}</strong> offline photo{syncResult.uploadedImages === 1 ? '' : 's'} uploaded to Cloudinary.
              </div>
            )}

            {syncResult.pushResults && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-ash)', marginBottom: 6, textTransform: 'uppercase' }}>
                  Pushed Local → Cloud
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {Object.entries(syncResult.pushResults).map(([col, data]) => (
                    <span key={col} className="badge badge-gray" style={{ fontSize: '0.75rem', padding: '4px 10px' }}>
                      {col}: {data.total} total ({data.upserted || 0} new, {data.modified || 0} updated)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {syncResult.pullResults && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-ash)', marginBottom: 6, textTransform: 'uppercase' }}>
                  Pulled Cloud → Local
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {Object.entries(syncResult.pullResults).map(([col, data]) => (
                    <span key={col} className="badge badge-blue" style={{ fontSize: '0.75rem', padding: '4px 10px' }}>
                      {col}: {data.total} total ({data.upserted || 0} new, {data.modified || 0} updated)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(syncResult.pullDetails || syncResult.pushDetails) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginTop: 10 }}>
                {syncResult.pullDetails && (
                  <div style={{ padding: 10, borderRadius: 8, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#1d4ed8', marginBottom: 6 }}>PULLED (CLOUD → LOCAL)</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(syncResult.pullDetails).map(([col, d]) => (
                        <span key={col} className="badge badge-blue" style={{ fontSize: '0.7rem' }}>
                          {col}: {d.total} (+{d.upserted || 0} new / {d.modified || 0} upd)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {syncResult.pushDetails && (
                  <div style={{ padding: 10, borderRadius: 8, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d', marginBottom: 6 }}>PUSHED (LOCAL → CLOUD)</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(syncResult.pushDetails).map(([col, d]) => (
                        <span key={col} className="badge badge-green" style={{ fontSize: '0.7rem' }}>
                          {col}: {d.total} (+{d.upserted || 0} new / {d.modified || 0} upd)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Detailed Side-by-Side Local vs Cloud Comparison */}
      <div className="glass-card" style={{ padding: 24, borderRadius: 14, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--color-dark)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowRightLeft size={18} style={{ color: 'var(--color-lime-dark)' }} />
              Local PC vs Cloud Atlas — Detailed Difference View
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-ash)', marginTop: 2 }}>
              {diffLoading
                ? 'Scanning all 7 collections across Local PC & MongoDB Atlas...'
                : diffData?.checkedAt
                ? `Last compared: ${formatDate(diffData.checkedAt)}`
                : 'Compare exact record counts & modified items on both sides'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {diffData?.totals && (
              diffData.totals.inSync ? (
                <span className="badge badge-green" style={{ fontSize: '0.75rem', padding: '5px 12px', gap: 5 }}>
                  <CheckCircle2 size={13} /> Completely In Sync ({diffData.totals.matched} records)
                </span>
              ) : (
                <span className="badge badge-gold" style={{ fontSize: '0.75rem', padding: '5px 12px', gap: 5 }}>
                  <AlertCircle size={13} /> {diffData.totals.totalDifferences} Difference{diffData.totals.totalDifferences === 1 ? '' : 's'} Found
                </span>
              )
            )}
            <button
              type="button"
              onClick={() => fetchCompare(true)}
              disabled={diffLoading || syncing}
              className="btn-outline"
              style={{ fontSize: '0.76rem', padding: '6px 12px', gap: 5 }}
            >
              <RefreshCw size={12} className={diffLoading ? 'animate-spin' : ''} />
              {diffLoading ? 'Scanning...' : 'Re-Check Diff'}
            </button>
          </div>
        </div>

        {diffError && !diffData && (
          <div style={{ padding: '12px 14px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: '0.82rem', marginBottom: 14 }}>
            <b>Cloud comparison unavailable right now:</b> {diffError}. Local counts are shown below; connect internet and click <b>Re-Check Diff</b> to see Cloud differences.
          </div>
        )}

        {diffData?.totals && (
          <>
            {/* Summary Metrics Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, marginBottom: 18 }}>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Total on Local PC</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--color-dark)', marginTop: 2 }}>{diffData.totals.localTotal}</div>
              </div>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Total on Cloud</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#2563eb', marginTop: 2 }}>{diffData.totals.cloudTotal}</div>
              </div>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: diffData.totals.onlyOnLocal > 0 ? '#f0fdf4' : 'var(--color-surface)', border: diffData.totals.onlyOnLocal > 0 ? '1px solid #86efac' : '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase' }}>Only Local (To Push)</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#15803d', marginTop: 2 }}>+{diffData.totals.onlyOnLocal}</div>
              </div>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: diffData.totals.onlyOnCloud > 0 ? '#eff6ff' : 'var(--color-surface)', border: diffData.totals.onlyOnCloud > 0 ? '1px solid #93c5fd' : '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase' }}>Only Cloud (To Pull)</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1d4ed8', marginTop: 2 }}>+{diffData.totals.onlyOnCloud}</div>
              </div>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: diffData.totals.modified > 0 ? '#fffbeb' : 'var(--color-surface)', border: diffData.totals.modified > 0 ? '1px solid #fcd34d' : '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#b45309', textTransform: 'uppercase' }}>Changed Records</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#b45309', marginTop: 2 }}>{diffData.totals.modified}</div>
                {diffData.totals.modified > 0 && (
                  <div style={{ fontSize: '0.68rem', color: '#92400e' }}>
                    {diffData.totals.localNewer} local newer · {diffData.totals.cloudNewer} cloud newer
                  </div>
                )}
              </div>
              <div style={{ padding: '11px 14px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-ash)', textTransform: 'uppercase' }}>Matching</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#4d7c0f', marginTop: 2 }}>{diffData.totals.matched}</div>
              </div>
            </div>

            {/* Collection-by-Collection Table */}
            <div style={{ overflowX: 'auto', border: '1px solid var(--color-border)', borderRadius: 12 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Section</th>
                    <th style={{ textAlign: 'right' }}>Local PC</th>
                    <th style={{ textAlign: 'right' }}>Cloud Atlas</th>
                    <th style={{ textAlign: 'right' }}>Only Local</th>
                    <th style={{ textAlign: 'right' }}>Only Cloud</th>
                    <th style={{ textAlign: 'right' }}>Modified</th>
                    <th style={{ textAlign: 'right' }}>Matched</th>
                    <th style={{ textAlign: 'right' }}>Status / Details</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(diffData.collections || {}).map(([col, info]) => {
                    const Icon = COLLECTION_ICONS[col] || Package;
                    const diffTotal = info.onlyOnLocal + info.onlyOnCloud + info.modified;
                    const isExpanded = Boolean(expandedCols[col]);

                    return (
                      <Fragment key={col}>
                        <tr
                          onClick={() => !info.inSync && toggleColExpand(col)}
                          style={{ cursor: info.inSync ? 'default' : 'pointer' }}
                        >
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.86rem' }}>
                              <Icon size={15} style={{ color: info.inSync ? '#4d7c0f' : '#2563eb', flexShrink: 0 }} />
                              <span>{info.label}</span>
                            </div>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800 }}>{info.localCount}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#2563eb' }}>{info.cloudCount}</td>
                          <td style={{ textAlign: 'right' }}>
                            {info.onlyOnLocal > 0 ? (
                              <span className="badge badge-green" style={{ fontSize: '0.72rem' }}>+{info.onlyOnLocal}</span>
                            ) : (
                              <span style={{ color: 'var(--color-ash)', fontSize: '0.8rem' }}>0</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {info.onlyOnCloud > 0 ? (
                              <span className="badge badge-blue" style={{ fontSize: '0.72rem' }}>+{info.onlyOnCloud}</span>
                            ) : (
                              <span style={{ color: 'var(--color-ash)', fontSize: '0.8rem' }}>0</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {info.modified > 0 ? (
                              <span className="badge badge-gold" style={{ fontSize: '0.72rem' }}>{info.modified}</span>
                            ) : (
                              <span style={{ color: 'var(--color-ash)', fontSize: '0.8rem' }}>0</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontSize: '0.82rem', color: 'var(--color-ash)', fontWeight: 600 }}>
                            {info.matched}
                          </td>
                          <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                            {info.inSync ? (
                              <span className="badge badge-green" style={{ fontSize: '0.7rem' }}>In Sync ✓</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleColExpand(col)}
                                className="btn-outline"
                                style={{ padding: '4px 10px', fontSize: '0.72rem', gap: 4 }}
                              >
                                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                {isExpanded ? 'Hide' : `View ${diffTotal} Diff${diffTotal === 1 ? '' : 's'}`}
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded && !info.inSync && (
                          <tr>
                            <td colSpan={8} style={{ background: '#f8fafc', padding: '12px 16px' }}>
                              <div className="space-y-3">
                                {info.onlyLocalItems?.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', marginBottom: 6 }}>
                                      Only on Local PC ({info.onlyOnLocal} record{info.onlyOnLocal === 1 ? '' : 's'} — will push to Cloud{info.onlyOnLocal > info.onlyLocalItems.length ? ` · showing ${info.onlyLocalItems.length}` : ''})
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                                      {info.onlyLocalItems.map((it) => (
                                        <div key={it.id} style={{ padding: '8px 10px', borderRadius: 8, background: '#ffffff', border: '1px solid #bbf7d0', fontSize: '0.78rem' }}>
                                          <div style={{ fontWeight: 700, color: 'var(--color-dark)' }}>{it.title}</div>
                                          {it.subtitle && <div style={{ color: 'var(--color-ash)', fontSize: '0.72rem', marginTop: 2 }}>{it.subtitle}</div>}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {info.onlyCloudItems?.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', marginBottom: 6 }}>
                                      Only on Cloud Atlas ({info.onlyOnCloud} record{info.onlyOnCloud === 1 ? '' : 's'} — will pull to Local PC{info.onlyOnCloud > info.onlyCloudItems.length ? ` · showing ${info.onlyCloudItems.length}` : ''})
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                                      {info.onlyCloudItems.map((it) => (
                                        <div key={it.id} style={{ padding: '8px 10px', borderRadius: 8, background: '#ffffff', border: '1px solid #bfdbfe', fontSize: '0.78rem' }}>
                                          <div style={{ fontWeight: 700, color: 'var(--color-dark)' }}>{it.title}</div>
                                          {it.subtitle && <div style={{ color: 'var(--color-ash)', fontSize: '0.72rem', marginTop: 2 }}>{it.subtitle}</div>}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {info.modifiedItems?.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', marginBottom: 6 }}>
                                      Changed on Local vs Cloud ({info.modified} record{info.modified === 1 ? '' : 's'}{info.modified > info.modifiedItems.length ? ` · showing ${info.modifiedItems.length}` : ''})
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 8 }}>
                                      {info.modifiedItems.map((it) => (
                                        <div key={it.id} style={{ padding: '8px 10px', borderRadius: 8, background: '#ffffff', border: '1px solid #fde68a', fontSize: '0.78rem' }}>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                                            <span style={{ fontWeight: 700, color: 'var(--color-dark)' }}>{it.title}</span>
                                            <span
                                              className="badge"
                                              style={{
                                                fontSize: '0.64rem',
                                                background: it.newerSide === 'local' ? '#dcfce7' : it.newerSide === 'cloud' ? '#dbeafe' : '#f1f5f9',
                                                color: it.newerSide === 'local' ? '#15803d' : it.newerSide === 'cloud' ? '#1d4ed8' : '#475569',
                                              }}
                                            >
                                              {it.newerSide === 'local' ? 'Local Newer' : it.newerSide === 'cloud' ? 'Cloud Newer' : 'Differs'}
                                            </span>
                                          </div>
                                          <div style={{ color: '#92400e', fontSize: '0.72rem', fontWeight: 600, marginTop: 3 }}>
                                            {(it.changes || []).join(' · ')}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Local Store Snapshot */}
      <div className="glass-card" style={{ padding: 24, borderRadius: 14 }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-dark)', marginBottom: 14 }}>
          Current Local Store Inventory & Records
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <Package size={14} /> Products
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.products ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <Truck size={14} /> Purchases
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.purchases ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <ShoppingCart size={14} /> Sales Made
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.sales ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <NotebookTabs size={14} /> Customer Ledger
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.debts ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <Wallet size={14} /> Cashflow Entries
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.cashflows ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <Layers size={14} /> Materials (Web)
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.materials ?? 0}</div>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--color-surface)', borderRadius: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--color-ash)', marginBottom: 4 }}>
              <FolderKanban size={14} /> Projects
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-dark)' }}>{status?.counts?.projects ?? 0}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
