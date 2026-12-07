import { Calendar, X } from 'lucide-react';

export const formatYMD = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const getDatePresetRange = (preset) => {
  const now = new Date();
  const today = formatYMD(now);

  if (preset === 'today') return { startDate: today, endDate: today };

  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const yd = formatYMD(y);
    return { startDate: yd, endDate: yd };
  }

  if (preset === 'week') {
    const start = new Date(now);
    const dayOfWeek = start.getDay(); // 0 = Sun, 1 = Mon
    const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    start.setDate(start.getDate() - diffToMon);
    return { startDate: formatYMD(start), endDate: today };
  }

  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: formatYMD(start), endDate: today };
  }

  return { startDate: '', endDate: '' };
};

export const isDateInRange = (dateVal, startDate, endDate) => {
  if (!startDate && !endDate) return true;
  if (!dateVal) return false;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return false;

  if (startDate) {
    const [y, m, day] = startDate.split('-').map(Number);
    const s = new Date(y, m - 1, day, 0, 0, 0, 0);
    if (d < s) return false;
  }
  if (endDate) {
    const [y, m, day] = endDate.split('-').map(Number);
    const e = new Date(y, m - 1, day, 23, 59, 59, 999);
    if (d > e) return false;
  }
  return true;
};

const PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'all', label: 'All Time' },
];

export default function DateRangeFilter({ startDate, endDate, onChange }) {
  const isPresetActive = (key) => {
    const r = getDatePresetRange(key);
    return (startDate || '') === r.startDate && (endDate || '') === r.endDate;
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      {/* Quick Date Frame Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.73rem', fontWeight: 700, color: 'var(--color-ash)', marginRight: 2 }}>
          <Calendar size={13} /> Date:
        </span>
        {PRESETS.map((p) => {
          const active = isPresetActive(p.key);
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(getDatePresetRange(p.key))}
              style={{
                padding: '5px 11px',
                borderRadius: 8,
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: active ? '1.5px solid var(--color-dark)' : '1px solid var(--color-border)',
                background: active ? 'var(--color-dark)' : '#ffffff',
                color: active ? '#ffffff' : 'var(--color-dark-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* From & To Date Inputs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--color-ash)' }}>From</span>
        <input
          className="input-field"
          type="date"
          value={startDate}
          onChange={(e) => onChange({ startDate: e.target.value, endDate })}
          style={{ width: 'auto', padding: '5px 9px', fontSize: '0.78rem', background: '#ffffff' }}
        />
        <span style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--color-ash)' }}>To</span>
        <input
          className="input-field"
          type="date"
          value={endDate}
          onChange={(e) => onChange({ startDate, endDate: e.target.value })}
          style={{ width: 'auto', padding: '5px 9px', fontSize: '0.78rem', background: '#ffffff' }}
        />
        {(startDate || endDate) && (
          <button
            type="button"
            onClick={() => onChange({ startDate: '', endDate: '' })}
            className="btn-ghost"
            style={{ padding: '5px 8px', fontSize: '0.73rem', gap: 3, color: '#ef4444' }}
            title="Reset to All Time"
          >
            <X size={13} /> Clear
          </button>
        )}
      </div>
    </div>
  );
}
