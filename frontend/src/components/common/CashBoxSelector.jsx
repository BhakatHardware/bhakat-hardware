import { Crown, UserCheck } from 'lucide-react';

/**
 * Reusable Owner vs Manager cashbox selector when recording Cash payments/payouts.
 * Defaults to 'owner'; switching to 'manager' routes cash entries to the Manager cashbox.
 */
export default function CashBoxSelector({
  value = 'owner',
  onChange,
  label = 'Cash Box',
  compact = false,
  disabled = false,
}) {
  const activeBox = value === 'manager' ? 'manager' : 'owner';

  return (
    <div>
      {label && (
        <label className="input-label" style={{ fontSize: compact ? '0.68rem' : '0.73rem', marginBottom: compact ? 4 : undefined }}>
          {label}
        </label>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange('owner')}
          style={{
            padding: compact ? '5px 8px' : '7px 10px',
            borderRadius: 8,
            fontSize: compact ? '0.72rem' : '0.77rem',
            fontWeight: 700,
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            border: activeBox === 'owner' ? '1.5px solid #15803d' : '1px solid var(--color-border)',
            background: activeBox === 'owner' ? '#dcfce7' : 'var(--color-surface)',
            color: activeBox === 'owner' ? '#15803d' : 'var(--color-dark-muted)',
          }}
        >
          <Crown size={compact ? 11 : 13} /> Owner Box
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange('manager')}
          style={{
            padding: compact ? '5px 8px' : '7px 10px',
            borderRadius: 8,
            fontSize: compact ? '0.72rem' : '0.77rem',
            fontWeight: 700,
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            border: activeBox === 'manager' ? '1.5px solid #1d4ed8' : '1px solid var(--color-border)',
            background: activeBox === 'manager' ? '#dbeafe' : 'var(--color-surface)',
            color: activeBox === 'manager' ? '#1d4ed8' : 'var(--color-dark-muted)',
          }}
        >
          <UserCheck size={compact ? 11 : 13} /> Manager Box
        </button>
      </div>
    </div>
  );
}
